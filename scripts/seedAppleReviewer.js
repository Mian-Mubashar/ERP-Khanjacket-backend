/**
 * Isolated Apple App Review Account & Demo Sandbox Seeder
 *
 * Usage:
 *   Seed / Reset demo reviewer + isolated dummy data:
 *     node scripts/seedAppleReviewer.js
 *
 *   Cleanup reviewer account + demo data after Apple approval:
 *     node scripts/seedAppleReviewer.js --cleanup
 *
 * Optional env overrides:
 *   APPLE_REVIEW_PASSWORD="YourStrongPassword!" node scripts/seedAppleReviewer.js
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const { sequelize, User, Role, Permission, RolePermission, DevicePushToken } = require('../src/models');
const { ROLES } = require('../src/constants/roles');
const { DEFAULT_ROLE_PERMISSIONS } = require('../src/constants/permissions');
const {
  APPLE_REVIEWER_EMAIL,
  DEMO_STORE_PATH,
  AppleReviewSandboxService
} = require('../src/services/appleReviewSandbox.service');

const REVIEWER_NAME = 'Apple App Review';
const DEFAULT_TEMP_PASSWORD = process.env.APPLE_REVIEW_PASSWORD || 'KhanJacket#Review2027!';

async function ensureLimitedStaffRole() {
  let staffRole = await Role.findOne({ where: { name: ROLES.STAFF } });
  if (!staffRole) {
    staffRole = await Role.create({
      name: ROLES.STAFF,
      description: 'Warehouse Manager (Create & read operations, restricted from destructive & admin settings)'
    });

    // Attach default Staff permissions if role was freshly created
    const permNames = DEFAULT_ROLE_PERMISSIONS[ROLES.STAFF] || [];
    for (const permName of permNames) {
      const [perm] = await Permission.findOrCreate({
        where: { name: permName },
        defaults: {
          name: permName,
          description: permName,
          category: permName.split(':')[0] || 'general'
        }
      });
      await RolePermission.findOrCreate({
        where: { roleId: staffRole.id, permissionId: perm.id },
        defaults: { roleId: staffRole.id, permissionId: perm.id }
      });
    }
  }
  return staffRole;
}

async function seedReviewer() {
  await sequelize.authenticate();

  const staffRole = await ensureLimitedStaffRole();

  let reviewer = await User.findOne({ where: { email: APPLE_REVIEWER_EMAIL } });
  if (reviewer) {
    reviewer.name = REVIEWER_NAME;
    reviewer.password = DEFAULT_TEMP_PASSWORD; // Re-hashed via User beforeUpdate hook
    reviewer.roleId = staffRole.id;
    reviewer.status = 'Active';
    await reviewer.save();
  } else {
    reviewer = await User.create({
      name: REVIEWER_NAME,
      email: APPLE_REVIEWER_EMAIL,
      password: DEFAULT_TEMP_PASSWORD, // Hashed via User beforeCreate hook
      roleId: staffRole.id,
      status: 'Active'
    });
  }

  const demoStore = AppleReviewSandboxService.resetDemoStore();

  console.log('\n============================================================');
  console.log(' Apple App Review Sandbox Seeded Successfully');
  console.log('============================================================');
  console.log(` Email       : ${APPLE_REVIEWER_EMAIL}`);
  console.log(` Password    : ${DEFAULT_TEMP_PASSWORD}`);
  console.log(` Role        : ${ROLES.STAFF} (Limited — No Admin / No Real Data)`);
  console.log(` Sandbox File: ${DEMO_STORE_PATH}`);
  console.log(' Demo Counts :');
  console.log(`   - Inventory Items (Jackets): ${demoStore.articles.length}`);
  console.log(`   - China Container Shipments: ${demoStore.purchases.length}`);
  console.log(`   - Delivery Challans        : ${demoStore.outward.length}`);
  console.log(`   - Customer Credit Ledgers  : ${demoStore.customerPayments.length} receipts (${demoStore.customers.length} customers)`);
  console.log('============================================================\n');
}

async function cleanupReviewer() {
  await sequelize.authenticate();

  const reviewer = await User.findOne({ where: { email: APPLE_REVIEWER_EMAIL } });
  let deletedUsers = 0;

  if (reviewer) {
    await sequelize.transaction(async (transaction) => {
      await DevicePushToken.destroy({
        where: { userId: String(reviewer.id) },
        transaction
      });
      await reviewer.destroy({ transaction });
    });
    deletedUsers = 1;
  }

  const removedDemoFile = AppleReviewSandboxService.removeDemoStore();

  console.log('\n============================================================');
  console.log(' Apple App Review Cleanup Completed');
  console.log('============================================================');
  console.log(` Reviewer account removed : ${deletedUsers ? 'Yes' : 'Not found'} (${APPLE_REVIEWER_EMAIL})`);
  console.log(` Demo sandbox file removed: ${removedDemoFile ? 'Yes' : 'Already clean'} (${DEMO_STORE_PATH})`);
  console.log(' Real production tables   : Untouched');
  console.log('============================================================\n');
}

(async () => {
  const isCleanup = process.argv.includes('--cleanup');
  try {
    if (isCleanup) {
      await cleanupReviewer();
    } else {
      await seedReviewer();
    }
    await sequelize.close();
    process.exit(0);
  } catch (error) {
    console.error('[seedAppleReviewer] Failed:', error.message);
    try {
      await sequelize.close();
    } catch (_) {}
    process.exit(1);
  }
})();
