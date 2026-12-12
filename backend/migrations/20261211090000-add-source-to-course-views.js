'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const columns = {
      source_category: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'unknown' },
      source_crawler: { type: Sequelize.STRING(32), allowNull: true },
      source_reason: { type: Sequelize.STRING(40), allowNull: false, defaultValue: 'no_evidence' },
      source_version: { type: Sequelize.STRING(32), allowNull: true },
      source_checked_at: { type: Sequelize.DATE, allowNull: true },
    };
    // MySQL DDL 不會隨 transaction rollback；失敗後可重跑剩餘欄位。
    const existing = await queryInterface.describeTable('CourseViews');
    for (const [name, definition] of Object.entries(columns)) {
      if (!existing[name]) await queryInterface.addColumn('CourseViews', name, definition);
    }
  },

  async down(queryInterface) {
    const existing = await queryInterface.describeTable('CourseViews');
    for (const name of ['source_checked_at', 'source_version', 'source_reason', 'source_crawler', 'source_category']) {
      if (existing[name]) await queryInterface.removeColumn('CourseViews', name);
    }
  },
};
