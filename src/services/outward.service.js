const { sequelize, Outward, Article, Customer, City, CustomerPayment } = require('../models');
const ApiError = require('../utils/apiError');
const AuditService = require('./audit.service');

class OutwardService {
  /**
   * Canonicalize Maal Source / shop name so bill number uniqueness is scoped per shop
   */
  static normalizeSourceLabel(raw) {
    const val = String(raw || '').trim();
    if (!val) return '';
    const lower = val.toLowerCase();
    if (lower === 'mk collection' || lower === 'mk-collection' || lower === 'mkcollection') {
      return 'MK Collection';
    }
    if (lower === 'khan jacket house' || lower === 'khan jacket' || lower === 'khan jacket shop') {
      return 'Khan Jacket House';
    }
    if (lower === 'warehouse' || lower === 'godam' || lower === 'direct sale (bina stock)') {
      return 'Warehouse';
    }
    return val;
  }

  /**
   * Resolve which shop / source issued this outward bill ('MK Collection' | 'Khan Jacket House' | 'Warehouse')
   */
  static resolveBillSource({ isWithoutStock, articleNo, articleName, notes } = {}) {
    const isDirect = Boolean(isWithoutStock) || String(articleNo || '').toUpperCase().trim() === 'DIRECT-SALE';
    if (!isDirect) {
      return 'Warehouse';
    }

    const noteStr = String(notes || '');
    const noteMatch = noteStr.match(/Maal Source:\s*([^\n|•]+)/i);
    if (noteMatch && noteMatch[1]) {
      const fromNotes = OutwardService.normalizeSourceLabel(noteMatch[1]);
      if (fromNotes) return fromNotes;
    }

    return OutwardService.normalizeSourceLabel(articleName) || 'Warehouse';
  }

