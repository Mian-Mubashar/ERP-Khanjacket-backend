'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tablesRaw = await queryInterface.showAllTables();
    const tables = tablesRaw.map(t => (typeof t === 'string' ? t : t.tableName).toLowerCase());

    if (tables.includes('clearing_agents')) {
      const agCols = await queryInterface.describeTable('clearing_agents');
      if (!agCols.openingType) {
        await queryInterface.addColumn('clearing_agents', 'openingType', {
          type: Sequelize.STRING(20),
          allowNull: false,
          defaultValue: 'PAYABLE'
        });
      }
    }

    if (tables.includes('clearance_payments')) {
      const payCols = await queryInterface.describeTable('clearance_payments');
      if (!payCols.paymentType) {
        await queryInterface.addColumn('clearance_payments', 'paymentType', {
          type: Sequelize.STRING(20),
          allowNull: false,
          defaultValue: 'PAID'
        });
      }
    }
  },

  down: async (queryInterface) => {
    const tablesRaw = await queryInterface.showAllTables();
    const tables = tablesRaw.map(t => (typeof t === 'string' ? t : t.tableName).toLowerCase());

    if (tables.includes('clearance_payments')) {
      const payCols = await queryInterface.describeTable('clearance_payments');
      if (payCols.paymentType) {
        await queryInterface.removeColumn('clearance_payments', 'paymentType');
      }
    }
    if (tables.includes('clearing_agents')) {
      const agCols = await queryInterface.describeTable('clearing_agents');
      if (agCols.openingType) {
        await queryInterface.removeColumn('clearing_agents', 'openingType');
      }
    }
  }
};
