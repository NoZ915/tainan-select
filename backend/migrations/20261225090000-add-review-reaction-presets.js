'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const now = new Date();
    await queryInterface.bulkInsert('ReactionPresets', [
      { key: 'wow', label: '哇', type: 'unicode', unicode: '\u{1F62E}', image_path: null, sort_order: 35, is_active: true, created_at: now, updated_at: now },
      { key: 'hundred', label: '一百分', type: 'unicode', unicode: '\u{1F4AF}', image_path: null, sort_order: 90, is_active: true, created_at: now, updated_at: now },
      { key: 'clap', label: '鼓掌', type: 'unicode', unicode: '\u{1F44F}', image_path: null, sort_order: 100, is_active: true, created_at: now, updated_at: now },
      { key: 'idea', label: '有啟發', type: 'unicode', unicode: '\u{1F4A1}', image_path: null, sort_order: 110, is_active: true, created_at: now, updated_at: now },
      { key: 'tada', label: '太棒了', type: 'unicode', unicode: '\u{1F389}', image_path: null, sort_order: 120, is_active: true, created_at: now, updated_at: now },
    ], { updateOnDuplicate: ['is_active', 'updated_at'] });
  },

  async down(queryInterface, Sequelize) {
    // 保留已送出的反應，避免外鍵限制阻擋回滾。
    await queryInterface.bulkUpdate('ReactionPresets', {
      is_active: false,
      updated_at: new Date(),
    }, { key: { [Sequelize.Op.in]: ['wow', 'hundred', 'clap', 'idea', 'tada'] } });
  },
};
