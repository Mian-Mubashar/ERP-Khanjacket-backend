const fs = require('fs');
const path = require('path');
const ApiResponse = require('../utils/apiResponse');

const APPLE_REVIEWER_EMAIL = 'apple.review@khanjackethouse.com';
const DEMO_STORE_PATH = path.join(__dirname, '../../data/apple-review-demo.json');

const todayIso = () => new Date().toISOString().split('T')[0];
const daysAgoIso = (days) => new Date(Date.now() - days * 86400000).toISOString().split('T')[0];

/**
 * Build a fresh, self-consistent dummy dataset strictly scoped to the Apple Review account.
 * Counts match requirements:
 *  - 5 sample jacket inventory items (with sizes & stock counts)
 *  - 2 sample China container shipments (purchases + 2 demo factory suppliers)
 *  - 2 sample delivery challans (outward dispatches)
 *  - 2 sample customer credit ledger entries (2 demo shopkeepers + 2 payment receipts)
 */
function buildDefaultDemoData() {
  const now = new Date().toISOString();

  const articles = [
    {
      id: 'ART-DEMO-101',
      articleNo: 'KJ-DEMO-101',
      name: 'Alpine Down Puffer Jacket',
      category: 'Winter Puffer',
      stuff: 'Parachute',
      description: 'Sample winter down puffer with detachable hood (Demo Item)',
      sizes: 'M, L, XL, 2XL',
      color: 'Jet Black',
      warehouseLocation: 'Demo Hall A - Rack 01',
      initialStock: 150,
      totalPurchased: 150,
      totalOut: 30,
      currentStock: 120,
      unitCost: 2200,
      unitSalePrice: 2850,
      unitPrice: 2850,
      minAlertStock: 40,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'ART-DEMO-102',
      articleNo: 'KJ-DEMO-102',
      name: 'Urban Quilted Bomber Jacket',
      category: 'Bomber',
      stuff: 'Softshell Fleece',
      description: 'Sample ribbed-cuff quilted bomber jacket (Demo Item)',
      sizes: 'S, M, L, XL',
      color: 'Olive Green',
      warehouseLocation: 'Demo Hall A - Rack 02',
      initialStock: 100,
      totalPurchased: 100,
      totalOut: 15,
      currentStock: 85,
      unitCost: 1950,
      unitSalePrice: 2550,
      unitPrice: 2550,
      minAlertStock: 35,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'ART-DEMO-103',
      articleNo: 'KJ-DEMO-103',
      name: 'Denim Sherpa Collar Jacket',
      category: 'Denim Winter',
      stuff: 'Selvedge Denim',
      description: 'Sample fleece-lined winter denim jacket (Demo Item)',
      sizes: 'M, L, XL',
      color: 'Indigo Blue',
      warehouseLocation: 'Demo Hall B - Rack 01',
      initialStock: 60,
      totalPurchased: 60,
      totalOut: 0,
      currentStock: 60,
      unitCost: 2400,
      unitSalePrice: 3100,
      unitPrice: 3100,
      minAlertStock: 25,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'ART-DEMO-104',
      articleNo: 'KJ-DEMO-104',
      name: 'Executive Faux-Leather Biker Jacket',
      category: 'Leather',
      stuff: 'PU Matte Leather',
      description: 'Sample matte PU biker jacket with zip pockets (Demo Item)',
      sizes: 'M, L, XL, 2XL',
      color: 'Espresso Brown',
      warehouseLocation: 'Demo Hall B - Rack 02',
      initialStock: 42,
      totalPurchased: 42,
      totalOut: 0,
      currentStock: 42,
      unitCost: 3100,
      unitSalePrice: 3950,
      unitPrice: 3950,
      minAlertStock: 20,
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'ART-DEMO-105',
      articleNo: 'KJ-DEMO-105',
      name: 'Tech Fleece Windbreaker Jacket',
      category: 'Windbreaker',
      stuff: 'Micro-Fleece',
      description: 'Sample lightweight lined windbreaker (Demo Item)',
      sizes: 'S, M, L, XL, 2XL',
      color: 'Charcoal Grey',
      warehouseLocation: 'Demo Hall A - Rack 03',
      initialStock: 95,
      totalPurchased: 95,
      totalOut: 0,
      currentStock: 95,
      unitCost: 1650,
      unitSalePrice: 2150,
      unitPrice: 2150,
      minAlertStock: 30,
      createdAt: now,
      updatedAt: now
    }
  ];

  // Supporting demo suppliers for the 2 China container shipments
  const suppliers = [
    {
      id: 'SUP-DEMO-01',
      name: 'Wei Zhang (Demo)',
      company: 'Yiwu Winter Apparel Co., Ltd.',
      contactPerson: 'Wei Zhang',
      city: 'Yiwu, China',
      address: 'Futian Market District 2, Yiwu (Demo)',
      phone: '+86-579-0000-1101',
      currency: 'RMB',
      openingBalance: 0,
      totalPurchases: 560000,
      totalPayments: 400000,
      remainingBalance: 160000,
      notes: 'Demo China supplier for App Store Review sandbox',
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'SUP-DEMO-02',
      name: 'Li Ming (Demo)',
      company: 'Guangzhou Outerwear Factory',
      contactPerson: 'Li Ming',
      city: 'Guangzhou, China',
      address: 'Baiyun Apparel Zone, Guangzhou (Demo)',
      phone: '+86-20-0000-2202',
      currency: 'RMB',
      openingBalance: 0,
      totalPurchases: 430950,
      totalPayments: 430950,
      remainingBalance: 0,
      notes: 'Demo China supplier for App Store Review sandbox',
      createdAt: now,
      updatedAt: now
    }
  ];

  // 2 Sample China Container Shipments
  const purchases = [
    {
      id: 'PUR-DEMO-201',
      invoiceNo: 'CN-DEMO-2026-01',
      supplierId: 'SUP-DEMO-01',
      supplierName: 'Yiwu Winter Apparel Co., Ltd.',
      containerNo: 'MSCU-DEMO-4401',
      purchaseDate: daysAgoIso(12),
      currency: 'RMB',
      itemsSubtotal: 525000,
      extraExpenses: 35000,
      expenseNote: 'Demo Sea Freight & Port Handling',
      totalBill: 560000,
      paidAmount: 400000,
      remainingAmount: 160000,
      paymentStatus: 'Partial',
      paymentMethod: 'Bank TT / Wire Transfer',
      notes: 'Container #1 sample China winter shipment (Demo)',
      items: [
        {
          id: 'PITEM-DEMO-1',
          purchaseId: 'PUR-DEMO-201',
          articleNo: 'KJ-DEMO-101',
          articleName: 'Alpine Down Puffer Jacket',
          category: 'Winter Puffer',
          quantity: 150,
          unitCost: 2200,
          total: 330000
        },
        {
          id: 'PITEM-DEMO-2',
          purchaseId: 'PUR-DEMO-201',
          articleNo: 'KJ-DEMO-102',
          articleName: 'Urban Quilted Bomber Jacket',
          category: 'Bomber',
          quantity: 100,
          unitCost: 1950,
          total: 195000
        }
      ],
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'PUR-DEMO-202',
      invoiceNo: 'CN-DEMO-2026-02',
      supplierId: 'SUP-DEMO-02',
      supplierName: 'Guangzhou Outerwear Factory',
      containerNo: 'COSU-DEMO-8812',
      purchaseDate: daysAgoIso(5),
      currency: 'RMB',
      itemsSubtotal: 430950,
      extraExpenses: 0,
      expenseNote: 'Freight Included',
      totalBill: 430950,
      paidAmount: 430950,
      remainingAmount: 0,
      paymentStatus: 'Paid',
      paymentMethod: 'Bank TT / Wire Transfer',
      notes: 'Container #2 sample China winter shipment (Demo)',
      items: [
        {
          id: 'PITEM-DEMO-3',
          purchaseId: 'PUR-DEMO-202',
          articleNo: 'KJ-DEMO-103',
          articleName: 'Denim Sherpa Collar Jacket',
          category: 'Denim Winter',
          quantity: 60,
          unitCost: 2400,
          total: 144000
        },
        {
          id: 'PITEM-DEMO-4',
          purchaseId: 'PUR-DEMO-202',
          articleNo: 'KJ-DEMO-104',
          articleName: 'Executive Faux-Leather Biker Jacket',
          category: 'Leather',
          quantity: 42,
          unitCost: 3100,
          total: 130200
        },
        {
          id: 'PITEM-DEMO-5',
          purchaseId: 'PUR-DEMO-202',
          articleNo: 'KJ-DEMO-105',
          articleName: 'Tech Fleece Windbreaker Jacket',
          category: 'Windbreaker',
          quantity: 95,
          unitCost: 1650,
          total: 156750
        }
      ],
      createdAt: now,
      updatedAt: now
    }
  ];

  // 2 Sample Customers for Customer Credit Ledger
  const customers = [
    {
      id: 'CUST-DEMO-01',
      shopName: 'Crescent Garments (Demo)',
      shopkeeperName: 'Tariq Mahmood',
      city: 'Lahore',
      area: 'Anarkali Market',
      marketAddress: 'Shop #14, Main Anarkali Bazaar, Lahore (Demo)',
      phone: '0300-0001101',
      phone2: '',
      openingBalance: 0,
      totalPiecesReceived: 30,
      totalBill: 85500,
      totalPaid: 50000,
      totalReturned: 0,
      remainingBalance: 35500,
      inUgrahi: true,
      ugrahiRoute: 'Lahore Route A',
      daysPending: 4,
      lastPaymentDate: daysAgoIso(2),
      notes: 'Demo wholesale shopkeeper #1 (App Store Review)',
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'CUST-DEMO-02',
      shopName: 'Starlight Menswear (Demo)',
      shopkeeperName: 'Salman Raza',
      city: 'Karachi',
      area: 'Tariq Road',
      marketAddress: 'Plot 22, Dolmen Arcade, Tariq Road, Karachi (Demo)',
      phone: '0300-0001102',
      phone2: '',
      openingBalance: 0,
      totalPiecesReceived: 15,
      totalBill: 38250,
      totalPaid: 18250,
      totalReturned: 0,
      remainingBalance: 20000,
      inUgrahi: true,
      ugrahiRoute: 'Karachi Route B',
      daysPending: 1,
      lastPaymentDate: daysAgoIso(1),
      notes: 'Demo wholesale shopkeeper #2 (App Store Review)',
      createdAt: now,
      updatedAt: now
    }
  ];

  // 2 Sample Delivery Challans (Outward Dispatches)
  const outward = [
    {
      id: 'OUT-DEMO-301',
      challanNo: 'CH-DEMO-101',
      gatePassNo: 'GP-DEMO-01',
      customerId: 'CUST-DEMO-01',
      customerName: 'Crescent Garments (Demo)',
      customerPhone: '0300-0001101',
      city: 'Lahore',
      destination: 'Anarkali Market, Lahore',
      date: daysAgoIso(4),
      articleNo: 'KJ-DEMO-101',
      articleName: 'Alpine Down Puffer Jacket',
      category: 'Winter Puffer',
      stuff: 'Parachute',
      quantity: 30,
      saleRate: 2850,
      totalSaleAmount: 85500,
      paidAmount: 50000,
      remainingAmount: 35500,
      isWithoutStock: false,
      billSource: 'Warehouse',
      notes: 'Demo delivery challan #1 for Crescent Garments',
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'OUT-DEMO-302',
      challanNo: 'CH-DEMO-102',
      gatePassNo: 'GP-DEMO-02',
      customerId: 'CUST-DEMO-02',
      customerName: 'Starlight Menswear (Demo)',
      customerPhone: '0300-0001102',
      city: 'Karachi',
      destination: 'Tariq Road, Karachi',
      date: daysAgoIso(2),
      articleNo: 'KJ-DEMO-102',
      articleName: 'Urban Quilted Bomber Jacket',
      category: 'Bomber',
      stuff: 'Softshell Fleece',
      quantity: 15,
      saleRate: 2550,
      totalSaleAmount: 38250,
      paidAmount: 18250,
      remainingAmount: 20000,
      isWithoutStock: false,
      billSource: 'Khan Jacket',
      notes: 'Demo delivery challan #2 for Starlight Menswear',
      createdAt: now,
      updatedAt: now
    }
  ];

  // 2 Sample Customer Credit Ledger Entries (Wasooli / Payments)
  const customerPayments = [
    {
      id: 'PAY-DEMO-401',
      customerId: 'CUST-DEMO-01',
      customerName: 'Crescent Garments (Demo)',
      city: 'Lahore',
      route: 'Lahore Route A',
      amount: 50000,
      date: daysAgoIso(2),
      paymentMethod: 'Bank Transfer',
      refNo: 'DEMO-RCPT-101',
      notes: 'Demo credit ledger receipt #1 against CH-DEMO-101',
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'PAY-DEMO-402',
      customerId: 'CUST-DEMO-02',
      customerName: 'Starlight Menswear (Demo)',
      city: 'Karachi',
      route: 'Karachi Route B',
      amount: 18250,
      date: daysAgoIso(1),
      paymentMethod: 'Cash Receipt',
      refNo: 'DEMO-RCPT-102',
      notes: 'Demo credit ledger receipt #2 against CH-DEMO-102',
      createdAt: now,
      updatedAt: now
    }
  ];

  const supplierPayments = [
    {
      id: 'SPAY-DEMO-501',
      supplierId: 'SUP-DEMO-01',
      supplierName: 'Yiwu Winter Apparel Co., Ltd.',
      amount: 400000,
      date: daysAgoIso(10),
      paymentMethod: 'Bank TT / Wire Transfer',
      refNo: 'TT-DEMO-01',
      notes: 'Demo supplier advance for CN-DEMO-2026-01',
      createdAt: now,
      updatedAt: now
    }
  ];

  const cities = [
    { id: 1, name: 'Lahore', totalShops: 1, totalMalSent: 30 },
    { id: 2, name: 'Karachi', totalShops: 1, totalMalSent: 15 }
  ];

  const areas = [
    { id: 1, name: 'Anarkali Market', cityName: 'Lahore', cityId: 1 },
    { id: 2, name: 'Tariq Road', cityName: 'Karachi', cityId: 2 }
  ];

  const stuffs = [
    'Micro-Fleece',
    'PU Matte Leather',
    'Parachute',
    'Selvedge Denim',
    'Softshell Fleece'
  ];

  const categories = [
    'Bomber',
    'Denim Winter',
    'Leather',
    'Windbreaker',
    'Winter Puffer'
  ];

  const locations = [
    'Demo Hall A - Rack 01',
    'Demo Hall A - Rack 02',
    'Demo Hall A - Rack 03',
    'Demo Hall B - Rack 01',
    'Demo Hall B - Rack 02'
  ];

  const notifications = [
    {
      id: 'NOTIF-DEMO-1',
      type: 'SYSTEM',
      title: 'Apple App Review Demo Sandbox Active',
      message: 'You are viewing isolated sample inventory, container shipments, challans, and customer credit ledger data.',
      category: 'Demo Info',
      referenceId: null,
      city: 'Lahore',
      customerName: '',
      amount: 0,
      urgency: 'normal',
      isRead: false,
      createdAt: now
    }
  ];

  const auditLogs = [
    {
      id: 'AUD-DEMO-1',
      action: 'Demo Sandbox Initialized',
      category: 'System',
      details: 'Isolated Apple App Review sample dataset loaded (5 articles, 2 containers, 2 challans, 2 credit entries).',
      impact: 'Production database untouched',
      userName: 'Apple App Review Demo',
      timestamp: now,
      createdAt: now
    }
  ];

  return {
    articles,
    suppliers,
    purchases,
    customers,
    outward,
    customerPayments,
    supplierPayments,
    customerReturns: [],
    cities,
    areas,
    stuffs,
    categories,
    locations,
    notifications,
    auditLogs
  };
}