  /**
   * Ensure a Bill # (challanNo) is unique within the same Maal Source / shop.
   * Same Bill # across DIFFERENT shops (e.g. MK Collection #70 and Khan Jacket House #70) is allowed.
   */
  static async assertUniqueBillNo(billData, { excludeId = null, transaction = null } = {}) {
    const rawChallan = String(billData?.challanNo || '').trim();
    if (!rawChallan) return;

    const normalizedTarget = rawChallan.replace(/^#/, '').trim().toLowerCase();
    if (!normalizedTarget) return;

    const targetSource = OutwardService.resolveBillSource(billData);
    const { Op } = require('sequelize');

    const where = {
      [Op.or]: [
        sequelize.where(sequelize.fn('LOWER', sequelize.fn('TRIM', sequelize.col('challanNo'))), normalizedTarget),
        sequelize.where(sequelize.fn('LOWER', sequelize.fn('TRIM', sequelize.col('challanNo'))), `#${normalizedTarget}`)
      ]
    };
    if (excludeId) {
      where.id = { [Op.ne]: excludeId };
    }

    const candidates = await Outward.findAll({ where, transaction });
    const conflict = candidates.find(row => (
      OutwardService.resolveBillSource(row).toLowerCase() === targetSource.toLowerCase()
    ));

    if (conflict) {
      const custInfo = conflict.customerName ? ` (for "${conflict.customerName}")` : '';
      const displayNo = rawChallan.replace(/^#/, '').trim();
      throw ApiError.conflict(
        `Duplicate Bill Number: Bill #${displayNo} already exists in ${targetSource}${custInfo}. Each shop can only use a bill number once.`
      );
    }
  }

  /**
   * List all outward dispatches
   */
  static async listOutward({ search, articleNo, city, customerId }) {
    const { Op } = require('sequelize');
    const where = {};

    if (articleNo) where.articleNo = articleNo.toUpperCase();
    if (city) where.city = city;
    if (customerId) where.customerId = customerId;

    if (search) {
      where[Op.or] = [
        { challanNo: { [Op.like]: `%${search}%` } },
        { customerName: { [Op.like]: `%${search}%` } },
        { destination: { [Op.like]: `%${search}%` } },
        { articleNo: { [Op.like]: `%${search}%` } },
        { gatePassNo: { [Op.like]: `%${search}%` } }
      ];
    }

    return await Outward.findAll({
      where,
      order: [['date', 'DESC'], ['createdAt', 'DESC']]
    });
  }

  /**
   * Record Warehouse Outward Dispatch
   * Atomic Transaction: Verifies stock, decrements inventory, updates customer khata, updates city branch count
   */
  static async createOutward(outwardData, currentUser) {
    const t = await sequelize.transaction();

    try {
      const isWithoutStock = Boolean(outwardData.isWithoutStock);
      const articleNo = (outwardData.articleNo || 'DIRECT-SALE').toUpperCase().trim();
      const reqQty = Number(outwardData.quantity);

      // 1. Fetch Article or auto-register if missing (no strict stock blocking)
      let article = await Article.findByPk(articleNo, { transaction: t });
      if (!article) {
        article = await Article.create({
          articleNo,
          name: outwardData.articleName || (isWithoutStock ? 'Direct Sale (Bina Stock)' : `Garment ${articleNo}`),
          category: outwardData.category || 'General',
          stuff: outwardData.stuff || 'Standard',
          unitCost: Number(outwardData.unitSalePrice) || 0,
          unitSalePrice: Number(outwardData.unitSalePrice) || 0,
          currentStock: 0,
          totalPurchased: 0,
          totalOut: 0,
          status: 'Active'
        }, { transaction: t });
      }

      const unitSalePrice = Number(outwardData.unitSalePrice) || 0;
      const totalSaleAmount = unitSalePrice * reqQty;
      const paidAmount = Number(outwardData.paidAmount) || 0;
      const netBalanceAddition = totalSaleAmount - paidAmount;
      const newId = `OUT-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
      const challanNo = outwardData.challanNo ? outwardData.challanNo.trim() : `CH-${Date.now().toString().slice(-4)}`;
      const gatePassNo = outwardData.gatePassNo || `GP-${Date.now().toString().slice(-3)}`;
      const date = outwardData.date || new Date().toISOString().split('T')[0];

      // Anti-duplicate protection:
      // Block ONLY if an identical dispatch (same challanNo, article, maal source, qty, price, customer & destination)
      // was submitted within the last 5 seconds (double-click protection), while allowing the same Bill # across
      // different Maal Sources (MK Collection, Khan Jacket House, Warehouse), customers, or dates.
      const { Op } = require('sequelize');
      const existingRecentOutward = await Outward.findOne({
        where: {
          challanNo,
          articleNo: article.articleNo,
          articleName: outwardData.articleName || article.name,
          quantity: reqQty,
          unitSalePrice,
          customerName: (outwardData.customerName || '').trim(),
          destination: (outwardData.destination || '').trim(),
          createdAt: { [Op.gte]: new Date(Date.now() - 5000) }
        },
        transaction: t
      });

      if (existingRecentOutward) {
        await t.rollback();
        return existingRecentOutward;
      }

      // Enforce per-shop Bill # uniqueness (same Bill # allowed across different Maal Sources, blocked within same source)
      await OutwardService.assertUniqueBillNo({
        challanNo,
        isWithoutStock,
        articleNo: article.articleNo,
        articleName: outwardData.articleName || article.name,
        notes: outwardData.notes || ''
      }, { transaction: t });

      // 2. Create Outward Record
      const newOutward = await Outward.create({
        id: newId,
        challanNo,
        date,
        articleNo: article.articleNo,
        articleName: outwardData.articleName || article.name,
        category: outwardData.category || article.category,
        quantity: reqQty,
        city: outwardData.city || '',
        customerId: outwardData.customerId || null,
        destination: outwardData.destination.trim(),
        customerName: outwardData.customerName.trim(),
        customerPhone: outwardData.customerPhone || '',
        unitSalePrice,
        totalSaleAmount,
        gatePassNo,
        isWithoutStock,
        recordedBy: currentUser?.name || 'Staff',
        notes: outwardData.notes || ''
      }, { transaction: t });

      // 3. Update Inventory Stock tracking (only if normal With-Stock bill)
      if (!isWithoutStock) {
        await article.update({
          totalOut: (article.totalOut || 0) + reqQty,
          currentStock: (article.currentStock || 0) - reqQty
        }, { transaction: t });
      }

      // 4. Update Customer / Shopkeeper Khata (if customer matched or auto-create)
      let customerRecord = null;
      if (outwardData.customerId) {
        customerRecord = await Customer.findByPk(outwardData.customerId, { transaction: t });
      } else if (outwardData.customerName) {
        customerRecord = await Customer.findOne({
          where: { shopName: outwardData.customerName.trim() },
          transaction: t
        });
      }

      // If customer does not exist yet in db, auto-create customer so their khata is tracked
      if (!customerRecord && outwardData.customerName && outwardData.customerName.trim()) {
        const newCustId = `CUST-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
        customerRecord = await Customer.create({
          id: newCustId,
          shopName: outwardData.customerName.trim(),
          shopkeeperName: '',
          city: outwardData.city || 'Lahore',
          marketAddress: outwardData.destination || '',
          phone: outwardData.customerPhone || '',
          totalPiecesReceived: 0,
          totalBill: 0,
          totalPaid: 0,
          remainingBalance: 0
        }, { transaction: t });

        // Link outward record to new customer
        await newOutward.update({ customerId: customerRecord.id }, { transaction: t });
      }

      if (customerRecord) {
        // Link outward record to matched/new customer
        if (!newOutward.customerId) {
          await newOutward.update({ customerId: customerRecord.id }, { transaction: t });
        }

        // If upfront payment was made with this dispatch, record CustomerPayment receipt
        if (paidAmount > 0) {
          const newPayId = `CPAY-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
          const custShop = (customerRecord.shopName || '').trim();
          const custOwner = (customerRecord.shopkeeperName || '').trim();
          const formattedCustName = (custShop && custOwner && custShop.toLowerCase() !== custOwner.toLowerCase())
            ? `${custShop} (${custOwner})`
            : (custShop || custOwner || 'Customer');

          await CustomerPayment.create({
            id: newPayId,
            customerId: customerRecord.id,
            customerName: formattedCustName,
            city: customerRecord.city,
            date,
            amount: paidAmount,
            paymentMethod: outwardData.paymentMethod || 'Cash Receipt',
            refNo: `REC-${challanNo}`,
            notes: `Cash received against Challan #${challanNo}`,
            recordedBy: currentUser?.name || 'Staff'
          }, { transaction: t });
        }

        const CustomerService = require('./customer.service');
        await CustomerService.recalculateSingleCustomer(customerRecord.id, t);
      }

      // 5. Update City Branch Mal counter (only for physical inventory dispatch)
      if (outwardData.city && !isWithoutStock) {
        const cityRecord = await City.findOne({
          where: { name: outwardData.city.trim() },
          transaction: t
        });
        if (cityRecord) {
          await cityRecord.update({
            totalMalSent: (cityRecord.totalMalSent || 0) + reqQty
          }, { transaction: t });
        }
      }

      // 6. Record Audit Log
      await AuditService.log({
        action: isWithoutStock ? 'Direct Sale Billed (Without Stock)' : 'Stock Outward Dispatched',
        category: 'Warehouse Outward',
        details: isWithoutStock 
          ? `Direct Bill #${challanNo} of Rs. ${totalSaleAmount.toLocaleString()} (${newOutward.articleName}) to ${newOutward.customerName}`
          : `Dispatched ${reqQty} pcs of ${article.articleNo} to ${newOutward.customerName} (${newOutward.city || newOutward.destination})`,
        impact: isWithoutStock
          ? `Direct bill recorded without stock deduction. Customer balance increased by Rs. ${netBalanceAddition.toLocaleString()}`
          : `Stock reduced from ${article.currentStock} to ${article.currentStock - reqQty} pcs. Bill: Rs. ${totalSaleAmount.toLocaleString()}`,
        user: currentUser,
        transaction: t
      });

      // Commit transaction
      await t.commit();

      // Non-blocking Announcement / Notification creation
      try {
        const NotificationService = require('./notification.service');
        NotificationService.createNotification({
          type: 'BILL',
          title: `Bill #${challanNo}: Rs. ${totalSaleAmount.toLocaleString()}`,
          message: `${newOutward.customerName || 'Customer'} ke naam bill #${challanNo} dispatch ho gaya`,
          category: 'Dispatches',
          referenceId: challanNo,
          city: newOutward.city || newOutward.destination || '',
          customerName: newOutward.customerName || '',
          amount: totalSaleAmount,
          urgency: 'info'
        }).catch(() => {});
      } catch (notifErr) {
        // Safe ignore
      }

      return newOutward;
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  /**
   * Update Outward Dispatch and automatically reconcile stock and customer khata
   */
  static async updateOutward(id, data, currentUser) {
    const t = await sequelize.transaction();
    try {
      const outward = await Outward.findByPk(id, { transaction: t });
      if (!outward) {
        throw ApiError.notFound(`Outward dispatch "${id}" not found`);
      }

      const oldQty = Number(outward.quantity) || 0;
      const oldSalePrice = Number(outward.unitSalePrice) || 0;
      const oldBill = Number(outward.totalSaleAmount) || (oldQty * oldSalePrice);

      const newQty = data.quantity !== undefined && !isNaN(Number(data.quantity)) ? Math.max(1, Math.round(Number(data.quantity))) : oldQty;
      const newSalePrice = data.unitSalePrice !== undefined && !isNaN(Number(data.unitSalePrice)) ? Math.max(0, Number(data.unitSalePrice)) : oldSalePrice;
      const newBill = newQty * newSalePrice;
      const qtyDiff = newQty - oldQty;
      const billDiff = newBill - oldBill;

      // 1. Reconcile Article Stock (skip if without stock bill)
      if (outward.articleNo && qtyDiff !== 0 && !outward.isWithoutStock) {
        const article = await Article.findOne({ where: { articleNo: outward.articleNo }, transaction: t });
        if (article) {
          await article.update({
            totalOut: Math.max(0, (article.totalOut || 0) + qtyDiff),
            currentStock: (article.currentStock || 0) - qtyDiff
          }, { transaction: t });
        }
      }

      // 2. Reconcile City totalMalSent
      if (outward.city && qtyDiff !== 0) {
        const cityRecord = await City.findOne({ where: { name: outward.city }, transaction: t });
        if (cityRecord) {
          await cityRecord.update({
            totalMalSent: Math.max(0, (cityRecord.totalMalSent || 0) + qtyDiff)
          }, { transaction: t });
        }
      }

      const updates = {};
      if (data.date) updates.date = data.date;
      if (data.challanNo !== undefined && String(data.challanNo).trim()) {
        const cleanChallan = String(data.challanNo).trim();
        await OutwardService.assertUniqueBillNo({
          challanNo: cleanChallan,
          isWithoutStock: outward.isWithoutStock,
          articleNo: outward.articleNo,
          articleName: outward.articleName,
          notes: data.notes !== undefined ? data.notes : outward.notes
        }, { excludeId: outward.id, transaction: t });
        updates.challanNo = cleanChallan;
      }
      if (data.gatePassNo !== undefined) updates.gatePassNo = data.gatePassNo;
      if (data.destination !== undefined) updates.destination = data.destination;
      if (data.notes !== undefined) updates.notes = data.notes;
      if (data.quantity !== undefined) updates.quantity = newQty;
      if (data.unitSalePrice !== undefined) updates.unitSalePrice = newSalePrice;
      if (data.quantity !== undefined || data.unitSalePrice !== undefined) updates.totalSaleAmount = newBill;

      await outward.update(updates, { transaction: t });

      // 3. Reconcile Customer Khata directly from ledger
      if (outward.customerId && (qtyDiff !== 0 || billDiff !== 0)) {
        const CustomerService = require('./customer.service');
        await CustomerService.recalculateSingleCustomer(outward.customerId, t);
      }

      await AuditService.log({
        action: 'Outward Dispatch Updated',
        category: 'Warehouse Outward',
        details: `Updated dispatch ${outward.challanNo} (${outward.articleNo}) - Qty: ${oldQty} -> ${newQty}, Rate: ${oldSalePrice} -> ${newSalePrice}`,
        impact: `Stock diff: ${-qtyDiff} pcs. Khata bill diff: Rs. ${billDiff.toLocaleString()}`,
        user: currentUser,
        transaction: t
      });

      await t.commit();
      return outward;
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }

  /**
   * Delete Outward Dispatch and revert inventory & customer khata
   */
  static async deleteOutward(id, currentUser) {
    const t = await sequelize.transaction();
    try {
      const outward = await Outward.findByPk(id, { transaction: t });
      if (!outward) {
        throw ApiError.notFound(`Outward dispatch "${id}" not found`);
      }

      const qty = Number(outward.quantity) || 0;
      const billAmt = Number(outward.totalSaleAmount) || 0;

      // 1. Revert Article inventory stock (skip if without stock bill)
      if (outward.articleNo && qty > 0 && !outward.isWithoutStock) {
        const article = await Article.findByPk(outward.articleNo, { transaction: t });
        if (article) {
          await article.update({
            totalOut: Math.max(0, (article.totalOut || 0) - qty),
            currentStock: (article.currentStock || 0) + qty
          }, { transaction: t });
        }
      }

      // 2. Revert City branch counter
      if (outward.city && qty > 0) {
        const cityRecord = await City.findOne({ where: { name: outward.city }, transaction: t });
        if (cityRecord) {
          await cityRecord.update({
            totalMalSent: Math.max(0, (cityRecord.totalMalSent || 0) - qty)
          }, { transaction: t });
        }
      }

      const targetCustId = outward.customerId;

      // 3. Destroy outward record first, then recalculate Customer Khata from true ledger
      await outward.destroy({ transaction: t });

      if (targetCustId) {
        const CustomerService = require('./customer.service');
        await CustomerService.recalculateSingleCustomer(targetCustId, t);
      }

      // 5. Audit Log
      await AuditService.log({
        action: 'Outward Dispatch Deleted',
        category: 'Warehouse Outward',
        details: `Deleted Challan #${outward.challanNo} (${qty} pcs of ${outward.articleNo})`,
        impact: `Restored ${qty} pcs to inventory. Customer bill reduced by Rs. ${billAmt.toLocaleString()}`,
        user: currentUser,
        transaction: t
      });

      await t.commit();
      return { success: true, message: 'Outward dispatch deleted and stock reverted' };
    } catch (error) {
      await t.rollback();
      throw error;
    }
  }
}

module.exports = OutwardService;
