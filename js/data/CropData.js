/* ==========================================================================
   CropData.js —— 作物数据独立管理
   所有生长周期、名称、配色、价格均在此维护；CropSystem / FarmPlot 只读取数据计算状态，
   生长阶段由「growthDays / growDays」数据推导，而不是切换图片模拟。
   ========================================================================== */

(function () {
  PTS.CROP_DATA = {
    radish: {
      id: 'radish',
      name: '萝卜',
      seedName: '萝卜种子',
      growDays: 3,
      sellPrice: 30,
      seedPrice: 10,
      colors: { leaf: '#8FBF78', leafDark: '#5E8F52', produce: '#FBF4E4', accent: '#E9A9A1' }
    },
    strawberry: {
      id: 'strawberry',
      name: '草莓',
      seedName: '草莓种子',
      growDays: 4,
      sellPrice: 55,
      seedPrice: 20,
      colors: { leaf: '#8FBF78', leafDark: '#5E8F52', produce: '#E05C5C', accent: '#F7CCC5' }
    },
    corn: {
      id: 'corn',
      name: '玉米',
      seedName: '玉米种子',
      growDays: 5,
      sellPrice: 40,
      seedPrice: 15,
      colors: { leaf: '#9CCB84', leafDark: '#5E8F52', produce: '#F2C94C', accent: '#E8A23C' }
    },
    flower: {
      id: 'flower',
      name: '鲜花',
      seedName: '鲜花种子',
      growDays: 3,
      sellPrice: 25,
      seedPrice: 12,
      colors: { leaf: '#8FBF78', leafDark: '#5E8F52', produce: '#E9A9A1', accent: '#FFF3C4' }
    }
  };

  /* 背包种子栏与作物图的展示顺序 */
  PTS.CROP_ORDER = ['radish', 'strawberry', 'corn', 'flower'];

  /* 生长阶段名称（由数据推导的 4 个阶段：0 播种 / 1 幼苗 / 2 成长 / 3 成熟） */
  PTS.STAGE_NAMES = ['播种', '幼苗', '成长', '成熟'];

  /* 新游戏默认背包（后续背包 / 商店模块可在此基础上扩展） */
  PTS.createDefaultBag = function () {
    const seeds = {};
    const crops = {};
    PTS.CROP_ORDER.forEach(function (id) {
      seeds[id] = 5;
      crops[id] = 0;
    });
    return { seeds: seeds, crops: crops };
  };

  /* 兼容旧存档：统一交给 SaveSystem 规范化（时间 / 玩家 / 猫咪 / 背包 / 农田 / 装饰 / 旧版字段迁移） */
  PTS.ensureSaveData = function (save) {
    if (PTS.SaveSystem && typeof PTS.SaveSystem.normalize === 'function') {
      return PTS.SaveSystem.normalize(save);
    }
    const target = save && typeof save === 'object' ? save : PTS.createDefaultSave();
    if (typeof target.day !== 'number' || target.day < 1) target.day = 1;
    if (typeof target.gold !== 'number' || isNaN(target.gold) || target.gold < 0) {
      target.gold = typeof PTS.STARTING_GOLD === 'number' ? PTS.STARTING_GOLD : 500;
    }
    if (!target.farm || typeof target.farm !== 'object') target.farm = { plots: {} };
    if (!target.farm.plots || typeof target.farm.plots !== 'object') target.farm.plots = {};

    /* 背包系统可用时统一迁移 / 初始化 20 格背包（旧 bag 字段迁移后不再作为主存储） */
    if (typeof PTS.InventorySystem !== 'undefined' && PTS.InventorySystem.ensureInventory) {
      PTS.InventorySystem.ensureInventory(target);
    }
    return target;
  };
})();
