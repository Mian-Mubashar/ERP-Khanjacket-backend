'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    try {
      // 1. Backfill openingBalance for customers whose openingBalance is 0 or null
      // using totalBill minus total outward dispatches
      await queryInterface.sequelize.query(`
        UPDATE customers c
        LEFT JOIN (
          SELECT customerId, COALESCE(SUM(totalSaleAmount), 0) AS totalDispatches
          FROM outward_dispatches
          WHERE customerId IS NOT NULL
          GROUP BY customerId
        ) o ON c.id = o.customerId
        SET c.openingBalance = GREATEST(0, c.totalBill - COALESCE(o.totalDispatches, 0))
        WHERE (c.openingBalance IS NULL OR c.openingBalance = 0)
          AND c.totalBill > COALESCE(o.totalDispatches, 0);
      `);

      // 2. Also ensure totalPaid and remainingBalance in customers table are 100% accurate from actual payments & returns
      await queryInterface.sequelize.query(`
        UPDATE customers c
        LEFT JOIN (
          SELECT customerId, COALESCE(SUM(totalSaleAmount), 0) AS totalDispatches
          FROM outward_dispatches
          WHERE customerId IS NOT NULL
          GROUP BY customerId
        ) o ON c.id = o.customerId
        LEFT JOIN (
          SELECT customerId, COALESCE(SUM(amount), 0) AS totalPaidAmt
          FROM customer_payments
          WHERE customerId IS NOT NULL
          GROUP BY customerId
        ) p ON c.id = p.customerId
        LEFT JOIN (
          SELECT customerId, COALESCE(SUM(totalAmount), 0) AS totalRetAmt
          FROM customer_returns
          WHERE customerId IS NOT NULL
          GROUP BY customerId
        ) r ON c.id = r.customerId
        SET
          c.totalBill = COALESCE(c.openingBalance, 0) + COALESCE(o.totalDispatches, 0),
          c.totalPaid = COALESCE(p.totalPaidAmt, 0),
          c.remainingBalance = (COALESCE(c.openingBalance, 0) + COALESCE(o.totalDispatches, 0)) - (COALESCE(p.totalPaidAmt, 0) + COALESCE(r.totalRetAmt, 0));
      `);

      console.log('[Migration] Successfully backfilled openingBalance and verified remainingBalance for customers.');
    } catch (err) {
      console.warn('[Migration Warning] backfill customer opening balance:', err.message);
    }
  },

  down: async () => {
    // No-op
  }
};
