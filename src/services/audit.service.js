const { Op } = require('sequelize');
const { AuditLog } = require('../models');
const logger = require('../utils/logger');

class AuditService {
  /**
   * Log an event into the system audit trail
   */
  static async log({ action, category, details, impact = null, user = null, transaction = null }) {
    try {
      const now = new Date();
      const datePart = now.toISOString().split('T')[0];
      const timePart = now.toTimeString().split(' ')[0].substring(0, 5);
      const timestamp = `${datePart} ${timePart}`;

      const userRole = (user && user.role) ? user.role : 'Admin';
      const userName = user ? `${userRole} (${user.name || 'User'})` : 'System';

      const id = `AUD-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 90 + 10)}`;

      return await AuditLog.create({
        id,
        timestamp,
        userName,
        userRole,
        action,
        category,
        details,
        impact
      }, { transaction });
    } catch (error) {
      console.error('[AuditService] Failed to record audit log:', error.message);
      // Non-blocking: fail quietly if outside transaction
      return null;
    }
  }

  /**
   * Retrieve paginated audit logs with combined category & search filtering
   */
  static async getLogs({ page = 1, limit = 10, category, search } = {}) {
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(Math.max(1, parseInt(limit, 10) || 10), 100);
    const conditions = [];

    if (category && category !== 'ALL') {
      conditions.push({
        [Op.or]: [
          { category: { [Op.like]: `%${category}%` } },
          { action: { [Op.like]: `%${category}%` } }
        ]
      });
    }

    if (search && String(search).trim()) {
      const term = String(search).trim();
      conditions.push({
        [Op.or]: [
          { action: { [Op.like]: `%${term}%` } },
          { details: { [Op.like]: `%${term}%` } },
          { userName: { [Op.like]: `%${term}%` } },
          { category: { [Op.like]: `%${term}%` } }
        ]
      });
    }

    const where = conditions.length > 0 ? { [Op.and]: conditions } : {};
    const offset = (safePage - 1) * safeLimit;
    const { count, rows } = await AuditLog.findAndCountAll({
      where,
      order: [['createdAt', 'DESC']],
      limit: safeLimit,
      offset
    });

    return { total: count, logs: rows, page: safePage, limit: safeLimit };
  }

  /**
   * Purge expired audit logs (older than retentionDays) and cap table growth
   * at maxRetainRows so MySQL stays fast and lightweight.
   */
  static async cleanupOldLogs(retentionDays = 15, maxRetainRows = 200) {
    try {
      const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
      let deletedByAge = await AuditLog.destroy({
        where: {
          createdAt: { [Op.lt]: cutoffDate }
        }
      });

      let deletedByCap = 0;
      const thresholdRow = await AuditLog.findOne({
        offset: maxRetainRows - 1,
        order: [['createdAt', 'DESC']],
        attributes: ['createdAt'],
        raw: true
      });

      if (thresholdRow && thresholdRow.createdAt) {
        deletedByCap = await AuditLog.destroy({
          where: {
            createdAt: { [Op.lt]: thresholdRow.createdAt }
          }
        });
      }

      const totalDeleted = deletedByAge + deletedByCap;
      if (totalDeleted > 0) {
        logger.info(`[Audit Auto Cleanup] Purged ${totalDeleted} old audit log(s) (Retention: ${retentionDays}d, Cap: ${maxRetainRows}).`);
      }

      return { success: true, deletedCount: totalDeleted };
    } catch (error) {
      logger.error(`[Audit Cleanup Error]: ${error.message}`);
      return { success: false, deletedCount: 0, error: error.message };
    }
  }
}

module.exports = AuditService;
