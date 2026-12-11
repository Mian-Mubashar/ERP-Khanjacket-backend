const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const ClearingAgent = sequelize.define('ClearingAgent', {
  id: {
    type: DataTypes.STRING(50),
    primaryKey: true,
    allowNull: false
  },
  name: {
    type: DataTypes.STRING(150),
    allowNull: false
  },
  party: {
    type: DataTypes.STRING(150),
    allowNull: true
  },
  consignee: {
    type: DataTypes.STRING(150),
    allowNull: true
  },
  agency: {
    type: DataTypes.STRING(150),
    allowNull: true
  },
  port: {
    type: DataTypes.STRING(100),
    allowNull: true,
    defaultValue: 'AKDP'
  },
  phone: {
    type: DataTypes.STRING(50),
    allowNull: true
  },
  openingBalance: {
    type: DataTypes.DECIMAL(14, 2),
    allowNull: false,
    defaultValue: 0
  },
  openingType: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'PAYABLE' // 'PAYABLE' (Dena Hai) | 'RECEIVABLE' (Lena Hai)
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'clearing_agents',
  timestamps: true
});

module.exports = ClearingAgent;
