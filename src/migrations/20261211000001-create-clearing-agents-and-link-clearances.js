'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tablesRaw = await queryInterface.showAllTables();
    const tables = tablesRaw.map(t => (typeof t === 'string' ? t : t.tableName).toLowerCase());

    if (!tables.includes('clearing_agents')) {
      await queryInterface.createTable('clearing_agents', {
        id: {
          type: Sequelize.STRING(50),
          primaryKey: true,
          allowNull: false
        },
        name: {
          type: Sequelize.STRING(150),
          allowNull: false
        },
        party: {
          type: Sequelize.STRING(150),
          allowNull: true
        },
        consignee: {
          type: Sequelize.STRING(150),
          allowNull: true
        },
        agency: {
          type: Sequelize.STRING(150),
          allowNull: true
        },
        port: {
          type: Sequelize.STRING(100),
          allowNull: true,
          defaultValue: 'AKDP'
        },
        phone: {
          type: Sequelize.STRING(50),
          allowNull: true
        },
        openingBalance: {
          type: Sequelize.DECIMAL(14, 2),
          allowNull: false,
          defaultValue: 0
        },
        notes: {
          type: Sequelize.TEXT,
          allowNull: true
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
        }
      });
    }

    // Add agentId to container_clearances
    if (tables.includes('container_clearances')) {
      const clrCols = await queryInterface.describeTable('container_clearances');
      if (!clrCols.agentId) {
        await queryInterface.addColumn('container_clearances', 'agentId', {
          type: Sequelize.STRING(50),
          allowNull: true,
          references: {
            model: 'clearing_agents',
            key: 'id'
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL'
        });
      }
    }

    // Add agentId & allow nullable clearanceId on clearance_payments
    if (tables.includes('clearance_payments')) {
      const payCols = await queryInterface.describeTable('clearance_payments');
      if (!payCols.agentId) {
        await queryInterface.addColumn('clearance_payments', 'agentId', {
          type: Sequelize.STRING(50),
          allowNull: true,
          references: {
            model: 'clearing_agents',
            key: 'id'
          },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL'
        });
      }
      if (payCols.clearanceId && payCols.clearanceId.allowNull === false) {
        await queryInterface.changeColumn('clearance_payments', 'clearanceId', {
          type: Sequelize.STRING(50),
          allowNull: true
        });
      }
    }

    // Backfill existing container_clearances into clearing_agents
    if (tables.includes('container_clearances')) {
      const [existingClearances] = await queryInterface.sequelize.query(
        'SELECT id, clearingAgent, party, consignee, agency, port, contactPhone FROM container_clearances'
      );
      const agentMap = new Map();
      let seq = 1;

      for (const row of existingClearances) {
        const rawName = String(row.clearingAgent || 'BARCA TRADERS').trim();
        const key = rawName.toLowerCase();
        let agentId = agentMap.get(key);
        if (!agentId) {
          agentId = `CAG-${seq++}`;
          agentMap.set(key, agentId);
          await queryInterface.sequelize.query(
            `INSERT INTO clearing_agents (id, name, party, consignee, agency, port, phone, openingBalance, createdAt, updatedAt)
             VALUES (:id, :name, :party, :consignee, :agency, :port, :phone, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
            {
              replacements: {
                id: agentId,
                name: rawName,
                party: row.party || null,
                consignee: row.consignee || null,
                agency: row.agency || null,
                port: row.port || 'AKDP',
                phone: row.contactPhone || null
              }
            }
          );
        }
        await queryInterface.sequelize.query(
          'UPDATE container_clearances SET agentId = :agentId WHERE id = :id AND agentId IS NULL',
          { replacements: { agentId, id: row.id } }
        );
        if (tables.includes('clearance_payments')) {
          await queryInterface.sequelize.query(
            'UPDATE clearance_payments SET agentId = :agentId WHERE clearanceId = :id AND agentId IS NULL',
            { replacements: { agentId, id: row.id } }
          );
        }
      }
    }
  },

  down: async (queryInterface, Sequelize) => {
    const tablesRaw = await queryInterface.showAllTables();
    const tables = tablesRaw.map(t => (typeof t === 'string' ? t : t.tableName).toLowerCase());

    if (tables.includes('clearance_payments')) {
      const payCols = await queryInterface.describeTable('clearance_payments');
      if (payCols.agentId) {
        await queryInterface.removeColumn('clearance_payments', 'agentId');
      }
    }
    if (tables.includes('container_clearances')) {
      const clrCols = await queryInterface.describeTable('container_clearances');
      if (clrCols.agentId) {
        await queryInterface.removeColumn('container_clearances', 'agentId');
      }
    }
    if (tables.includes('clearing_agents')) {
      await queryInterface.dropTable('clearing_agents');
    }
  }
};
