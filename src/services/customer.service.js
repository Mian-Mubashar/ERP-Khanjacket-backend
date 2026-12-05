const { sequelize, Customer, CustomerPayment, Outward, City, CustomerReturn, Article } = require('../models');
const ApiError = require('../utils/apiError');
const AuditService = require('./audit.service');

class CustomerService {
  /**
   * Match an unlinked/orphan transaction's customerName cleanly to a shopName
   */
  static matchesShopNameClean(recordCustomerName, shopLower) {
    if (!recordCustomerName || !shopLower) return false;
    const recName = String(recordCustomerName).trim().toLowerCase();
    return recName === shopLower || recName.startsWith(`${shopLower} (`);
  }

  /**
   * Reconcile a list of customer models against actual Outward, CustomerPayment, and CustomerReturn rows.
   * Ensures cached DB columns and API responses always match the true ledger 100%.
   */
  static async reconcileCustomerList(customerModels) {
    if (!customerModels || customerModels.length === 0) return [];

    const [allCustIds, allDispatches, allPayments, allReturns] = await Promise.all([
      Customer.findAll({ attributes: ['id'], raw: true }),
      Outward.findAll({
        attributes: ['id', 'customerId', 'customerName', 'totalSaleAmount', 'quantity', 'isWithoutStock'],
        raw: true
      }),
      CustomerPayment.findAll({
        attributes: ['id', 'customerId', 'customerName', 'amount'],
        raw: true
      }),
      CustomerReturn.findAll({
        attributes: ['id', 'customerId', 'customerName', 'totalAmount', 'quantity'],
        raw: true
      })
    ]);

    const validCustomerIds = new Set(allCustIds.map(c => c.id));

    const dispatchesByCust = new Map();
    const orphanDispatches = [];
    for (const d of allDispatches) {
      if (d.customerId && validCustomerIds.has(d.customerId)) {
        if (!dispatchesByCust.has(d.customerId)) dispatchesByCust.set(d.customerId, []);
        dispatchesByCust.get(d.customerId).push(d);
      } else {
        orphanDispatches.push(d);
      }
    }

    const paymentsByCust = new Map();
    const orphanPayments = [];
    for (const p of allPayments) {
      if (p.customerId && validCustomerIds.has(p.customerId)) {
        if (!paymentsByCust.has(p.customerId)) paymentsByCust.set(p.customerId, []);
        paymentsByCust.get(p.customerId).push(p);
      } else {
        orphanPayments.push(p);
      }
    }

    const returnsByCust = new Map();
    const orphanReturns = [];
    for (const r of allReturns) {
      if (r.customerId && validCustomerIds.has(r.customerId)) {
        if (!returnsByCust.has(r.customerId)) returnsByCust.set(r.customerId, []);
        returnsByCust.get(r.customerId).push(r);
      } else {
        orphanReturns.push(r);
      }
    }

    const dbSyncPromises = [];
    const results = customerModels.map(cModel => {
      const c = cModel.toJSON ? cModel.toJSON() : { ...cModel };
      const shopLower = (c.shopName || '').trim().toLowerCase();

      const linkedDispatches = dispatchesByCust.get(c.id) || [];
      const matchedOrphanDispatches = orphanDispatches.filter(d =>
        CustomerService.matchesShopNameClean(d.customerName, shopLower)
      );
      const custDispatches = [...linkedDispatches, ...matchedOrphanDispatches];

      const linkedPayments = paymentsByCust.get(c.id) || [];
      const matchedOrphanPayments = orphanPayments.filter(p =>
        CustomerService.matchesShopNameClean(p.customerName, shopLower)
      );
      const custPayments = [...linkedPayments, ...matchedOrphanPayments];

      const linkedReturns = returnsByCust.get(c.id) || [];
      const matchedOrphanReturns = orphanReturns.filter(r =>
        CustomerService.matchesShopNameClean(r.customerName, shopLower)
      );
      const custReturns = [...linkedReturns, ...matchedOrphanReturns];

      const dispatchesBilled = custDispatches.reduce((s, d) => s + (Number(d.totalSaleAmount) || 0), 0);
      const totalPaidCalc = custPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const totalReturnedCalc = custReturns.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0);

      const explicitOpening = Number(c.openingBalance) || 0;
      const recordedTotalBill = Number(c.totalBill) || 0;
      const openingBalance = explicitOpening > 0
        ? explicitOpening
        : Math.max(0, recordedTotalBill - dispatchesBilled);

      const actualTotalBill = openingBalance + dispatchesBilled;
      const actualRemaining = actualTotalBill - (totalPaidCalc + totalReturnedCalc);

      const dispatchesPieces = custDispatches.reduce((s, d) => s + (!d.isWithoutStock ? (Number(d.quantity) || 0) : 0), 0);
      const returnedPieces = custReturns.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
      const actualPieces = (custDispatches.length > 0 || custReturns.length > 0)
        ? Math.max(0, dispatchesPieces - returnedPieces)
        : (Number(c.totalPiecesReceived) || 0);

      const storedOpening = Number(c.openingBalance) || 0;
      const storedTotalBill = Number(c.totalBill) || 0;
      const storedTotalPaid = Number(c.totalPaid) || 0;
      const storedRemaining = Number(c.remainingBalance) || 0;
      const storedPieces = Number(c.totalPiecesReceived) || 0;

      if (
        Math.abs(storedOpening - openingBalance) > 0.01 ||
        Math.abs(storedTotalBill - actualTotalBill) > 0.01 ||
        Math.abs(storedTotalPaid - totalPaidCalc) > 0.01 ||
        Math.abs(storedRemaining - actualRemaining) > 0.01 ||
        storedPieces !== actualPieces
      ) {
        dbSyncPromises.push(
          Customer.update({
            openingBalance,
            totalBill: actualTotalBill,
            totalPaid: totalPaidCalc,
            remainingBalance: actualRemaining,
            totalPiecesReceived: actualPieces
          }, { where: { id: c.id } }).catch(() => {})
        );
      }

      return {
        ...c,
        openingBalance,
        totalBill: actualTotalBill,
        totalPaid: totalPaidCalc,
        totalReturned: totalReturnedCalc,
        remainingBalance: actualRemaining,
        totalPiecesReceived: actualPieces,
        ledgerReconciled: true
      };
    });

