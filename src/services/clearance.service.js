const { sequelize, ContainerClearance, Purchase, ClearancePayment, ClearingAgent } = require('../models');
const AuditService = require('./audit.service');
const NotificationService = require('./notification.service');
const ApiError = require('../utils/apiError');
const { Op } = require('sequelize');

class ClearanceService {
  /**
   * Find an existing ClearingAgent by id or case-insensitive name, or auto-create one
   */
  static async findOrCreateAgent({ agentId, clearingAgent, party, consignee, agency, port, contactPhone }, transaction = null) {
    if (agentId) {
      const byId = await ClearingAgent.findByPk(agentId, { transaction });
      if (byId) return byId;
    }

    const cleanName = String(clearingAgent || 'BARCA TRADERS').trim();
    const existing = await ClearingAgent.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.fn('TRIM', sequelize.col('name'))), cleanName.toLowerCase()),
      transaction
    });
    if (existing) return existing;

    const allAgents = await ClearingAgent.findAll({ attributes: ['id'], raw: true, transaction });
    let maxNum = 0;
    allAgents.forEach(a => {
      const m = String(a.id || '').match(/CAG-(\d+)/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!isNaN(n) && n > maxNum) maxNum = n;
      }
    });
    const newId = `CAG-${maxNum + 1}`;
    return await ClearingAgent.create({
      id: newId,
      name: cleanName,
      party: party ? String(party).trim() : null,
      consignee: consignee ? String(consignee).trim() : null,
      agency: agency ? String(agency).trim() : null,
      port: port ? String(port).trim() : 'AKDP',
      phone: contactPhone ? String(contactPhone).trim() : null,
      openingBalance: 0
    }, { transaction });
  }

  /**
   * List all Clearing Agents with reconciled Khata totals (Opening Balance + Bills - All Payments)
   */
  static async listAgents({ search } = {}) {
    const [agents, allClearances, allPayments] = await Promise.all([
      ClearingAgent.findAll({ order: [['name', 'ASC']] }),
      ContainerClearance.findAll({
        include: [{ model: ClearancePayment, as: 'payments' }],
        order: [['billDate', 'DESC'], ['createdAt', 'DESC']]
      }),
      ClearancePayment.findAll({
        order: [['date', 'DESC'], ['createdAt', 'DESC']]
      })
    ]);

    const enriched = agents.map(a => {
      const ag = a.toJSON();
      const nameLower = String(ag.name || '').trim().toLowerCase();

      const bills = allClearances
        .filter(c => c.agentId === ag.id || (!c.agentId && String(c.clearingAgent || '').trim().toLowerCase() === nameLower))
        .map(c => c.toJSON());
      const billIdSet = new Set(bills.map(b => b.id));

      const paymentMap = new Map();
      allPayments.forEach(p => {
        const pj = p.toJSON();
        const matchesAgent = pj.agentId === ag.id || (pj.clearanceId && billIdSet.has(pj.clearanceId)) || (!pj.agentId && !pj.clearanceId && String(pj.clearingAgent || '').trim().toLowerCase() === nameLower);
        if (matchesAgent && !paymentMap.has(pj.id)) {
          const linkedBill = bills.find(b => b.id === pj.clearanceId);
          paymentMap.set(pj.id, {
            ...pj,
            billInvoiceNo: linkedBill?.invoiceNo || null,
            containerNumber: linkedBill?.containerNumber || null
          });
        }
      });

      const agentPayments = Array.from(paymentMap.values());
      const openingBalance = Math.max(0, Number(ag.openingBalance) || 0);
      const openingType = String(ag.openingType || 'PAYABLE').toUpperCase() === 'RECEIVABLE' ? 'RECEIVABLE' : 'PAYABLE';
      const signedOpening = openingType === 'RECEIVABLE' ? -openingBalance : openingBalance;
      const billsTotal = bills.reduce((s, b) => s + (Number(b.grandTotal) || 0), 0);
      const payableBillsTotal = bills
        .filter(b => String(b.billType || 'PAYABLE').toUpperCase() !== 'RECEIVABLE')
        .reduce((s, b) => s + (Number(b.grandTotal) || 0), 0);
      const receivableBillsTotal = bills
        .filter(b => String(b.billType || 'PAYABLE').toUpperCase() === 'RECEIVABLE')
        .reduce((s, b) => s + (Number(b.grandTotal) || 0), 0);
      const signedBillsTotal = payableBillsTotal - receivableBillsTotal;

      const totalPaidOut = agentPayments
        .filter(p => String(p.paymentType || 'PAID').toUpperCase() !== 'RECEIVED')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const totalReceivedIn = agentPayments
        .filter(p => String(p.paymentType || 'PAID').toUpperCase() === 'RECEIVED')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);

      // Net signed balance (> 0: Payable / Dena Hai; < 0: Receivable / Lena Hai; 0: Settled)
      const netBalance = signedOpening + signedBillsTotal + totalReceivedIn - totalPaidOut;
      const payableAmount = netBalance > 0 ? netBalance : 0;
      const receivableAmount = netBalance < 0 ? Math.abs(netBalance) : 0;
      const balanceDirection = netBalance > 0 ? 'PAYABLE' : netBalance < 0 ? 'RECEIVABLE' : 'SETTLED';
      const totalGrand = (openingType === 'PAYABLE' ? openingBalance : 0) + payableBillsTotal;
      const totalReceivableCharges = (openingType === 'RECEIVABLE' ? openingBalance : 0) + receivableBillsTotal;
      const hasActivity = openingBalance > 0 || billsTotal > 0 || totalPaidOut > 0 || totalReceivedIn > 0;

      let status = 'UNPAID';
      if (netBalance === 0 && hasActivity) status = 'CLEARED';
      else if (netBalance < 0) status = 'RECEIVABLE';
      else if (totalPaidOut > 0 || totalReceivedIn > 0) status = 'PARTIAL';

      return {
        ...ag,
        isAgentKhata: true,
        agentName: ag.name,
        openingBalance,
        openingType,
        billsTotal,
        payableBillsTotal,
        receivableBillsTotal,
        signedBillsTotal,
        totalGrand,
        totalReceivableCharges,
        totalPaid: totalPaidOut,
        totalReceived: totalReceivedIn,
        totalRemaining: netBalance,
        netBalance,
        payableAmount,
        receivableAmount,
        balanceDirection,
        bills,
        allPayments: agentPayments,
        status
      };
    });

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      return enriched.filter(ag =>
        (ag.name || '').toLowerCase().includes(q) ||
        (ag.party || '').toLowerCase().includes(q) ||
        (ag.consignee || '').toLowerCase().includes(q) ||
        (ag.agency || '').toLowerCase().includes(q) ||
        (ag.port || '').toLowerCase().includes(q) ||
        (ag.phone || '').toLowerCase().includes(q)
      );
    }

    return enriched;
  }

  /**
   * Create a new Clearing Agent Khata (with optional Opening Balance & optional Initial Bill)
   */
  static async createAgent(data, currentUser) {
    const cleanName = String(data.name || '').trim();
    if (!cleanName) {
      throw ApiError.badRequest('Clearing Agent / Company name is required.');
    }

    const existing = await ClearingAgent.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.fn('TRIM', sequelize.col('name'))), cleanName.toLowerCase())
    });
    if (existing) {
      throw ApiError.conflict(`Clearing agent "${cleanName}" already exists.`);
    }

    const openingBalance = Math.max(0, Number(data.openingBalance) || 0);
    const openingType = String(data.openingType || 'PAYABLE').toUpperCase() === 'RECEIVABLE' ? 'RECEIVABLE' : 'PAYABLE';
    const initialBillAmount = Math.max(0, Number(data.initialBillAmount) || 0);
    const initialBillType = String(data.initialBillType || data.openingType || 'PAYABLE').toUpperCase() === 'RECEIVABLE' ? 'RECEIVABLE' : 'PAYABLE';
    const initialBillNo = String(data.initialBillNo || '').trim() || `CLR-${Date.now().toString().slice(-4)}`;
    const initialBillDate = String(data.initialBillDate || '').trim() || new Date().toISOString().split('T')[0];
    const initialContainerNo = String(data.initialContainerNo || '').trim() || 'N/A';
    const totalInitial = openingBalance + initialBillAmount;

    const t = await sequelize.transaction();
    let agent;
    try {
      const allAgents = await ClearingAgent.findAll({ attributes: ['id'], raw: true, transaction: t });
      let maxNum = 0;
      allAgents.forEach(a => {
        const m = String(a.id || '').match(/CAG-(\d+)/i);
        if (m) {
          const n = parseInt(m[1], 10);
          if (!isNaN(n) && n > maxNum) maxNum = n;
        }
      });
      const agentId = `CAG-${maxNum + 1}`;

      agent = await ClearingAgent.create({
        id: agentId,
        name: cleanName,
        party: data.party ? String(data.party).trim() : null,
        consignee: data.consignee ? String(data.consignee).trim() : null,
        agency: data.agency ? String(data.agency).trim() : null,
        port: data.port ? String(data.port).trim() : 'AKDP',
        phone: data.phone ? String(data.phone).trim() : null,
        openingBalance,
        openingType,
        notes: data.notes ? String(data.notes).trim() : null
      }, { transaction: t });

      let initialClearance = null;
      if (initialBillAmount > 0) {
        const clrId = `CLR-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
        initialClearance = await ContainerClearance.create({
          id: clrId,
          invoiceNo: initialBillNo,
          clearingAgent: cleanName,
          agentId: agent.id,
          consignee: agent.consignee || 'GUL TRADER',
          party: agent.party || 'TOOR HAJI',
          agency: agent.agency || 'ABASEEN',
          port: agent.port || 'AKDP',
          weight: '—',
          containerSize: '40 FT',
          gdNo: '',
          blNumber: '',
          containerNumber: initialContainerNo,
          billDate: initialBillDate,
          billType: initialBillType,
          purchaseId: null,
          customDuty: 0,
          shippingLineCharges: 0,
          portPayment: 0,
          clearanceCharges: 0,
          consigneeCharges: 0,
          dryPortExpenses: 0,
          serviceCharges: 0,
          agencyFee: 0,
          insCharges: 0,
          roadTransport: 0,
          driver: 0,
          craneLabour: 0,
          railway: 0,
          otherExpenses: initialBillAmount,
          totalDutyAmount: 0,
          totalExpenses: initialBillAmount,
          grandTotal: initialBillAmount,
          paidAmount: 0,
          remainingAmount: initialBillType === 'RECEIVABLE' ? -initialBillAmount : initialBillAmount,
          paymentStatus: initialBillType === 'RECEIVABLE' ? 'Receivable' : 'Unpaid',
          contactPhone: agent.phone || '',
          notes: data.notes ? String(data.notes).trim() : (initialBillType === 'RECEIVABLE' ? 'Initial Receivable Clearance Bill' : 'Initial Clearance Bill')
        }, { transaction: t });
      }

      await AuditService.log({
        action: 'Clearing Agent Khata Created',
        category: 'Import Clearing Khata',
        details: `Added clearing agent ${cleanName}${initialClearance ? ` with Initial Bill #${initialBillNo} (Rs. ${initialBillAmount.toLocaleString()})` : ''}`,
        impact: `Initial Khata: Rs. ${totalInitial.toLocaleString()} (Opening: Rs. ${openingBalance.toLocaleString()})`,
        user: currentUser,
        transaction: t
      });

      await t.commit();
    } catch (err) {
      if (!t.finished) await t.rollback();
      throw err;
    }

    if (totalInitial > 0) {
      NotificationService.createNotification({
        type: 'BILL',
        title: `Clearance Khata: ${cleanName}`,
        message: `${cleanName} ka clearance khata open hua (Initial Baqaya: Rs. ${totalInitial.toLocaleString()})`,
        category: 'Import Clearing',
        referenceId: agent.id,
        city: agent.port || 'AKDP',
        amount: totalInitial,
        urgency: 'info'
      }).catch(() => {});
    }

    const agentsList = await this.listAgents();
    return agentsList.find(a => a.id === agent.id) || agent;
  }

  /**
   * Update a Clearing Agent Khata profile & opening balance
   */
  static async updateAgent(id, data, currentUser) {
    const agent = await ClearingAgent.findByPk(id);
    if (!agent) throw ApiError.notFound(`Clearing agent "${id}" not found`);

    const nextName = data.name !== undefined ? String(data.name).trim() : agent.name;
    if (!nextName) throw ApiError.badRequest('Clearing Agent name is required.');

    if (nextName.toLowerCase() !== agent.name.toLowerCase()) {
      const dup = await ClearingAgent.findOne({
        where: {
          id: { [Op.ne]: id },
          [Op.and]: sequelize.where(sequelize.fn('LOWER', sequelize.fn('TRIM', sequelize.col('name'))), nextName.toLowerCase())
        }
      });
      if (dup) throw ApiError.conflict(`Clearing agent "${nextName}" already exists.`);
    }

    const oldName = agent.name;
    const t = await sequelize.transaction();
    try {
      await agent.update({
        name: nextName,
        party: data.party !== undefined ? (data.party ? String(data.party).trim() : null) : agent.party,
        consignee: data.consignee !== undefined ? (data.consignee ? String(data.consignee).trim() : null) : agent.consignee,
        agency: data.agency !== undefined ? (data.agency ? String(data.agency).trim() : null) : agent.agency,
        port: data.port !== undefined ? (data.port ? String(data.port).trim() : null) : agent.port,
        phone: data.phone !== undefined ? (data.phone ? String(data.phone).trim() : null) : agent.phone,
        openingBalance: data.openingBalance !== undefined ? Math.max(0, Number(data.openingBalance) || 0) : agent.openingBalance,
        openingType: data.openingType !== undefined
          ? (String(data.openingType).toUpperCase() === 'RECEIVABLE' ? 'RECEIVABLE' : 'PAYABLE')
          : agent.openingType,
        notes: data.notes !== undefined ? (data.notes ? String(data.notes).trim() : null) : agent.notes
      }, { transaction: t });

      if (nextName !== oldName) {
        await ContainerClearance.update(
          { clearingAgent: nextName },
          { where: { agentId: id }, transaction: t }
        );
        await ClearancePayment.update(
          { clearingAgent: nextName },
          { where: { agentId: id }, transaction: t }
        );
      }

      await AuditService.log({
        action: 'Clearing Agent Updated',
        category: 'Import Clearing Khata',
        details: `Updated clearing agent ${nextName}`,
        user: currentUser,
        transaction: t
      });

      await t.commit();
    } catch (err) {
      if (!t.finished) await t.rollback();
      throw err;
    }

    const agentsList = await this.listAgents();
    return agentsList.find(a => a.id === id) || agent;
  }

  /**
   * Delete a Clearing Agent Khata along with linked bills and payments
   */
  static async deleteAgent(id, currentUser) {
    const agent = await ClearingAgent.findByPk(id);
    if (!agent) throw ApiError.notFound(`Clearing agent "${id}" not found`);

    const t = await sequelize.transaction();
    try {
      const bills = await ContainerClearance.findAll({ where: { agentId: id }, attributes: ['id'], transaction: t });
      const billIds = bills.map(b => b.id);

      await ClearancePayment.destroy({
        where: {
          [Op.or]: [
            { agentId: id },
            ...(billIds.length > 0 ? [{ clearanceId: { [Op.in]: billIds } }] : [])
          ]
        },
        transaction: t
      });
      await ContainerClearance.destroy({ where: { agentId: id }, transaction: t });
      await agent.destroy({ transaction: t });

      await AuditService.log({
        action: 'Clearing Agent Deleted',
        category: 'Import Clearing Khata',
        details: `Deleted clearing agent ${agent.name} (${agent.id})`,
        user: currentUser,
        transaction: t
      });

      await t.commit();
      return { success: true, message: `Clearing agent "${agent.name}" deleted successfully` };
    } catch (err) {
      if (!t.finished) await t.rollback();
      throw err;
    }
  }

  /**
   * Record a payment against a Clearing Agent Khata (either linked to a bill or direct Khata / Opening Balance payment)
   */
  static async recordAgentPayment(agentId, data, currentUser) {
    if (data.clearanceId) {
      return await this.recordPayment(data.clearanceId, data, currentUser);
    }

    const agent = await ClearingAgent.findByPk(agentId);
    if (!agent) throw ApiError.notFound(`Clearing agent "${agentId}" not found`);

    const amount = Number(data.amount);
    if (isNaN(amount) || amount <= 0) {
      throw ApiError.badRequest('Payment amount must be greater than 0');
    }

    const paymentType = String(data.paymentType || 'PAID').toUpperCase() === 'RECEIVED' ? 'RECEIVED' : 'PAID';
    const paymentId = `CPAY-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;
    const payment = await ClearancePayment.create({
      id: paymentId,
      clearanceId: null,
      agentId: agent.id,
      clearingAgent: agent.name,
      date: data.date || new Date().toISOString().split('T')[0],
      amount,
      paymentType,
      paymentMethod: data.paymentMethod || 'Bank Transfer / Wire',
      refNo: data.refNo ? String(data.refNo).trim() : null,
      notes: data.notes ? String(data.notes).trim() : (paymentType === 'RECEIVED' ? 'Payment Received (Wasooli)' : 'Direct Khata Payment'),
      recordedBy: currentUser?.name || 'Admin Khan'
    });

    const dirLabel = paymentType === 'RECEIVED' ? 'Received Rs.' : 'Paid Rs.';
    const dirPrep = paymentType === 'RECEIVED' ? 'from' : 'to';

    AuditService.log({
      action: paymentType === 'RECEIVED' ? 'Clearance Payment Received' : 'Clearance Agent Payment Recorded',
      category: 'Import Clearing Khata',
      details: `${dirLabel} ${amount.toLocaleString()} ${dirPrep} ${agent.name} Khata`,
      user: currentUser
    }).catch(() => {});

    NotificationService.createNotification({
      type: 'PAYMENT',
      category: 'WASOOLI',
      title: paymentType === 'RECEIVED' ? 'Clearance Payment Received' : 'Clearance Payment Paid',
      message: `${dirLabel} ${amount.toLocaleString()} ${dirPrep} ${agent.name} (Khata)`,
      referenceId: agent.id,
      amount
    }).catch(() => {});

    const agentsList = await this.listAgents();
    return { payment, agent: agentsList.find(a => a.id === agent.id) || null };
  }

  /**
   * Calculate totals helper
   */
  static computeTotals(data) {
    const customDuty = Number(data.customDuty) || 0;
    const shippingLineCharges = Number(data.shippingLineCharges) || 0;
    const portPayment = Number(data.portPayment) || 0;
    const clearanceCharges = Number(data.clearanceCharges) || 0;
    const consigneeCharges = Number(data.consigneeCharges) || 0;
    const dryPortExpenses = Number(data.dryPortExpenses) || 0;
    const serviceCharges = Number(data.serviceCharges) || 0;
    const agencyFee = Number(data.agencyFee) || 0;
    const insCharges = Number(data.insCharges) || 0;
    const roadTransport = Number(data.roadTransport) || 0;
    const driver = Number(data.driver) || 0;
    const craneLabour = Number(data.craneLabour) || 0;
    const railway = Number(data.railway) || 0;
    const otherExpenses = Number(data.otherExpenses) || 0;

    const totalDutyAmount = customDuty;
    const totalExpenses = (
      shippingLineCharges +
      portPayment +
      clearanceCharges +
      consigneeCharges +
      dryPortExpenses + 
      serviceCharges + 
      agencyFee + 
      insCharges + 
      roadTransport + 
      driver + 
      craneLabour + 
      railway + 
      otherExpenses
    );

    const grandTotal = totalDutyAmount + totalExpenses;
    const billType = String(data.billType || 'PAYABLE').toUpperCase() === 'RECEIVABLE' ? 'RECEIVABLE' : 'PAYABLE';
    const paidAmount = Math.max(0, Number(data.paidAmount) || 0);
    const remainingAmount = billType === 'RECEIVABLE'
      ? paidAmount - grandTotal
      : grandTotal - paidAmount;

    let paymentStatus = billType === 'RECEIVABLE' ? 'Receivable' : 'Unpaid';
    if (remainingAmount === 0 && (grandTotal > 0 || paidAmount > 0)) {
      paymentStatus = 'Paid';
    } else if (billType === 'RECEIVABLE') {
      if (remainingAmount > 0) paymentStatus = 'Payable';
      else if (paidAmount > 0) paymentStatus = 'Partial';
    } else {
      if (remainingAmount < 0) paymentStatus = 'Advance';
      else if (paidAmount > 0) paymentStatus = 'Partial';
    }

    return {
      billType,
      customDuty,
      shippingLineCharges,
      portPayment,
      clearanceCharges,
      consigneeCharges,
      dryPortExpenses,
      serviceCharges,
      agencyFee,
      insCharges,
      roadTransport,
      driver,
      craneLabour,
      railway,
      otherExpenses,
      totalDutyAmount,
      totalExpenses,
      grandTotal,
      paidAmount,
      remainingAmount,
      paymentStatus
    };
  }

  /**
   * Create new Container Duty & Clearance Bill
   */
  static async createClearance(data, currentUser) {
    const computed = this.computeTotals(data);
    const id = `CLR-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;

    const linkedAgent = await this.findOrCreateAgent({
      agentId: data.agentId,
      clearingAgent: data.clearingAgent,
      party: data.party,
      consignee: data.consignee,
      agency: data.agency,
      port: data.port,
      contactPhone: data.contactPhone
    });

    const clearance = await ContainerClearance.create({
      id,
      invoiceNo: (data.invoiceNo || '1110').trim(),
      clearingAgent: linkedAgent.name,
      agentId: linkedAgent.id,
      consignee: (data.consignee || 'GUL TRADER').trim(),
      party: (data.party || 'TOOR HAJI').trim(),
      agency: (data.agency || 'ABASEEN').trim(),
      port: (data.port || 'AKDP').trim(),
      weight: (data.weight || '22 MT').trim(),
      containerSize: (data.containerSize || '40 FT').trim(),
      gdNo: (data.gdNo || '1610').trim(),
      blNumber: (data.blNumber || '026F533603').trim(),
      containerNumber: (data.containerNumber || 'BMOU4084980').trim(),
      openDate: data.openDate || null,
      goDate: data.goDate || null,
      billDate: data.billDate || new Date().toISOString().split('T')[0],
      purchaseId: null,
      ...computed,
      contactPhone: (data.contactPhone || '03349191961').trim(),
      notes: (data.notes || '').trim()
    });

    // If initial paid/received amount was provided, record initial entry in payments ledger
    if (computed.paidAmount > 0) {
      const initPayType = computed.billType === 'RECEIVABLE' ? 'RECEIVED' : 'PAID';
      try {
        await ClearancePayment.create({
          id: `CPAY-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`,
          clearanceId: id,
          agentId: clearance.agentId,
          clearingAgent: clearance.clearingAgent,
          date: clearance.billDate,
          amount: computed.paidAmount,
          paymentType: initPayType,
          paymentMethod: 'Bank Transfer / Initial Advance',
          refNo: `ADV-${clearance.invoiceNo}`,
          notes: initPayType === 'RECEIVED' ? 'Initial clearing recovery / received' : 'Initial clearing advance payment',
          recordedBy: currentUser?.name || 'Admin Khan'
        });
      } catch (err) {
        console.error('Failed to create initial clearance payment:', err);
      }
    }

    // Audit Log
    AuditService.log({
      action: 'Container Clearance Bill Created',
      category: 'Import Clearing',
      details: `Clearance Bill #${clearance.invoiceNo} (${clearance.clearingAgent}) recorded for Container #${clearance.containerNumber}. Total: Rs. ${computed.grandTotal.toLocaleString()}`,
      impact: `Duty: Rs. ${computed.totalDutyAmount.toLocaleString()}, Port Expenses: Rs. ${computed.totalExpenses.toLocaleString()}`,
      user: currentUser
    }).catch(() => {});

    // Notification
    NotificationService.createNotification({
      type: 'BILL',
      title: `Container Clearance: ${clearance.clearingAgent} (Inv #${clearance.invoiceNo})`,
      message: `Container #${clearance.containerNumber} clearance bill recorded. Total: Rs. ${computed.grandTotal.toLocaleString()}`,
      category: 'Import Clearing',
      referenceId: clearance.invoiceNo,
      city: clearance.port || 'AKDP',
      amount: computed.grandTotal,
      urgency: 'info'
    }).catch(() => {});

    return clearance;
  }

  /**
   * List all clearances with search and pagination
   */
  static async listClearances({ search, status, page = 1, limit = 50 } = {}) {
    const where = {};

    if (status && status !== 'ALL') {
      where.paymentStatus = status;
    }

    if (search && search.trim()) {
      const q = search.trim();
      where[Op.or] = [
        { invoiceNo: { [Op.like]: `%${q}%` } },
        { containerNumber: { [Op.like]: `%${q}%` } },
        { clearingAgent: { [Op.like]: `%${q}%` } },
        { consignee: { [Op.like]: `%${q}%` } },
        { party: { [Op.like]: `%${q}%` } },
        { blNumber: { [Op.like]: `%${q}%` } },
        { gdNo: { [Op.like]: `%${q}%` } }
      ];
    }

    const offset = (Number(page) - 1) * Number(limit);

    return await ContainerClearance.findAll({
      where,
      include: [
        { model: Purchase, as: 'purchase' },
        { model: ClearancePayment, as: 'payments' }
      ],
      order: [['billDate', 'DESC'], ['createdAt', 'DESC']],
      limit: Number(limit),
      offset: Number(offset)
    });
  }

  /**
   * Get single clearance bill
   */
  static async getClearanceById(id) {
    const item = await ContainerClearance.findByPk(id, {
      include: [
        { model: Purchase, as: 'purchase' },
        { model: ClearancePayment, as: 'payments' }
      ]
    });
    if (!item) throw ApiError.notFound(`Clearance bill "${id}" not found`);
    return item;
  }

  /**
   * Shared helper: recalculate a Clearance Bill's paidAmount, remainingAmount, and paymentStatus
   */
  static async recalculateBillFromPayments(clearanceId) {
    const clearance = await ContainerClearance.findByPk(clearanceId);
    if (!clearance) return null;

    const allPayments = await ClearancePayment.findAll({ where: { clearanceId } });
    const paidOut = allPayments
      .filter(p => String(p.paymentType || 'PAID').toUpperCase() !== 'RECEIVED')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const receivedIn = allPayments
      .filter(p => String(p.paymentType || 'PAID').toUpperCase() === 'RECEIVED')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);

    const billType = String(clearance.billType || 'PAYABLE').toUpperCase() === 'RECEIVABLE' ? 'RECEIVABLE' : 'PAYABLE';
    const netSettled = billType === 'RECEIVABLE' ? (receivedIn - paidOut) : (paidOut - receivedIn);
    const grandTotal = Number(clearance.grandTotal) || 0;
    const signedBillBase = billType === 'RECEIVABLE' ? -grandTotal : grandTotal;
    const remainingAmount = signedBillBase + receivedIn - paidOut;

    let paymentStatus;
    if (remainingAmount === 0 && (grandTotal > 0 || paidOut > 0 || receivedIn > 0)) {
      paymentStatus = 'Paid';
    } else if (billType === 'RECEIVABLE') {
      if (remainingAmount > 0) paymentStatus = 'Payable';
      else if (netSettled > 0) paymentStatus = 'Partial';
      else paymentStatus = 'Receivable';
    } else {
      if (remainingAmount < 0) paymentStatus = 'Advance';
      else if (netSettled > 0) paymentStatus = 'Partial';
      else paymentStatus = 'Unpaid';
    }

    await clearance.update({
      paidAmount: Math.max(0, netSettled),
      remainingAmount,
      paymentStatus
    });

    return { clearance, paidOut, receivedIn, netPaid: netSettled, remainingAmount, paymentStatus };
  }

  /**
   * Record a payment (Paid Out or Received In) against a Container Clearance Bill
   */
  static async recordPayment(clearanceId, data, currentUser) {
    const clearance = await ContainerClearance.findByPk(clearanceId);
    if (!clearance) throw ApiError.notFound(`Clearance bill "${clearanceId}" not found`);

    const amount = Number(data.amount);
    if (isNaN(amount) || amount <= 0) {
      throw ApiError.badRequest('Payment amount must be greater than 0');
    }

    const paymentType = String(data.paymentType || 'PAID').toUpperCase() === 'RECEIVED' ? 'RECEIVED' : 'PAID';
    const paymentId = `CPAY-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;

    const payment = await ClearancePayment.create({
      id: paymentId,
      clearanceId,
      agentId: clearance.agentId || null,
      clearingAgent: clearance.clearingAgent,
      date: data.date || new Date().toISOString().split('T')[0],
      amount,
      paymentType,
      paymentMethod: data.paymentMethod || 'Bank Transfer / Wire',
      refNo: data.refNo ? String(data.refNo).trim() : null,
      notes: data.notes ? String(data.notes).trim() : null,
      recordedBy: currentUser?.name || 'Admin Khan'
    });

    const recalc = await this.recalculateBillFromPayments(clearanceId);
    const remainingAmount = recalc?.remainingAmount ?? 0;

    const verb = paymentType === 'RECEIVED' ? 'Received Rs.' : 'Paid Rs.';
    const prep = paymentType === 'RECEIVED' ? 'from' : 'to';

    AuditService.log({
      action: paymentType === 'RECEIVED' ? 'Clearance Payment Received' : 'Clearance Payment Recorded',
      category: 'Import Clearing Khata',
      details: `${verb} ${amount.toLocaleString()} ${prep} ${clearance.clearingAgent} for Bill #${clearance.invoiceNo} (Container: ${clearance.containerNumber})`,
      impact: `New Balance: Rs. ${remainingAmount.toLocaleString()}`,
      user: currentUser
    }).catch(() => {});

    NotificationService.createNotification({
      type: 'PAYMENT',
      category: 'WASOOLI',
      title: paymentType === 'RECEIVED' ? 'Clearance Payment Received' : 'Clearance Payment Paid',
      message: `${verb} ${amount.toLocaleString()} ${prep} ${clearance.clearingAgent} against Inv #${clearance.invoiceNo}.`,
      referenceId: clearance.id,
      amount
    }).catch(() => {});

    const updated = await this.getClearanceById(clearanceId);
    return { payment, clearance: updated };
  }

  /**
   * Get payments history for a clearance bill
   */
  static async getPayments(clearanceId) {
    const clearance = await ContainerClearance.findByPk(clearanceId);
    if (!clearance) throw ApiError.notFound(`Clearance bill "${clearanceId}" not found`);

    return await ClearancePayment.findAll({
      where: { clearanceId },
      order: [['date', 'DESC'], ['createdAt', 'DESC']]
    });
  }

  /**
   * Delete a clearance payment entry
   */
  static async deletePayment(paymentId, currentUser) {
    const payment = await ClearancePayment.findByPk(paymentId);
    if (!payment) throw ApiError.notFound(`Payment "${paymentId}" not found`);

    const clearanceId = payment.clearanceId;
    const clearance = clearanceId ? await ContainerClearance.findByPk(clearanceId) : null;
    const deletedAmount = Number(payment.amount) || 0;

    await payment.destroy();

    // Recalculate totals
    if (clearance && clearanceId) {
      await this.recalculateBillFromPayments(clearanceId);
    }

    AuditService.log({
      action: 'Clearance Payment Deleted',
      category: 'Import Clearing Khata',
      details: `Reverted payment of Rs. ${deletedAmount.toLocaleString()} for Clearance #${clearance?.invoiceNo || clearanceId}`,
      user: currentUser
    }).catch(() => {});

    const updated = clearance ? await this.getClearanceById(clearanceId) : null;
    return { success: true, clearance: updated };
  }

  /**
   * Update a clearance payment entry
   */
  static async updatePayment(paymentId, data, currentUser) {
    const payment = await ClearancePayment.findByPk(paymentId);
    if (!payment) throw ApiError.notFound(`Payment "${paymentId}" not found`);

    const clearanceId = payment.clearanceId;
    const clearance = clearanceId ? await ContainerClearance.findByPk(clearanceId) : null;
    const oldAmount = Number(payment.amount) || 0;
    const newAmount = data.amount !== undefined ? Math.max(0, Number(data.amount) || 0) : oldAmount;

    await payment.update({
      amount: newAmount,
      paymentType: data.paymentType !== undefined
        ? (String(data.paymentType).toUpperCase() === 'RECEIVED' ? 'RECEIVED' : 'PAID')
        : payment.paymentType,
      date: data.date || payment.date,
      paymentMethod: data.paymentMethod || payment.paymentMethod,
      refNo: data.refNo !== undefined ? data.refNo : payment.refNo,
      notes: data.notes !== undefined ? data.notes : payment.notes
    });

    // Recalculate totals
    if (clearance && clearanceId) {
      await this.recalculateBillFromPayments(clearanceId);
    }

    AuditService.log({
      action: 'Clearance Payment Updated',
      category: 'Import Clearing Khata',
      details: `Updated payment of Rs. ${newAmount.toLocaleString()} (was Rs. ${oldAmount.toLocaleString()}) for Clearance #${clearance?.invoiceNo || clearanceId}`,
      user: currentUser
    }).catch(() => {});

    const updated = clearance ? await this.getClearanceById(clearanceId) : null;
    return { success: true, payment, clearance: updated };
  }

  /**
   * Update clearance bill
   */
  static async updateClearance(id, data, currentUser) {
    const clearance = await ContainerClearance.findByPk(id);
    if (!clearance) throw ApiError.notFound(`Clearance bill "${id}" not found`);

    const billType = data.billType !== undefined
      ? (String(data.billType).toUpperCase() === 'RECEIVABLE' ? 'RECEIVABLE' : 'PAYABLE')
      : (String(clearance.billType || 'PAYABLE').toUpperCase() === 'RECEIVABLE' ? 'RECEIVABLE' : 'PAYABLE');
    const computed = this.computeTotals({ ...data, billType });

    // Target settled amount entered by the user
    const targetPaidAmount = data.paidAmount !== undefined 
      ? Math.max(0, Number(data.paidAmount) || 0) 
      : (Number(clearance.paidAmount) || 0);

    const remainingAmount = billType === 'RECEIVABLE'
      ? targetPaidAmount - computed.grandTotal
      : computed.grandTotal - targetPaidAmount;
    const paymentStatus = remainingAmount === 0 && (computed.grandTotal > 0 || targetPaidAmount > 0)
      ? 'Paid'
      : billType === 'RECEIVABLE'
        ? (remainingAmount > 0 ? 'Payable' : targetPaidAmount > 0 ? 'Partial' : 'Receivable')
        : (remainingAmount < 0 ? 'Advance' : targetPaidAmount > 0 ? 'Partial' : 'Unpaid');

    const currentAgent = data.clearingAgent ? String(data.clearingAgent).trim() : clearance.clearingAgent;
    const billDate = data.billDate || clearance.billDate;
    const linkedAgent = await this.findOrCreateAgent({
      agentId: data.agentId || (currentAgent === clearance.clearingAgent ? clearance.agentId : null),
      clearingAgent: currentAgent,
      party: data.party !== undefined ? data.party : clearance.party,
      consignee: data.consignee !== undefined ? data.consignee : clearance.consignee,
      agency: data.agency !== undefined ? data.agency : clearance.agency,
      port: data.port !== undefined ? data.port : clearance.port,
      contactPhone: data.contactPhone !== undefined ? data.contactPhone : clearance.contactPhone
    });
    const nextAgentId = linkedAgent?.id || clearance.agentId || null;

    // Handle ClearancePayment ledger synchronization
    const existingPayments = await ClearancePayment.findAll({ where: { clearanceId: id } });

    if (existingPayments.length === 0) {
      if (targetPaidAmount > 0) {
        await ClearancePayment.create({
          id: `CPAY-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`,
          clearanceId: id,
          agentId: nextAgentId,
          clearingAgent: currentAgent,
          date: billDate,
          amount: targetPaidAmount,
          paymentType: billType === 'RECEIVABLE' ? 'RECEIVED' : 'PAID',
          paymentMethod: 'Bank Transfer / Initial Advance',
          refNo: `ADV-${data.invoiceNo ? String(data.invoiceNo).trim() : clearance.invoiceNo}`,
          notes: billType === 'RECEIVABLE' ? 'Initial clearing recovery / received' : 'Initial clearing advance payment',
          recordedBy: currentUser?.name || 'Admin Khan'
        });
      }
    } else if (existingPayments.length === 1) {
      if (targetPaidAmount > 0) {
        const syncedType = existingPayments[0].refNo?.startsWith('ADV-')
          ? (billType === 'RECEIVABLE' ? 'RECEIVED' : 'PAID')
          : existingPayments[0].paymentType;
        await existingPayments[0].update({
          amount: targetPaidAmount,
          paymentType: syncedType,
          clearingAgent: currentAgent,
          agentId: nextAgentId,
          date: billDate
        });
      } else {
        await existingPayments[0].destroy();
      }
    } else {
      // Multiple payment installments in ledger — preserve signed net settled balance
      const paidOut = existingPayments
        .filter(p => String(p.paymentType || 'PAID').toUpperCase() !== 'RECEIVED')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const receivedIn = existingPayments
        .filter(p => String(p.paymentType || 'PAID').toUpperCase() === 'RECEIVED')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const ledgerSettled = billType === 'RECEIVABLE' ? (receivedIn - paidOut) : (paidOut - receivedIn);
      const delta = data.paidAmount !== undefined ? (targetPaidAmount - ledgerSettled) : 0;

      // Keep clearingAgent in sync across all payments
      if (currentAgent !== clearance.clearingAgent || nextAgentId !== clearance.agentId) {
        await ClearancePayment.update(
          { clearingAgent: currentAgent, agentId: nextAgentId },
          { where: { clearanceId: id } }
        );
      }

      if (delta !== 0) {
        const targetType = billType === 'RECEIVABLE' ? 'RECEIVED' : 'PAID';
        const advPayment = existingPayments.find(p => p.refNo?.startsWith('ADV-') && p.paymentType === targetType)
          || existingPayments.find(p => p.paymentType === targetType);
        if (advPayment && (Number(advPayment.amount) + delta) >= 0) {
          await advPayment.update({
            amount: Number(advPayment.amount) + delta,
            clearingAgent: currentAgent
          });
        } else if (delta > 0) {
          await ClearancePayment.create({
            id: `CPAY-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`,
            clearanceId: id,
            agentId: nextAgentId,
            clearingAgent: currentAgent,
            date: billDate,
            amount: delta,
            paymentType: targetType,
            paymentMethod: 'Bank Transfer / Adjustment',
            refNo: `ADJ-${data.invoiceNo ? String(data.invoiceNo).trim() : clearance.invoiceNo}`,
            notes: 'Payment adjustment on bill edit',
            recordedBy: currentUser?.name || 'Admin Khan'
          });
        }
      }
    }

    // Clean foreign keys and date values
    const purchaseId = data.purchaseId && String(data.purchaseId).trim() ? String(data.purchaseId).trim() : null;
    const openDate = data.openDate && String(data.openDate).trim() ? data.openDate : null;
    const goDate = data.goDate && String(data.goDate).trim() ? data.goDate : null;

    const oldTotalExpenses = Number(clearance.totalExpenses || 0);

    await clearance.update({
      invoiceNo: data.invoiceNo ? String(data.invoiceNo).trim() : clearance.invoiceNo,
      clearingAgent: currentAgent,
      agentId: nextAgentId,
      consignee: data.consignee !== undefined ? String(data.consignee).trim() : clearance.consignee,
      party: data.party !== undefined ? String(data.party).trim() : clearance.party,
      agency: data.agency !== undefined ? String(data.agency).trim() : clearance.agency,
      port: data.port !== undefined ? String(data.port).trim() : clearance.port,
      weight: data.weight !== undefined ? String(data.weight).trim() : clearance.weight,
      containerSize: data.containerSize !== undefined ? String(data.containerSize).trim() : clearance.containerSize,
      gdNo: data.gdNo !== undefined ? String(data.gdNo).trim() : clearance.gdNo,
      blNumber: data.blNumber !== undefined ? String(data.blNumber).trim() : clearance.blNumber,
      containerNumber: data.containerNumber ? String(data.containerNumber).trim() : clearance.containerNumber,
      openDate,
      goDate,
      billDate,
      purchaseId,
      ...computed,
      paidAmount: targetPaidAmount,
      remainingAmount,
      paymentStatus,
      contactPhone: data.contactPhone !== undefined ? String(data.contactPhone).trim() : clearance.contactPhone,
      notes: data.notes !== undefined ? String(data.notes).trim() : clearance.notes
    });

    if (existingPayments.length > 0) {
      await this.recalculateBillFromPayments(id);
    }

    AuditService.log({
      action: 'Container Clearance Bill Updated',
      category: 'Import Clearing',
      details: `Updated Clearance Bill #${clearance.invoiceNo} (${clearance.containerNumber})`,
      impact: `Grand Total: Rs. ${computed.grandTotal.toLocaleString()} | Paid: Rs. ${targetPaidAmount.toLocaleString()} | Due: Rs. ${remainingAmount.toLocaleString()}`,
      user: currentUser
    }).catch(() => {});

    return await this.getClearanceById(id);
  }

  /**
   * Delete clearance bill
   */
  static async deleteClearance(id, currentUser) {
    const clearance = await ContainerClearance.findByPk(id);
    if (!clearance) throw ApiError.notFound(`Clearance bill "${id}" not found`);

    const invoiceNo = clearance.invoiceNo;
    const containerNumber = clearance.containerNumber;

    await clearance.destroy();

    AuditService.log({
      action: 'Container Clearance Bill Deleted',
      category: 'Import Clearing',
      details: `Deleted Clearance Bill #${invoiceNo} (${containerNumber})`,
      user: currentUser
    }).catch(() => {});

    return { success: true, message: `Clearance bill #${invoiceNo} deleted successfully` };
  }
}

module.exports = ClearanceService;

