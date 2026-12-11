'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tablesRaw = await queryInterface.showAllTables();
    const tables = tablesRaw.map(t => (typeof t === 'string' ? t : t.tableName).toLowerCase());
    if (!tables.includes('container_clearances')) return;

    const cols = await queryInterface.describeTable('container_clearances');
    const decimalSpec = {
      type: Sequelize.DECIMAL(14, 2),
      allowNull: false,
      defaultValue: 0
    };

    if (!cols.shippingLineCharges) {
      await queryInterface.addColumn('container_clearances', 'shippingLineCharges', decimalSpec);
    }
    if (!cols.portPayment) {
      await queryInterface.addColumn('container_clearances', 'portPayment', decimalSpec);
    }
    if (!cols.clearanceCharges) {
      await queryInterface.addColumn('container_clearances', 'clearanceCharges', decimalSpec);
    }
  },

  down: async (queryInterface) => {
    const tablesRaw = await queryInterface.showAllTables();
    const tables = tablesRaw.map(t => (typeof t === 'string' ? t : t.tableName).toLowerCase());
    if (!tables.includes('container_clearances')) return;

    const cols = await queryInterface.describeTable('container_clearances');
    if (cols.shippingLineCharges) await queryInterface.removeColumn('container_clearances', 'shippingLineCharges');
    if (cols.portPayment) await queryInterface.removeColumn('container_clearances', 'portPayment');
    if (cols.clearanceCharges) await queryInterface.removeColumn('container_clearances', 'clearanceCharges');
  }
};