    if (dbSyncPromises.length > 0) {
      await Promise.all(dbSyncPromises);
    }

    return results;
  }

  /**
   * Recalculate a single customer's khata totals directly from Outward, CustomerPayment, and CustomerReturn
   */
  static async recalculateSingleCustomer(customerId, transaction = null) {
    if (!customerId) return null;
    const customer = await Customer.findByPk(customerId, { transaction });
    if (!customer) return null;

    const [dispatches, payments, returns] = await Promise.all([
      Outward.findAll({ where: { customerId }, transaction }),
      CustomerPayment.findAll({ where: { customerId }, transaction }),
      CustomerReturn.findAll({ where: { customerId }, transaction })
    ]);

    const dispatchesBilled = dispatches.reduce((s, d) => s + (Number(d.totalSaleAmount) || 0), 0);
    const totalPaidCalc = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const totalReturnedCalc = returns.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0);

    const explicitOpening = Number(customer.openingBalance) || 0;
    const recordedTotalBill = Number(customer.totalBill) || 0;
    const openingBalance = explicitOpening > 0
      ? explicitOpening
      : Math.max(0, recordedTotalBill - dispatchesBilled);

    const actualTotalBill = openingBalance + dispatchesBilled;
    const actualRemaining = actualTotalBill - (totalPaidCalc + totalReturnedCalc);

    const dispatchesPieces = dispatches.reduce((s, d) => s + (!d.isWithoutStock ? (Number(d.quantity) || 0) : 0), 0);
    const returnedPieces = returns.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
    const actualPieces = (dispatches.length > 0 || returns.length > 0)
      ? Math.max(0, dispatchesPieces - returnedPieces)
      : (Number(customer.totalPiecesReceived) || 0);

    await customer.update({
      openingBalance,
      totalBill: actualTotalBill,
      totalPaid: totalPaidCalc,
      remainingBalance: actualRemaining,
      totalPiecesReceived: actualPieces
    }, { transaction });

    return customer;
  }

  /**
   * List all wholesale customers & shopkeepers
   */
  static async listCustomers({ search, city }) {
    const { Op } = require('sequelize');
    const where = {};

    if (city) where.city = city;

    if (search) {
      where[Op.or] = [
        { shopName: { [Op.like]: `%${search}%` } },
        { shopkeeperName: { [Op.like]: `%${search}%` } },
        { phone: { [Op.like]: `%${search}%` } },
        { phone2: { [Op.like]: `%${search}%` } },
        { city: { [Op.like]: `%${search}%` } },
        { id: { [Op.like]: `%${search}%` } }
      ];
    }

    const customers = await Customer.findAll({
      where,
      order: [['shopName', 'ASC']]
    });

    return await CustomerService.reconcileCustomerList(customers);
  }

  /**
   * Get single customer with ledger history
   */
  static async getCustomerById(id) {
    const customer = await Customer.findByPk(id, {
      include: [
        { model: Outward, as: 'dispatches', limit: 50, order: [['date', 'DESC']] },
        { model: CustomerPayment, as: 'payments', limit: 50, order: [['date', 'DESC']] },
        { model: CustomerReturn, as: 'returns', limit: 50, order: [['date', 'DESC']] }
      ]
    });

    if (!customer) {
      throw ApiError.notFound(`Customer with ID "${id}" not found`);
    }

    const [reconciled] = await CustomerService.reconcileCustomerList([customer]);
    return reconciled || customer;
  }

  /**
   * Create new wholesale customer
   */
  static async createCustomer(custData, currentUser) {
    // Generate unique collision-proof customer ID
    const customers = await Customer.findAll({ attributes: ['id'] });
    let maxNum = 100;
    customers.forEach(c => {
      const match = String(c.id).match(/^CUST-(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    });
    let newId = `CUST-${maxNum + 1}`;
    while (await Customer.findByPk(newId)) {
      maxNum++;
      newId = `CUST-${maxNum + 1}`;
    }

    const opening = Number(custData.openingBalance) || 0;
    const initialBillAmt = Number(custData.initialBillAmount) || 0;
    const initialMaalSource = (custData.initialMaalSource || '').trim() || 'Warehouse';
    const initialBillDate = (custData.initialBillDate || '').trim() || new Date().toISOString().split('T')[0];
    const initialBillNo = (custData.initialBillNo || '').trim() || `CH-${Date.now().toString().slice(-4)}`;

    const t = await sequelize.transaction();
    try {
      const newCustomer = await Customer.create({
        id: newId,
        shopName: custData.shopName.trim(),
        shopkeeperName: custData.shopkeeperName?.trim() || '',
        city: custData.city.trim(),
        area: custData.area?.trim() || null,
        marketAddress: custData.marketAddress?.trim() || '',
        phone: custData.phone?.trim() || '',
        phone2: custData.phone2?.trim() || '',
        totalPiecesReceived: 0,
        openingBalance: opening,
        totalBill: opening,
        totalPaid: 0,
        remainingBalance: opening,
        notes: custData.notes?.trim() || '',
        inUgrahi: Boolean(custData.inUgrahi),
        ugrahiRoute: custData.inUgrahi ? (custData.ugrahiRoute?.trim() || 'Lahore') : null
      }, { transaction: t });

      let createdOutward = null;
      if (initialBillAmt > 0) {
        const OutwardService = require('./outward.service');
        await OutwardService.assertUniqueBillNo({
          challanNo: initialBillNo,
          isWithoutStock: true,
          articleNo: 'DIRECT-SALE',
          articleName: initialMaalSource,
          notes: `Maal Source: ${initialMaalSource}`
        }, { transaction: t });

        let directArticle = await Article.findByPk('DIRECT-SALE', { transaction: t });
        if (!directArticle) {
          directArticle = await Article.create({
            articleNo: 'DIRECT-SALE',
            name: 'Direct Sale (Bina Stock)',
            category: 'General',
            stuff: 'Standard',
            unitCost: initialBillAmt,
            unitSalePrice: initialBillAmt,
            currentStock: 0,
            totalPurchased: 0,
            totalOut: 0,
            status: 'Active'
          }, { transaction: t });
        }

        const outwardId = `OUT-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
        createdOutward = await Outward.create({
          id: outwardId,
          challanNo: initialBillNo,
          date: initialBillDate,
          articleNo: 'DIRECT-SALE',
          articleName: initialMaalSource,
          category: 'General',
          quantity: 1,
          city: newCustomer.city,
          customerId: newCustomer.id,
          destination: newCustomer.marketAddress || newCustomer.city,
          customerName: newCustomer.shopName,
          customerPhone: newCustomer.phone || '',
          unitSalePrice: initialBillAmt,
          totalSaleAmount: initialBillAmt,
          gatePassNo: 'DIRECT',
          isWithoutStock: true,
          recordedBy: currentUser?.name || 'Admin',
          notes: `Maal Source: ${initialMaalSource}`
        }, { transaction: t });

        await CustomerService.recalculateSingleCustomer(newCustomer.id, t);
      }

      // Increment City shops counter
      const cityRecord = await City.findOne({ where: { name: newCustomer.city }, transaction: t });
      if (cityRecord) {
        await cityRecord.update({ totalShops: (cityRecord.totalShops || 0) + 1 }, { transaction: t });
      }

      const totalInitialKhata = opening + initialBillAmt;
      await AuditService.log({
        action: 'Shopkeeper Registered',
        category: 'Wholesale Customers',
        details: `Added shop ${newCustomer.shopName}${newCustomer.shopkeeperName ? ` (${newCustomer.shopkeeperName})` : ''} in ${newCustomer.city}${createdOutward ? ` with Initial Bill #${initialBillNo} (${initialMaalSource})` : ''}`,
        impact: `Initial Khata: Rs. ${totalInitialKhata.toLocaleString()}${createdOutward ? ` (Opening: Rs. ${opening.toLocaleString()} + Bill: Rs. ${initialBillAmt.toLocaleString()})` : ''}`,
        user: currentUser,
        transaction: t
      });

      await t.commit();

      if (createdOutward) {
        try {
          const NotificationService = require('./notification.service');
          NotificationService.createNotification({
            type: 'BILL',
            title: `Bill #${initialBillNo}: Rs. ${initialBillAmt.toLocaleString()}`,
            message: `${newCustomer.shopName} ke naam pehla bill #${initialBillNo} (${initialMaalSource}) add ho gaya`,
            category: 'Dispatches',
            referenceId: initialBillNo,
            city: newCustomer.city || '',
            customerName: newCustomer.shopName || '',
            amount: initialBillAmt,
            urgency: 'info'
          }).catch(() => {});
        } catch (notifErr) {
          // Safe ignore
        }
      }

      const freshCustomer = await Customer.findByPk(newCustomer.id);
      const resultJson = freshCustomer ? freshCustomer.toJSON() : newCustomer.toJSON();
      return {
        ...resultJson,
        totalReturned: 0,
        ledgerReconciled: true,
        initialOutward: createdOutward ? createdOutward.toJSON() : null
      };
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  /**
   * Update customer
   */
  static async updateCustomer(id, data, currentUser) {
    const customer = await Customer.findByPk(id);
    if (!customer) {
      throw ApiError.notFound(`Customer "${id}" not found`);
    }

    const oldCity = customer.city;
    const oldShopName = customer.shopName;

    // Recalculate opening balance & financial totals if opening balance is explicitly updated
    if (data.openingBalance !== undefined && data.openingBalance !== null && data.openingBalance !== '') {
      const newOpening = Math.max(0, Number(data.openingBalance) || 0);
      data.openingBalance = newOpening;
      data.totalBill = newOpening; // Will be reconciled with dispatches immediately below
    }

    await customer.update(data);

    // If city changed, update city shops counter
    if (data.city && data.city !== oldCity) {
      const oldCityRecord = await City.findOne({ where: { name: oldCity } });
      if (oldCityRecord && oldCityRecord.totalShops > 0) {
        await oldCityRecord.update({ totalShops: oldCityRecord.totalShops - 1 });
      }
      const newCityRecord = await City.findOne({ where: { name: data.city } });
      if (newCityRecord) {
        await newCityRecord.update({ totalShops: (newCityRecord.totalShops || 0) + 1 });
      }
    }

    // Sync outward & payments denormalized names if shopName or city or phone changed
    if (data.shopName || data.phone || data.city) {
      const { Outward, CustomerPayment } = require('../models');
      const outwardUpdates = {};
      if (data.shopName) outwardUpdates.customerName = data.shopName;
      if (data.phone) outwardUpdates.customerPhone = data.phone;
      if (data.city) {
        outwardUpdates.city = data.city;
        outwardUpdates.destination = data.city;
      }
      await Outward.update(outwardUpdates, { where: { customerId: id } });

      const paymentUpdates = {};
      if (data.shopName) paymentUpdates.customerName = data.shopName;
      if (data.city) paymentUpdates.city = data.city;
      await CustomerPayment.update(paymentUpdates, { where: { customerId: id } });
    }

    const [reconciled] = await CustomerService.reconcileCustomerList([customer]);

    await AuditService.log({
      action: 'Customer Updated',
      category: 'Wholesale Customers',
      details: `Updated details for customer ${id} (${customer.shopName})`,
      impact: 'Khata profile & references synchronized',
      user: currentUser
    });

    return reconciled || customer;
  }

  /**
   * Delete customer (Transactional with cascade of payments, outward unlinking, and city count update)
   */
  static async deleteCustomer(id, currentUser) {
    const t = await sequelize.transaction();
    try {
      const customer = await Customer.findByPk(id, { transaction: t });
      if (!customer) {
        throw ApiError.notFound(`Customer "${id}" not found`);
      }

      // 1. Delete associated customer payment receipts
      await CustomerPayment.destroy({ where: { customerId: id }, transaction: t });

      // 2. Unlink outward dispatches so dispatch history isn't broken
      await Outward.update({ customerId: null }, { where: { customerId: id }, transaction: t });

      // 3. Decrement City shop count if applicable
      if (customer.city) {
        const cityRecord = await City.findOne({ where: { name: customer.city }, transaction: t });
        if (cityRecord && cityRecord.totalShops > 0) {
          await cityRecord.update({ totalShops: cityRecord.totalShops - 1 }, { transaction: t });
        }
      }

      // 4. Delete the customer record
      await customer.destroy({ transaction: t });

      // 5. Audit Log
      const prevBal = Number(customer.remainingBalance || 0);
      await AuditService.log({
        action: 'Customer Deleted',
        category: 'Wholesale Customers',
        details: `Deleted customer record ${id} (${customer.shopName})`,
        impact: `Removed from khata registry. Unsettled balance was Rs. ${prevBal.toLocaleString()}`,
        user: currentUser,
        transaction: t
      });

      await t.commit();
      return { message: `Customer ${id} deleted successfully` };
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  /**
   * Record Customer payment receipt (Transactional)
   */
  static async recordPayment(paymentData, currentUser) {
    const t = await sequelize.transaction();

    try {
      const customer = await Customer.findByPk(paymentData.customerId, { transaction: t });
      if (!customer) {
        throw ApiError.notFound('Customer not found');
      }

      const payAmt = Number(paymentData.amount);
      if (!payAmt || payAmt <= 0) {
        throw ApiError.badRequest('Payment amount must be greater than zero');
      }

      const date = paymentData.date || new Date().toISOString().split('T')[0];
      const method = paymentData.paymentMethod || 'Cash Receipt';
      const hasExplicitRef = Boolean(paymentData.refNo && String(paymentData.refNo).trim());
      const refNo = hasExplicitRef ? String(paymentData.refNo).trim() : `REC-${Date.now().toString().slice(-4)}`;

      // Anti-duplicate protection:
      // Match same refNo if explicitly provided, or same amount within 5 seconds if no refNo provided.
      const { Op } = require('sequelize');
      const duplicateConditions = hasExplicitRef
        ? [{ customerId: customer.id, refNo }]
        : [{
            customerId: customer.id,
            amount: payAmt,
            createdAt: { [Op.gte]: new Date(Date.now() - 5000) }
          }];

      const existingRecentPayment = await CustomerPayment.findOne({
        where: {
          [Op.or]: duplicateConditions
        },
        transaction: t
      });

      if (existingRecentPayment) {
        await t.rollback();
        return existingRecentPayment;
      }

      const newPayId = `CPAY-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
      const custShop = (customer.shopName || '').trim();
      const custOwner = (customer.shopkeeperName || '').trim();
      const formattedCustName = (custShop && custOwner && custShop.toLowerCase() !== custOwner.toLowerCase())
        ? `${custShop} (${custOwner})`
        : (custShop || custOwner || 'Customer');

      // 1. Create CustomerPayment
      const newPayment = await CustomerPayment.create({
        id: newPayId,
        customerId: customer.id,
        customerName: formattedCustName,
        city: customer.city,
        date,
        amount: payAmt,
        paymentMethod: method,
        refNo,
        notes: paymentData.notes || '',
        recordedBy: currentUser?.name || 'Admin'
      }, { transaction: t });

      // 2. Update Customer Khata directly from true ledger
      const prevBal = Number(customer.remainingBalance);
      await CustomerService.recalculateSingleCustomer(customer.id, t);

      // 3. Record Audit Log
      await AuditService.log({
        action: 'Customer Payment Received',
        category: 'Customer Khata',
        details: `Received Rs. ${payAmt.toLocaleString()} from ${customer.shopName} (${customer.city}) via ${method}`,
        impact: `Remaining Khata reduced from Rs. ${prevBal.toLocaleString()} to Rs. ${(prevBal - payAmt).toLocaleString()}`,
        user: currentUser,
        transaction: t
      });

      await t.commit();

      // Non-blocking Announcement / Notification creation
      try {
        const NotificationService = require('./notification.service');
        NotificationService.createNotification({
          type: 'WASOOLI',
          title: `Wasooli: Rs. ${payAmt.toLocaleString()}`,
          message: `${customer.shopName} se wasooli mil gayi (${method})`,
          category: 'Wasooli',
          referenceId: refNo,
          city: customer.city || '',
          customerName: formattedCustName,
          amount: payAmt,
          urgency: 'success'
        }).catch(() => {});
      } catch (notifErr) {
        // Safe ignore
      }

      return newPayment;
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  /**
   * List all customer payment receipts
   */
  static async listPayments({ customerId }) {
    const where = {};
    if (customerId) where.customerId = customerId;

    return await CustomerPayment.findAll({
      where,
      order: [['date', 'DESC'], ['createdAt', 'DESC']]
    });
  }

  /**
   * Update a specific customer payment receipt
   */
  static async updatePayment(id, data, currentUser) {
    const t = await sequelize.transaction();
    try {
      const payment = await CustomerPayment.findByPk(id, { transaction: t });
      if (!payment) {
        throw ApiError.notFound(`Payment "${id}" not found`);
      }

      const oldAmt = Number(payment.amount) || 0;
      const newAmt = data.amount !== undefined ? Number(data.amount) : oldAmt;
      const diff = newAmt - oldAmt;

      await payment.update({
        date: data.date || payment.date,
        amount: newAmt,
        paymentMethod: data.paymentMethod || payment.paymentMethod,
        refNo: data.refNo || payment.refNo,
        notes: data.notes !== undefined ? data.notes : payment.notes
      }, { transaction: t });

      await CustomerService.recalculateSingleCustomer(payment.customerId, t);

      await AuditService.log({
        action: 'Customer Payment Updated',
        category: 'Customer Khata',
        details: `Updated payment ${payment.refNo} (Old: Rs. ${oldAmt.toLocaleString()}, New: Rs. ${newAmt.toLocaleString()})`,
        impact: `Customer remaining balance adjusted by Rs. ${(-diff).toLocaleString()}`,
        user: currentUser,
        transaction: t
      });

      await t.commit();
      return payment;
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  /**
   * Delete a specific customer payment receipt
   */
  static async deletePayment(id, currentUser) {
    const t = await sequelize.transaction();
    try {
      const payment = await CustomerPayment.findByPk(id, { transaction: t });
      if (!payment) {
        throw ApiError.notFound(`Payment "${id}" not found`);
      }

      const payAmt = Number(payment.amount) || 0;
      const targetCustomerId = payment.customerId;

      await payment.destroy({ transaction: t });

      await CustomerService.recalculateSingleCustomer(targetCustomerId, t);

      await AuditService.log({
        action: 'Customer Payment Deleted',
        category: 'Customer Khata',
        details: `Deleted customer payment ${payment.refNo} (Rs. ${payAmt.toLocaleString()})`,
        impact: `Restored Rs. ${payAmt.toLocaleString()} to customer remaining balance`,
        user: currentUser,
        transaction: t
      });

      await t.commit();
      return { success: true, message: 'Customer payment deleted successfully' };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }
}

module.exports = CustomerService;