class AppleReviewSandboxService {
  static sendError(res, message, statusCode = 400) {
    return res.status(statusCode).json({
      success: false,
      message
    });
  }

  static isReviewer(user) {
    return Boolean(user && String(user.email || '').toLowerCase().trim() === APPLE_REVIEWER_EMAIL);
  }

  static ensureStoreDir() {
    const dir = path.dirname(DEMO_STORE_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  static resetDemoStore() {
    this.ensureStoreDir();
    const fresh = buildDefaultDemoData();
    fs.writeFileSync(DEMO_STORE_PATH, JSON.stringify(fresh, null, 2), 'utf8');
    return fresh;
  }

  static removeDemoStore() {
    if (fs.existsSync(DEMO_STORE_PATH)) {
      fs.unlinkSync(DEMO_STORE_PATH);
      return true;
    }
    return false;
  }

  static loadStore() {
    this.ensureStoreDir();
    if (!fs.existsSync(DEMO_STORE_PATH)) {
      return this.resetDemoStore();
    }
    try {
      const raw = fs.readFileSync(DEMO_STORE_PATH, 'utf8');
      return JSON.parse(raw);
    } catch (_) {
      return this.resetDemoStore();
    }
  }

  static saveStore(store) {
    this.ensureStoreDir();
    fs.writeFileSync(DEMO_STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
  }

  static appendAudit(store, action, category, details, impact = 'Demo sandbox only') {
    const now = new Date().toISOString();
    store.auditLogs.unshift({
      id: `AUD-DEMO-${Date.now().toString().slice(-5)}`,
      action,
      category,
      details,
      impact,
      userName: 'Apple App Review Demo',
      timestamp: now,
      createdAt: now
    });
    if (store.auditLogs.length > 50) {
      store.auditLogs = store.auditLogs.slice(0, 50);
    }
  }

  /**
   * Keep sandbox customer khata numbers synced with sandbox outward, payments, and returns.
   */
  static reconcileDemoCustomers(store) {
    store.customers = store.customers.map((c) => {
      const dispatches = store.outward.filter((o) => String(o.customerId) === String(c.id));
      const payments = store.customerPayments.filter((p) => String(p.customerId) === String(c.id));
      const returns = store.customerReturns.filter((r) => String(r.customerId) === String(c.id));

      const billed = dispatches.reduce((s, d) => s + (Number(d.totalSaleAmount) || 0), 0);
      const paid = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const returned = returns.reduce((s, r) => s + (Number(r.totalAmount) || 0), 0);
      const opening = Number(c.openingBalance) || 0;
      const totalBill = opening + billed;
      const remainingBalance = totalBill - (paid + returned);
      const totalPiecesReceived = Math.max(
        0,
        dispatches.reduce((s, d) => s + (!d.isWithoutStock ? (Number(d.quantity) || 0) : 0), 0) -
          returns.reduce((s, r) => s + (Number(r.quantity) || 0), 0)
      );

      return {
        ...c,
        openingBalance: opening,
        totalBill,
        totalPaid: paid,
        totalReturned: returned,
        remainingBalance,
        totalPiecesReceived
      };
    });
  }

  static reconcileDemoSuppliers(store) {
    store.suppliers = store.suppliers.map((sup) => {
      const supPurchases = store.purchases.filter((p) => String(p.supplierId) === String(sup.id));
      const supPayments = store.supplierPayments.filter((p) => String(p.supplierId) === String(sup.id));
      const directPaid = supPurchases.reduce((s, p) => s + (Number(p.paidAmount) || 0), 0);
      const ledgerPaid = supPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const totalPurchases = supPurchases.reduce((s, p) => s + (Number(p.totalBill) || 0), 0);
      const totalPayments = Math.max(directPaid, ledgerPaid);
      const remainingBalance = (Number(sup.openingBalance) || 0) + totalPurchases - totalPayments;

      return {
        ...sup,
        totalPurchases,
        totalPayments,
        remainingBalance
      };
    });
  }

  /**
   * Express middleware hooked immediately after authentication in auth.js.
   * Never lets `apple.review@khanjackethouse.com` query or mutate production MySQL tables.
   */
  static middleware(req, res, next) {
    if (!this.isReviewer(req.user)) {
      return next();
    }

    const fullPath = (req.originalUrl || req.url || '').split('?')[0];
    const prefix = '/api/v1';
    const routePath = fullPath.startsWith(prefix) ? fullPath.slice(prefix.length) : fullPath;
    const method = req.method.toUpperCase();

    // Allow auth profile & account self-deletion to run through real Auth flow,
    // while strictly blocking Admin role-switching.
    if (routePath === '/auth/switch-role') {
      return this.sendError(
        res,
        'Demo reviewer account is restricted to Staff preview and cannot switch to Admin role.',
        403
      );
    }
    if (routePath.startsWith('/auth')) {
      return next();
    }

    // Block production admin / security / backup / push settings
    if (
      routePath.startsWith('/devices') ||
      routePath.startsWith('/backup') ||
      routePath === '/notifications/test-push' ||
      routePath === '/notifications/cleanup'
    ) {
      return this.sendError(
        res,
        'Demo reviewer account does not have access to production admin or security settings.',
        403
      );
    }

    // Block Clearance Agent Admin ledger mutations (read stays clean empty demo list)
    if (routePath.startsWith('/clearances')) {
      if (method === 'GET') {
        return ApiResponse.success(res, [], 'Demo clearance view');
      }
      return this.sendError(
        res,
        'Clearance Khata modifications are disabled in the Apple App Review demo account.',
        403
      );
    }

    try {
      const store = this.loadStore();
      return this.routeDemoRequest(routePath, method, req, res, store);
    } catch (error) {
      return next(error);
    }
  }

  static routeDemoRequest(routePath, method, req, res, store) {
    const qSearch = String(req.query?.search || '').trim().toLowerCase();

    // --- 1. REPORTS / DASHBOARD ---
    if (routePath === '/reports/dashboard' && method === 'GET') {
      this.reconcileDemoCustomers(store);
      this.reconcileDemoSuppliers(store);
      const totalPieces = store.articles.reduce((s, a) => s + (Number(a.currentStock) || 0), 0);
      const totalValuationPKR = store.articles.reduce(
        (s, a) => s + (Number(a.currentStock) || 0) * (Number(a.unitCost) || 0),
        0
      );
      const lowStockAlertCount = store.articles.filter(
        (a) => (Number(a.currentStock) || 0) <= (Number(a.minAlertStock) || 0)
      ).length;

      return ApiResponse.success(
        res,
        {
          stock: {
            totalPieces,
            totalValuationPKR,
            uniqueArticlesCount: store.articles.length,
            lowStockAlertCount
          },
          financials: {
            supplierPayables: store.suppliers.reduce((s, sup) => s + (Number(sup.remainingBalance) || 0), 0),
            customerReceivables: store.customers.reduce((s, c) => s + (Number(c.remainingBalance) || 0), 0),
            totalPurchasesInward: store.purchases.reduce((s, p) => s + (Number(p.totalBill) || 0), 0),
            totalSalesOutward: store.outward.reduce((s, o) => s + (Number(o.totalSaleAmount) || 0), 0)
          },
          counts: {
            articles: store.articles.length,
            suppliers: store.suppliers.length,
            customers: store.customers.length,
            purchases: store.purchases.length,
            outwardDispatches: store.outward.length,
            totalOutwardPieces: store.outward.reduce((s, o) => s + (Number(o.quantity) || 0), 0)
          }
        },
        'Demo dashboard metrics computed'
      );
    }

    // --- 2. ARTICLES (5 sample inventory items + demo CRUD) ---
    if (routePath === '/articles' && method === 'GET') {
      const filtered = qSearch
        ? store.articles.filter((a) =>
            `${a.articleNo} ${a.name} ${a.category} ${a.stuff} ${a.color}`
              .toLowerCase()
              .includes(qSearch)
          )
        : store.articles;
      return ApiResponse.success(res, filtered, 'Demo articles retrieved');
    }

    if (routePath.startsWith('/articles/') && method === 'GET') {
      const articleNo = decodeURIComponent(routePath.slice('/articles/'.length));
      const article = store.articles.find(
        (a) => a.articleNo.toLowerCase() === articleNo.toLowerCase() || String(a.id) === articleNo
      );
      if (!article) return this.sendError(res, `Demo article ${articleNo} not found`, 404);
      return ApiResponse.success(res, article, 'Demo article details retrieved');
    }

    if (routePath === '/articles' && method === 'POST') {
      const body = req.body || {};
      const articleNo = String(body.articleNo || `KJ-DEMO-${Date.now().toString().slice(-3)}`).trim().toUpperCase();
      if (store.articles.some((a) => a.articleNo.toLowerCase() === articleNo.toLowerCase())) {
        return this.sendError(res, `Article ${articleNo} already exists in demo warehouse`, 409);
      }
      const stock = Number(body.initialStock ?? body.currentStock) || 0;
      const now = new Date().toISOString();
      const created = {
        id: `ART-DEMO-${Date.now().toString().slice(-4)}`,
        articleNo,
        name: String(body.name || 'New Demo Jacket').trim(),
        category: String(body.category || 'Winter Puffer').trim(),
        stuff: String(body.stuff || 'Parachute').trim(),
        description: String(body.description || '').trim(),
        sizes: String(body.sizes || 'M, L, XL').trim(),
        color: String(body.color || '').trim(),
        warehouseLocation: String(body.warehouseLocation || 'Demo Hall A - Rack 01').trim(),
        initialStock: stock,
        totalPurchased: stock,
        totalOut: 0,
        currentStock: stock,
        unitCost: Number(body.unitCost) || 0,
        unitSalePrice: Number(body.unitSalePrice ?? body.unitPrice) || 0,
        unitPrice: Number(body.unitSalePrice ?? body.unitPrice) || 0,
        minAlertStock: Number(body.minAlertStock) || 20,
        createdAt: now,
        updatedAt: now
      };
      store.articles.unshift(created);
      this.appendAudit(store, 'Demo Article Created', 'Inventory', `Added demo article ${articleNo}`);
      this.saveStore(store);
      return ApiResponse.created(res, created, 'Demo article created successfully');
    }

    if (routePath.startsWith('/articles/') && (method === 'PUT' || method === 'PATCH')) {
      const articleNo = decodeURIComponent(routePath.slice('/articles/'.length));
      const idx = store.articles.findIndex(
        (a) => a.articleNo.toLowerCase() === articleNo.toLowerCase() || String(a.id) === articleNo
      );
      if (idx === -1) return this.sendError(res, `Demo article ${articleNo} not found`, 404);
      const body = req.body || {};
      const existing = store.articles[idx];
      const nextSalePrice = body.unitSalePrice !== undefined
        ? Number(body.unitSalePrice)
        : body.unitPrice !== undefined
          ? Number(body.unitPrice)
          : existing.unitSalePrice;
      const updated = {
        ...existing,
        ...body,
        articleNo: existing.articleNo,
        unitCost: body.unitCost !== undefined ? Number(body.unitCost) : existing.unitCost,
        unitSalePrice: nextSalePrice,
        unitPrice: nextSalePrice,
        currentStock: body.currentStock !== undefined ? Number(body.currentStock) : existing.currentStock,
        minAlertStock: body.minAlertStock !== undefined ? Number(body.minAlertStock) : existing.minAlertStock,
        updatedAt: new Date().toISOString()
      };
      store.articles[idx] = updated;
      this.appendAudit(store, 'Demo Article Updated', 'Inventory', `Updated demo article ${existing.articleNo}`);
      this.saveStore(store);
      return ApiResponse.success(res, updated, 'Demo article updated successfully');
    }

    if (routePath.startsWith('/articles/') && method === 'DELETE') {
      const articleNo = decodeURIComponent(routePath.slice('/articles/'.length));
      const idx = store.articles.findIndex(
        (a) => a.articleNo.toLowerCase() === articleNo.toLowerCase() || String(a.id) === articleNo
      );
      if (idx === -1) return this.sendError(res, `Demo article ${articleNo} not found`, 404);
      const [removed] = store.articles.splice(idx, 1);
      this.appendAudit(store, 'Demo Article Deleted', 'Inventory', `Removed demo article ${removed.articleNo}`);
      this.saveStore(store);
      return ApiResponse.success(res, { deleted: true, articleNo: removed.articleNo }, 'Demo article deleted successfully');
    }

    // --- 3. PURCHASES (2 sample China container shipments + demo CRUD) ---
    if (routePath === '/purchases' && method === 'GET') {
      const filtered = qSearch
        ? store.purchases.filter((p) =>
            `${p.invoiceNo} ${p.containerNo} ${p.supplierName}`.toLowerCase().includes(qSearch)
          )
        : store.purchases;
      return ApiResponse.success(res, filtered, 'Demo China purchases retrieved');
    }

    if (routePath.startsWith('/purchases/') && method === 'GET') {
      const id = decodeURIComponent(routePath.slice('/purchases/'.length));
      const purchase = store.purchases.find((p) => String(p.id) === id);
      if (!purchase) return this.sendError(res, `Demo purchase ${id} not found`, 404);
      return ApiResponse.success(res, purchase, 'Demo purchase details retrieved');
    }

    if (routePath === '/purchases' && method === 'POST') {
      const body = req.body || {};
      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (rawItems.length === 0) {
        return this.sendError(res, 'At least one item line is required for purchase entry', 400);
      }
      const items = rawItems.map((it, i) => {
        const qty = Number(it.quantity) || 0;
        const unitCost = Number(it.unitCost) || 0;
        const artNo = String(it.articleNo || '').trim().toUpperCase();
        const art = store.articles.find((a) => a.articleNo.toUpperCase() === artNo);
        if (art) {
          art.currentStock = (Number(art.currentStock) || 0) + qty;
          art.totalPurchased = (Number(art.totalPurchased) || 0) + qty;
        }
        return {
          id: `PITEM-DEMO-${Date.now().toString().slice(-4)}-${i}`,
          articleNo: artNo,
          articleName: it.articleName || art?.name || artNo,
          category: it.category || art?.category || 'General',
          quantity: qty,
          unitCost,
          total: qty * unitCost
        };
      });
      const itemsSubtotal = items.reduce((s, it) => s + it.total, 0);
      const extraExpenses = Number(body.extraExpenses) || 0;
      const totalBill = itemsSubtotal + extraExpenses;
      const paidAmount = Number(body.paidAmount) || 0;
      const remainingAmount = totalBill - paidAmount;
      const now = new Date().toISOString();
      const created = {
        id: `PUR-DEMO-${Date.now().toString().slice(-4)}`,
        invoiceNo: String(body.invoiceNo || `CN-DEMO-${Date.now().toString().slice(-4)}`).trim(),
        supplierId: body.supplierId || store.suppliers[0]?.id || 'SUP-DEMO-01',
        supplierName: body.supplierName || store.suppliers[0]?.company || 'Demo Supplier',
        containerNo: body.containerNo || 'DEMO-CONT-NEW',
        purchaseDate: body.purchaseDate || todayIso(),
        currency: body.currency || 'RMB',
        itemsSubtotal,
        extraExpenses,
        expenseNote: body.expenseNote || 'Demo Freight & Clearing',
        totalBill,
        paidAmount,
        remainingAmount,
        paymentStatus: remainingAmount <= 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid',
        paymentMethod: body.paymentMethod || 'Bank TT / Wire Transfer',
        notes: body.notes || '',
        items,
        createdAt: now,
        updatedAt: now
      };
      store.purchases.unshift(created);
      this.reconcileDemoSuppliers(store);
      this.appendAudit(store, 'Demo Container Recorded', 'China Purchases', `Recorded ${created.invoiceNo}`);
      this.saveStore(store);
      return ApiResponse.created(res, created, 'Demo purchase recorded and demo stock incremented');
    }

    if (routePath.startsWith('/purchases/') && (method === 'PUT' || method === 'PATCH')) {
      const id = decodeURIComponent(routePath.slice('/purchases/'.length));
      const idx = store.purchases.findIndex((p) => String(p.id) === id);
      if (idx === -1) return this.sendError(res, `Demo purchase ${id} not found`, 404);
      const existing = store.purchases[idx];
      const body = req.body || {};
      const extraExpenses = body.extraExpenses !== undefined ? Number(body.extraExpenses) : existing.extraExpenses;
      const paidAmount = body.paidAmount !== undefined ? Number(body.paidAmount) : existing.paidAmount;
      const totalBill = existing.itemsSubtotal + extraExpenses;
      const remainingAmount = totalBill - paidAmount;
      const updated = {
        ...existing,
        ...body,
        id: existing.id,
        extraExpenses,
        totalBill,
        paidAmount,
        remainingAmount,
        paymentStatus: remainingAmount <= 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid',
        updatedAt: new Date().toISOString()
      };
      store.purchases[idx] = updated;
      this.reconcileDemoSuppliers(store);
      this.saveStore(store);
      return ApiResponse.success(res, updated, 'Demo purchase updated successfully');
    }

    if (routePath.startsWith('/purchases/') && method === 'DELETE') {
      const id = decodeURIComponent(routePath.slice('/purchases/'.length));
      const idx = store.purchases.findIndex((p) => String(p.id) === id);
      if (idx === -1) return this.sendError(res, `Demo purchase ${id} not found`, 404);
      const [removed] = store.purchases.splice(idx, 1);
      for (const it of removed.items || []) {
        const art = store.articles.find((a) => a.articleNo === it.articleNo);
        if (art) {
          art.currentStock = Math.max(0, (Number(art.currentStock) || 0) - (Number(it.quantity) || 0));
          art.totalPurchased = Math.max(0, (Number(art.totalPurchased) || 0) - (Number(it.quantity) || 0));
        }
      }
      this.reconcileDemoSuppliers(store);
      this.saveStore(store);
      return ApiResponse.success(res, { deleted: true, id }, 'Demo purchase deleted and demo stock reverted');
    }

    // --- 4. SUPPLIERS ---
    if (routePath === '/suppliers' && method === 'GET') {
      this.reconcileDemoSuppliers(store);
      return ApiResponse.success(res, store.suppliers, 'Demo suppliers retrieved');
    }

    if (routePath.startsWith('/suppliers/') && method === 'GET') {
      this.reconcileDemoSuppliers(store);
      const id = decodeURIComponent(routePath.slice('/suppliers/'.length));
      const sup = store.suppliers.find((s) => String(s.id) === id);
      if (!sup) return this.sendError(res, `Demo supplier ${id} not found`, 404);
      return ApiResponse.success(
        res,
        {
          ...sup,
          purchases: store.purchases.filter((p) => String(p.supplierId) === String(id)),
          payments: store.supplierPayments.filter((p) => String(p.supplierId) === String(id))
        },
        'Demo supplier retrieved'
      );
    }

    // --- 5. OUTWARD DISPATCHES / DELIVERY CHALLANS (2 sample challans + demo CRUD) ---
    if (routePath === '/outward' && method === 'GET') {
      const filtered = qSearch
        ? store.outward.filter((o) =>
            `${o.challanNo} ${o.customerName} ${o.articleNo} ${o.city}`.toLowerCase().includes(qSearch)
          )
        : store.outward;
      return ApiResponse.success(res, filtered, 'Demo outward challans retrieved');
    }

    if (routePath === '/outward' && method === 'POST') {
      const body = req.body || {};
      const qty = Number(body.quantity) || 0;
      if (qty <= 0) return this.sendError(res, 'Dispatched quantity must be greater than 0', 400);

      const isWithoutStock = Boolean(body.isWithoutStock) || String(body.articleNo || '').toUpperCase() === 'DIRECT-SALE';
      const articleNo = isWithoutStock ? 'DIRECT-SALE' : String(body.articleNo || '').trim().toUpperCase();
      let article = null;
      if (!isWithoutStock) {
        article = store.articles.find((a) => a.articleNo.toUpperCase() === articleNo);
        if (!article) {
          return this.sendError(res, `Demo article ${articleNo} not found`, 404);
        }
        if ((Number(article.currentStock) || 0) < qty) {
          return this.sendError(res, `Insufficient demo stock for ${articleNo} (${article.currentStock} pcs left)`, 400);
        }
        article.currentStock -= qty;
        article.totalOut = (Number(article.totalOut) || 0) + qty;
      }

      const saleRate = Number(body.unitSalePrice) || (article ? Number(article.unitSalePrice) : 0);
      const totalSaleAmount = qty * saleRate;
      const paidAmount = Number(body.paidAmount) || 0;
      const now = new Date().toISOString();
      const customer = body.customerId
        ? store.customers.find((c) => String(c.id) === String(body.customerId))
        : null;

      const created = {
        id: `OUT-DEMO-${Date.now().toString().slice(-4)}`,
        challanNo: String(body.challanNo || `CH-DEMO-${Date.now().toString().slice(-3)}`).trim(),
        gatePassNo: String(body.gatePassNo || '').trim(),
        customerId: customer ? customer.id : (body.customerId || null),
        customerName: customer ? customer.shopName : String(body.customerName || 'Demo Shopkeeper').trim(),
        customerPhone: body.customerPhone || customer?.phone || '',
        city: body.city || customer?.city || 'Lahore',
        destination: body.destination || body.city || customer?.city || 'Lahore',
        date: body.date || todayIso(),
        articleNo,
        articleName: body.articleName || article?.name || 'Direct Sale',
        category: body.category || article?.category || 'General',
        stuff: body.stuff || article?.stuff || '',
        quantity: qty,
        saleRate,
        totalSaleAmount,
        paidAmount,
        remainingAmount: totalSaleAmount - paidAmount,
        isWithoutStock,
        billSource: body.billSource || 'Warehouse',
        notes: body.notes || '',
        createdAt: now,
        updatedAt: now
      };
      store.outward.unshift(created);

      if (paidAmount > 0 && created.customerId) {
        store.customerPayments.unshift({
          id: `PAY-DEMO-${Date.now().toString().slice(-4)}`,
          customerId: created.customerId,
          customerName: created.customerName,
          city: created.city,
          route: customer?.ugrahiRoute || created.city,
          amount: paidAmount,
          date: created.date,
          paymentMethod: body.paymentMethod || 'Cash Receipt',
          refNo: `UPFRONT-${created.challanNo}`,
          notes: `Upfront receipt on demo challan ${created.challanNo}`,
          createdAt: now,
          updatedAt: now
        });
      }

      this.reconcileDemoCustomers(store);
      this.appendAudit(store, 'Demo Challan Created', 'Outward', `Dispatched ${created.challanNo} (${qty} pcs)`);
      this.saveStore(store);
      return ApiResponse.created(res, created, 'Demo outward challan recorded');
    }

    if (routePath.startsWith('/outward/') && (method === 'PUT' || method === 'PATCH')) {
      const id = decodeURIComponent(routePath.slice('/outward/'.length));
      const idx = store.outward.findIndex((o) => String(o.id) === id);
      if (idx === -1) return this.sendError(res, `Demo outward ${id} not found`, 404);
      const existing = store.outward[idx];
      const body = req.body || {};
      const qty = body.quantity !== undefined ? Number(body.quantity) : existing.quantity;
      const saleRate = body.unitSalePrice !== undefined ? Number(body.unitSalePrice) : existing.saleRate;
      const totalSaleAmount = qty * saleRate;
      const paidAmount = body.paidAmount !== undefined ? Number(body.paidAmount) : existing.paidAmount;
      const updated = {
        ...existing,
        ...body,
        id: existing.id,
        quantity: qty,
        saleRate,
        totalSaleAmount,
        paidAmount,
        remainingAmount: totalSaleAmount - paidAmount,
        updatedAt: new Date().toISOString()
      };
      store.outward[idx] = updated;
      this.reconcileDemoCustomers(store);
      this.saveStore(store);
      return ApiResponse.success(res, updated, 'Demo outward challan updated');
    }

    if (routePath.startsWith('/outward/') && method === 'DELETE') {
      const id = decodeURIComponent(routePath.slice('/outward/'.length));
      const idx = store.outward.findIndex((o) => String(o.id) === id);
      if (idx === -1) return this.sendError(res, `Demo outward ${id} not found`, 404);
      const [removed] = store.outward.splice(idx, 1);
      if (!removed.isWithoutStock) {
        const art = store.articles.find((a) => a.articleNo === removed.articleNo);
        if (art) {
          art.currentStock = (Number(art.currentStock) || 0) + (Number(removed.quantity) || 0);
          art.totalOut = Math.max(0, (Number(art.totalOut) || 0) - (Number(removed.quantity) || 0));
        }
      }
      this.reconcileDemoCustomers(store);
      this.saveStore(store);
      return ApiResponse.success(res, { deleted: true, id }, 'Demo outward challan deleted');
    }

    // --- 6. CUSTOMERS & CREDIT LEDGER ---
    if (routePath === '/customers' && method === 'GET') {
      this.reconcileDemoCustomers(store);
      const filtered = qSearch
        ? store.customers.filter((c) =>
            `${c.shopName} ${c.shopkeeperName} ${c.city} ${c.phone} ${c.id}`
              .toLowerCase()
              .includes(qSearch)
          )
        : store.customers;
      return ApiResponse.success(res, filtered, 'Demo customers retrieved');
    }

    if (routePath.startsWith('/customers/') && method === 'GET') {
      this.reconcileDemoCustomers(store);
      const id = decodeURIComponent(routePath.slice('/customers/'.length));
      const cust = store.customers.find((c) => String(c.id) === id);
      if (!cust) return this.sendError(res, `Demo customer ${id} not found`, 404);
      return ApiResponse.success(
        res,
        {
          ...cust,
          dispatches: store.outward.filter((o) => String(o.customerId) === String(id)),
          payments: store.customerPayments.filter((p) => String(p.customerId) === String(id)),
          returns: store.customerReturns.filter((r) => String(r.customerId) === String(id))
        },
        'Demo customer khata retrieved'
      );
    }

    if (routePath === '/customers' && method === 'POST') {
      const body = req.body || {};
      const now = new Date().toISOString();
      const newId = `CUST-DEMO-${Date.now().toString().slice(-4)}`;
      const opening = Number(body.openingBalance) || 0;
      const created = {
        id: newId,
        shopName: String(body.shopName || 'New Demo Shop').trim(),
        shopkeeperName: String(body.shopkeeperName || '').trim(),
        city: String(body.city || 'Lahore').trim(),
        area: body.area || null,
        marketAddress: String(body.marketAddress || '').trim(),
        phone: String(body.phone || '').trim(),
        phone2: String(body.phone2 || '').trim(),
        openingBalance: opening,
        totalPiecesReceived: 0,
        totalBill: opening,
        totalPaid: 0,
        totalReturned: 0,
        remainingBalance: opening,
        inUgrahi: Boolean(body.inUgrahi),
        ugrahiRoute: String(body.ugrahiRoute || '').trim(),
        daysPending: 0,
        lastPaymentDate: '',
        notes: String(body.notes || '').trim(),
        createdAt: now,
        updatedAt: now
      };
      store.customers.push(created);

      const initialBillAmt = Number(body.initialBillAmount) || 0;
      if (initialBillAmt > 0) {
        store.outward.unshift({
          id: `OUT-DEMO-${Date.now().toString().slice(-4)}`,
          challanNo: String(body.initialBillNo || `CH-DEMO-${Date.now().toString().slice(-3)}`).trim(),
          gatePassNo: '',
          customerId: newId,
          customerName: created.shopName,
          customerPhone: created.phone,
          city: created.city,
          destination: created.city,
          date: body.initialBillDate || todayIso(),
          articleNo: 'DIRECT-SALE',
          articleName: 'Opening / Initial Demo Bill',
          category: 'General',
          stuff: '',
          quantity: 1,
          saleRate: initialBillAmt,
          totalSaleAmount: initialBillAmt,
          paidAmount: 0,
          remainingAmount: initialBillAmt,
          isWithoutStock: true,
          billSource: body.initialMaalSource || 'Warehouse',
          notes: 'Initial bill created with demo customer',
          createdAt: now,
          updatedAt: now
        });
      }

      this.reconcileDemoCustomers(store);
      this.appendAudit(store, 'Demo Customer Created', 'Customers', `Added ${created.shopName}`);
      this.saveStore(store);
      const latest = store.customers.find((c) => c.id === newId) || created;
      return ApiResponse.created(res, latest, 'Demo shopkeeper registered successfully');
    }

    if (routePath.startsWith('/customers/') && (method === 'PUT' || method === 'PATCH')) {
      const id = decodeURIComponent(routePath.slice('/customers/'.length));
      const idx = store.customers.findIndex((c) => String(c.id) === id);
      if (idx === -1) return this.sendError(res, `Demo customer ${id} not found`, 404);
      const existing = store.customers[idx];
      const updated = {
        ...existing,
        ...(req.body || {}),
        id: existing.id,
        updatedAt: new Date().toISOString()
      };
      store.customers[idx] = updated;
      this.reconcileDemoCustomers(store);
      this.saveStore(store);
      return ApiResponse.success(res, store.customers[idx], 'Demo customer updated successfully');
    }

    if (routePath.startsWith('/customers/') && method === 'DELETE') {
      const id = decodeURIComponent(routePath.slice('/customers/'.length));
      const idx = store.customers.findIndex((c) => String(c.id) === id);
      if (idx === -1) return this.sendError(res, `Demo customer ${id} not found`, 404);
      store.customers.splice(idx, 1);
      store.customerPayments = store.customerPayments.filter((p) => String(p.customerId) !== id);
      store.outward = store.outward.filter((o) => String(o.customerId) !== id);
      this.saveStore(store);
      return ApiResponse.success(res, { deleted: true, id }, 'Demo customer deleted successfully');
    }

    // --- 7. PAYMENTS (Customer Credit Ledger + Supplier Ledger) ---
    if (routePath === '/payments/customer' && method === 'GET') {
      return ApiResponse.success(res, store.customerPayments, 'Demo customer payments retrieved');
    }

    if (routePath === '/payments/customer' && method === 'POST') {
      const body = req.body || {};
      const amount = Number(body.amount) || 0;
      if (amount <= 0) return this.sendError(res, 'Payment amount must be greater than 0', 400);
      const cust = store.customers.find((c) => String(c.id) === String(body.customerId));
      if (!cust) return this.sendError(res, `Demo customer ${body.customerId} not found`, 404);
      const now = new Date().toISOString();
      const created = {
        id: `PAY-DEMO-${Date.now().toString().slice(-4)}`,
        customerId: cust.id,
        customerName: cust.shopName,
        city: cust.city,
        route: cust.ugrahiRoute || cust.city,
        amount,
        date: body.date || todayIso(),
        paymentMethod: body.paymentMethod || 'Cash Receipt',
        refNo: body.refNo || `DEMO-RCPT-${Date.now().toString().slice(-3)}`,
        notes: body.notes || '',
        createdAt: now,
        updatedAt: now
      };
      store.customerPayments.unshift(created);
      cust.lastPaymentDate = created.date;
      this.reconcileDemoCustomers(store);
      this.appendAudit(store, 'Demo Payment Received', 'Credit Ledger', `Rs. ${amount} from ${cust.shopName}`);
      this.saveStore(store);
      return ApiResponse.created(res, created, 'Demo customer payment recorded');
    }

    if (routePath.startsWith('/payments/customer/') && (method === 'PUT' || method === 'PATCH')) {
      const id = decodeURIComponent(routePath.slice('/payments/customer/'.length));
      const idx = store.customerPayments.findIndex((p) => String(p.id) === id);
      if (idx === -1) return this.sendError(res, `Demo payment ${id} not found`, 404);
      const body = req.body || {};
      store.customerPayments[idx] = {
        ...store.customerPayments[idx],
        ...body,
        amount: body.amount !== undefined ? Number(body.amount) : store.customerPayments[idx].amount,
        updatedAt: new Date().toISOString()
      };
      this.reconcileDemoCustomers(store);
      this.saveStore(store);
      return ApiResponse.success(res, store.customerPayments[idx], 'Demo payment updated');
    }

    if (routePath.startsWith('/payments/customer/') && method === 'DELETE') {
      const id = decodeURIComponent(routePath.slice('/payments/customer/'.length));
      const idx = store.customerPayments.findIndex((p) => String(p.id) === id);
      if (idx === -1) return this.sendError(res, `Demo payment ${id} not found`, 404);
      store.customerPayments.splice(idx, 1);
      this.reconcileDemoCustomers(store);
      this.saveStore(store);
      return ApiResponse.success(res, { deleted: true, id }, 'Demo payment deleted');
    }

    if (routePath === '/payments/supplier' && method === 'GET') {
      return ApiResponse.success(res, store.supplierPayments, 'Demo supplier payments retrieved');
    }

    if (routePath === '/payments/supplier' && method === 'POST') {
      const body = req.body || {};
      const amount = Number(body.amount) || 0;
      const sup = store.suppliers.find((s) => String(s.id) === String(body.supplierId));
      if (!sup) return this.sendError(res, `Demo supplier ${body.supplierId} not found`, 404);
      const now = new Date().toISOString();
      const created = {
        id: `SPAY-DEMO-${Date.now().toString().slice(-4)}`,
        supplierId: sup.id,
        supplierName: sup.company,
        amount,
        date: body.date || todayIso(),
        paymentMethod: body.paymentMethod || 'Bank TT / Wire Transfer',
        refNo: body.refNo || '',
        notes: body.notes || '',
        createdAt: now,
        updatedAt: now
      };
      store.supplierPayments.unshift(created);
      this.reconcileDemoSuppliers(store);
      this.saveStore(store);
      return ApiResponse.created(res, created, 'Demo supplier payment recorded');
    }

    // --- 8. CUSTOMER RETURNS ---
    if (routePath === '/customer-returns' && method === 'GET') {
      return ApiResponse.success(res, store.customerReturns, 'Demo customer returns retrieved');
    }

    // --- 9. LOOKUPS: CITIES, AREAS, STUFFS, CATEGORIES, LOCATIONS ---
    if (routePath === '/cities') {
      if (method === 'GET') return ApiResponse.success(res, store.cities, 'Demo cities retrieved');
      if (method === 'POST') {
        const name = String(req.body?.name || '').trim();
        if (!name) return this.sendError(res, 'City name is required', 400);
        const city = { id: store.cities.length + 1, name, totalShops: 0, totalMalSent: 0 };
        store.cities.push(city);
        this.saveStore(store);
        return ApiResponse.created(res, city, 'Demo city added');
      }
    }

    if (routePath === '/areas') {
      if (method === 'GET') return ApiResponse.success(res, store.areas, 'Demo areas retrieved');
      if (method === 'POST') {
        const area = {
          id: store.areas.length + 1,
          name: String(req.body?.name || '').trim(),
          cityName: String(req.body?.cityName || 'Lahore').trim()
        };
        store.areas.push(area);
        this.saveStore(store);
        return ApiResponse.created(res, area, 'Demo area added');
      }
    }

    if (routePath === '/stuffs') {
      if (method === 'GET') return ApiResponse.success(res, store.stuffs, 'Demo stuffs retrieved');
      if (method === 'POST') {
        const name = String(req.body?.name || '').trim();
        if (name && !store.stuffs.includes(name)) {
          store.stuffs.push(name);
          this.saveStore(store);
        }
        return ApiResponse.created(res, name, 'Demo stuff added');
      }
    }

    if (routePath === '/stuffs/categories') {
      if (method === 'GET') return ApiResponse.success(res, store.categories, 'Demo categories retrieved');
      if (method === 'POST') {
        const name = String(req.body?.name || '').trim();
        if (name && !store.categories.includes(name)) {
          store.categories.push(name);
          this.saveStore(store);
        }
        return ApiResponse.created(res, name, 'Demo category added');
      }
    }

    if (routePath === '/locations') {
      if (method === 'GET') return ApiResponse.success(res, store.locations, 'Demo locations retrieved');
      if (method === 'POST') {
        const name = String(req.body?.name || '').trim();
        if (name && !store.locations.includes(name)) {
          store.locations.push(name);
          this.saveStore(store);
        }
        return ApiResponse.created(res, name, 'Demo location added');
      }
    }

    // --- 10. NOTIFICATIONS & DEMO-SCOPED AUDIT LOGS ---
    if (routePath === '/notifications' && method === 'GET') {
      return ApiResponse.success(
        res,
        {
          total: store.notifications.length,
          page: 1,
          limit: 50,
          retentionDays: 10,
          cutoffDate: daysAgoIso(10),
          notifications: store.notifications
        },
        'Demo notifications retrieved'
      );
    }

    if (routePath === '/notifications/read-all' && method === 'PATCH') {
      store.notifications = store.notifications.map((n) => ({ ...n, isRead: true }));
      this.saveStore(store);
      return ApiResponse.success(res, { updated: store.notifications.length }, 'Demo notifications marked read');
    }

    if (routePath.startsWith('/notifications/') && routePath.endsWith('/read') && method === 'PATCH') {
      const id = routePath.slice('/notifications/'.length, -'/read'.length);
      store.notifications = store.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n));
      this.saveStore(store);
      return ApiResponse.success(res, { id, isRead: true }, 'Demo notification marked read');
    }

    if (routePath === '/audit' && method === 'GET') {
      return ApiResponse.paginated(res, store.auditLogs, store.auditLogs.length, 1, 20, 'Demo audit logs retrieved');
    }

    // Fail-closed: NEVER let any unmapped route fall through to real MySQL business tables
    return this.sendError(
      res,
      'This action is disabled in the Apple App Review demo sandbox to protect production data.',
      403
    );
  }
}

module.exports = {
  APPLE_REVIEWER_EMAIL,
  DEMO_STORE_PATH,
  AppleReviewSandboxService
};
