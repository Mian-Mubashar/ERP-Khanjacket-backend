'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tablesRaw = await queryInterface.showAllTables();
    const tables = tablesRaw.map(t => (typeof t === 'string' ? t : t.tableName).toLowerCase());

    if (tables.includes('container_clearances')) {
      const cols = await queryInterface.describeTable('container_clearances');
      if (!cols.billType) {
        await queryInterface.addColumn('container_clearances', 'billType', {
          type: Sequelize.STRING(20),
          allowNull: false,
          defaultValue: 'PAYABLE'
        });
      }
    }
  },

  down: async (queryInterface) => {
    const tablesRaw = await queryInterface.showAllTables();
    const tables = tablesRaw.map(t => (typeof t === 'string' ? t : t.tableName).toLowerCase());

    if (tables.includes('container_clearances')) {
      const cols = await queryInterface.describeTable('container_clearances');
      if (cols.billType) {
        await queryInterface.removeColumn('container_clearances', 'billType');
      }
    }
  }
};
