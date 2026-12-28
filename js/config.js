/* ==========================================================================
   《像素小镇物语》全局配置
   所有模块共享的分辨率、色彩规范、字体、存储键与默认值
   ========================================================================== */

window.PTS = window.PTS || {};

/* 逻辑分辨率与地图格子（固定设计规格） */
PTS.GAME_WIDTH = 960;
PTS.GAME_HEIGHT = 640;
PTS.TILE_SIZE = 32;

/* 色彩规范：规范六色 + 同色系明暗辅助色（仅用于像素层次与阴影） */
PTS.COLORS = {
  /* 规范六色：在原有色系上提亮、降低厚重感，保留乡村像素的柔和对比 */
  grass: 0x97c789, /* 草木绿 */
  sprout: 0xd2e5b2, /* 嫩芽绿 */
  cream: 0xf6eed8, /* 奶油白 */
  wood: 0xbe9270, /* 木质棕 */
  sky: 0x92c5dc, /* 天空蓝 */
  sakura: 0xeeb1a9, /* 樱花粉 */

  /* 草木绿系明暗 */
  grassDark: 0x7faf73,
  grassDeep: 0x668f60,
  grassPale: 0xadd49e,

  /* 奶油白系明暗 */
  creamLight: 0xfffaf0,
  creamShade: 0xe8dcc2,

  /* 木质棕系明暗 */
  woodLight: 0xd8b48f,
  woodDark: 0x916c50,
  woodDeep: 0x765640,
  woodShadow: 0x574235,

  /* 天空蓝系明暗 */
  skyDark: 0x82b5cd,
  skyLight: 0xb9ddea,
  skyPale: 0xd8ecf3,

  /* 樱花粉系明暗 */
  sakuraDark: 0xdd968e,
  sakuraLight: 0xf9d8d1,

  /* 云朵阴影 */
  cloudShade: 0xdde9ec,
  cloudDeep: 0xc5dde5
};

/* 字体：中文使用系统黑体，英文/数字使用本地像素字体 Press Start 2P */
PTS.FONT_CN = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Source Han Sans SC", "Heiti SC", sans-serif';
PTS.FONT_PIXEL = '"Press Start 2P", "Courier New", monospace';

/* LocalStorage 存储键（统一版本后缀，方便后续升级数据结构） */
PTS.STORAGE = {
  save: 'pixelTownStories.save.v1',
  settings: 'pixelTownStories.settings.v1'
};

/* 默认音量（0 ~ 1） */
PTS.DEFAULT_SETTINGS = {
  bgmVolume: 0.6,
  sfxVolume: 0.8
};

/* 初始金币与背包容量（经济 / 背包系统统一读取） */
PTS.STARTING_GOLD = 500;
PTS.INVENTORY_CAPACITY = 20;

/* 存档结构版本（由 SaveSystem.js 统一规范化与迁移旧版本） */
PTS.SAVE_VERSION = 3;

/* 新游戏存档默认结构（version 3）：春季第 1 天 + 500G + 20 格背包（锄头、水壶、萝卜种子×5） */
PTS.createDefaultSave = function () {
  const slots = new Array(PTS.INVENTORY_CAPACITY).fill(null);
  slots[0] = { itemId: 'hoe', count: 1 };
  slots[1] = { itemId: 'watering_can', count: 1 };
  slots[2] = { itemId: 'radish_seed', count: 5 };
  return {
    version: PTS.SAVE_VERSION,
    createdAt: null,
    updatedAt: null,
    savedAt: null,
    /* 日期 / 季节 / 星期 / 天气（TimeSystem.js 维护） */
    time: {
      season: 'spring',
      year: 1,
      day: 1,
      weekday: 0,
      weather: 'sunny',
      totalDays: 0
    },
    day: 1,
    gold: PTS.STARTING_GOLD,
    selectedCharacter: null,
    /* 玩家位置与朝向（由 FarmScene 在存档时写入） */
    player: { x: null, y: null, facing: 'down' },
    inventory: { capacity: PTS.INVENTORY_CAPACITY, slots: slots },
    farm: { plots: {} },
    /* 猫咪状态（小猫「小橘」） */
    cat: {
      name: '小橘',
      state: 'following',
      mood: 'peaceful',
      restDays: 0,
      lastAdvancedDay: 1,
      petCount: 0,
      /* 世界坐标 / 朝向 / 是否跟随（由 FarmScene 与 Cat.js 同步） */
      x: null,
      y: null,
      facing: 'down',
      following: true,
      flags: {}
    },
    decorations: { placed: [] },
    /* NPC 交谈次数（模块 6 旧版顶级字段 npcTalkCounts 会自动迁移到此） */
    npcs: { talkCounts: {} },
    /* 收购订单状态（QuestSystem 初始化时会补齐进行中的订单） */
    quests: { active: [], nextIndex: 0, completed: 0 },
    /* 预留扩展分区：后续小镇 / 世界地图 / 剧情开关 */
    world: {
      unlockedRegions: ['farmland', 'central-meadow'],
      town: {},
      flags: {}
    },
    flags: {}
  };
};
