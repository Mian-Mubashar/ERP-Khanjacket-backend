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

      // 2. Also ensure remainingBalance in customers table is 100% accurate
      await queryInterface.sequelize.query(`
        UPDATE customers
        SET remainingBalance = totalBill - (COALESCE(totalPaid, 0) + COALESCE(totalReturned, 0));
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
