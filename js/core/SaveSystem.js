/* ==========================================================================
   SaveSystem.js —— 统一存档结构与旧版本兼容层
   基于 SaveManager（LocalStorage 原始读写）提供：
   - 统一、可扩展的存档结构（各系统按顶级分区存数据，保留未知字段以兼容后续模块）
   - 旧版本存档迁移（v1 / v2 → v3：日期时间、玩家位置、猫咪状态、对话次数等）
   - 手动保存 / 自动保存 / 读取 / 删除 / 新建游戏 / 存档摘要
   --------------------------------------------------------------------------
   存档结构（version 3）：
   {
     version: 3,
     createdAt, updatedAt, savedAt,
     time: { season, year, day, weekday, weather, totalDays },  // TimeSystem
     day: 1,                                                   // 绝对天数（与 time.totalDays 同步）
     gold: 500,                                                // 金币
     selectedCharacter: 'female' | 'male' | null,              // 玩家角色
     player: { x, y, facing },                                 // 玩家位置与朝向
     inventory: { capacity, slots },                           // 背包
     farm: { plots },                                          // 农田与作物
     cat: { name, state, mood, restDays, lastAdvancedDay, petCount, flags }, // 猫咪状态
     decorations: { placed },                                  // 已摆放装饰
     npcs: { talkCounts },                                     // NPC 交谈次数
     quests: { active, nextIndex, completed },                 // 收购订单
     world: { unlockedRegions, town, flags },                  // 预留：后续小镇 / 世界扩展
     flags: {}                                                 // 预留：通用剧情 / 玩法开关
   }
   ========================================================================== */

(function () {
  const VERSION = 3;
  const FACINGS = ['down', 'left', 'right', 'up'];

  function nowIso() {
    return new Date().toISOString();
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function ensurePlayer(save) {
    const raw = save.player && typeof save.player === 'object' ? save.player : {};
    const x = isFiniteNumber(raw.x) ? raw.x : null;
    const y = isFiniteNumber(raw.y) ? raw.y : null;
    const facing = FACINGS.indexOf(raw.facing) !== -1 ? raw.facing : 'down';
    save.player = { x: x, y: y, facing: facing };
    return save.player;
  }

  function ensureCat(save) {
    const raw = save.cat && typeof save.cat === 'object' ? save.cat : {};
    const restDays = isFiniteNumber(raw.restDays) && raw.restDays >= 0 ? Math.floor(raw.restDays) : 0;
    const petCount = isFiniteNumber(raw.petCount) && raw.petCount >= 0 ? Math.floor(raw.petCount) : 0;
    const currentDay = isFiniteNumber(save.day) && save.day >= 1 ? Math.floor(save.day) : 1;
    const lastAdvancedDay = isFiniteNumber(raw.lastAdvancedDay) && raw.lastAdvancedDay >= 1
      ? Math.floor(raw.lastAdvancedDay)
      : 1;
    const validMoods = ['peaceful', 'happy', 'sleepy'];
    const mood = validMoods.indexOf(raw.mood) !== -1 ? raw.mood : 'peaceful';
    const x = isFiniteNumber(raw.x) ? raw.x : null;
    const y = isFiniteNumber(raw.y) ? raw.y : null;
    const facing = FACINGS.indexOf(raw.facing) !== -1 ? raw.facing : 'down';
    const following = typeof raw.following === 'boolean' ? raw.following : (x !== null && y !== null);

    save.cat = {
      name: typeof raw.name === 'string' && raw.name ? raw.name : '小橘',
      state: typeof raw.state === 'string' && raw.state ? raw.state : (following ? 'following' : 'sleeping'),
      mood: mood,
      restDays: restDays,
      lastAdvancedDay: Math.min(lastAdvancedDay, currentDay),
      petCount: petCount,
      x: x,
      y: y,
      facing: facing,
      following: following,
      flags: raw.flags && typeof raw.flags === 'object' ? raw.flags : {}
    };
    return save.cat;
  }

  function ensureNpcs(save) {
    const raw = save.npcs && typeof save.npcs === 'object' ? save.npcs : {};
    let counts = raw.talkCounts && typeof raw.talkCounts === 'object' ? raw.talkCounts : null;

    /* 旧版本（模块 6）把交谈次数存在顶级 save.npcTalkCounts，迁移到 save.npcs.talkCounts */
    if (!counts) counts = {};
    if (save.npcTalkCounts && typeof save.npcTalkCounts === 'object') {
      Object.keys(save.npcTalkCounts).forEach(function (id) {
        if (typeof counts[id] !== 'number') {
          const n = Number(save.npcTalkCounts[id]);
          if (isFinite(n) && n >= 0) counts[id] = Math.floor(n);
        }
      });
    }
    delete save.npcTalkCounts;

    Object.keys(counts).forEach(function (id) {
      const n = Number(counts[id]);
      counts[id] = isFinite(n) && n >= 0 ? Math.floor(n) : 0;
    });

    save.npcs = Object.assign({}, raw, { talkCounts: counts });
    return save.npcs;
  }

  function ensureQuests(save) {
    const raw = save.quests && typeof save.quests === 'object' ? save.quests : {};
    save.quests = Object.assign({}, raw, {
      active: Array.isArray(raw.active) ? raw.active.slice() : [],
      nextIndex: isFiniteNumber(raw.nextIndex) && raw.nextIndex >= 0 ? Math.floor(raw.nextIndex) : 0,
      completed: isFiniteNumber(raw.completed) && raw.completed >= 0 ? Math.floor(raw.completed) : 0
    });
    return save.quests;
  }

  function ensureWorld(save) {
    const raw = save.world && typeof save.world === 'object' ? save.world : {};
    save.world = Object.assign({}, raw, {
      unlockedRegions: Array.isArray(raw.unlockedRegions) && raw.unlockedRegions.length
        ? raw.unlockedRegions.slice()
        : ['farmland', 'central-meadow'],
      town: raw.town && typeof raw.town === 'object' ? raw.town : {},
      flags: raw.flags && typeof raw.flags === 'object' ? raw.flags : {}
    });
    if (!save.flags || typeof save.flags !== 'object') save.flags = {};
    return save.world;
  }

  const SaveSystem = {
    VERSION: VERSION,

    /* 全新游戏存档（默认 500G + 20 格背包 + 春季第 1 天 周一 晴） */
    createNewGame: function () {
      const save = PTS.createDefaultSave();
      const iso = nowIso();
      if (!save.createdAt) save.createdAt = iso;
      if (!save.updatedAt) save.updatedAt = iso;
      return SaveSystem.normalize(save);
    },

    /*
     * 规范化 / 迁移存档（原地修正并返回同一对象）：
     * - 新字段缺失时补默认值
     * - 旧版本字段（bag / npcTalkCounts / decorations.owned）迁移到新结构
     * - 保留未知的扩展字段，供后续系统按分区追加
     */
    normalize: function (save) {
      if (!save || typeof save !== 'object') return SaveSystem.createNewGame();

      /* 基础字段 */
      if (!isFiniteNumber(save.day) || save.day < 1) save.day = 1;
      else save.day = Math.floor(save.day);
      if (!isFiniteNumber(save.gold) || save.gold < 0) {
        save.gold = typeof PTS.STARTING_GOLD === 'number' ? PTS.STARTING_GOLD : 500;
      }
      if (save.selectedCharacter !== 'female' && save.selectedCharacter !== 'male') {
        save.selectedCharacter = save.selectedCharacter || null;
      }
      if (!save.farm || typeof save.farm !== 'object') save.farm = { plots: {} };
      if (!save.farm.plots || typeof save.farm.plots !== 'object') save.farm.plots = {};

      /* 背包：迁移旧 bag 或补齐 20 格（必须在清理旧 bag 之前） */
      if (PTS.InventorySystem && typeof PTS.InventorySystem.ensureInventory === 'function') {
        PTS.InventorySystem.ensureInventory(save);
      }
      if (save.bag !== undefined) delete save.bag;

      /* 装饰：清理已摆放记录，并把旧版 owned 购买记录迁移进背包 */
      if (PTS.DecorationSystem && typeof PTS.DecorationSystem.ensureSaveData === 'function') {
        const d = save.decorations;
        const needMigrate = !!(d && d.owned && typeof d.owned === 'object' && Object.keys(d.owned).length);
        let inv = null;
        if (needMigrate && PTS.InventorySystem) inv = new PTS.InventorySystem(save);
        PTS.DecorationSystem.ensureSaveData(save, inv);
      } else if (!save.decorations || typeof save.decorations !== 'object') {
        save.decorations = { placed: [] };
      }

      /* 日期 / 季节 / 星期 / 天气 */
      if (PTS.TimeSystem && typeof PTS.TimeSystem.ensureSave === 'function') {
        PTS.TimeSystem.ensureSave(save);
      }

      /* 玩家位置与朝向、猫咪状态、NPC、订单、预留世界分区 */
      ensurePlayer(save);
      ensureCat(save);
      ensureNpcs(save);
      ensureQuests(save);
      ensureWorld(save);

      /* 兼容旧版本号与时间戳 */
      save.version = VERSION;
      const iso = nowIso();
      if (!save.createdAt) save.createdAt = save.savedAt || iso;
      if (!save.updatedAt) save.updatedAt = save.savedAt || iso;
      return save;
    },

    /* 读取并规范化存档；不存在或损坏时返回 null */
    load: function () {
      const raw = PTS.SaveManager.load();
      if (!raw) return null;
      return SaveSystem.normalize(raw);
    },

    hasSave: function () {
      return !!SaveSystem.load();
    },

    /* 保存（手动保存 / 自动保存共用），失败返回 false */
    saveGame: function (save) {
      if (!save || typeof save !== 'object') return false;
      SaveSystem.normalize(save);
      const iso = nowIso();
      save.updatedAt = iso;
      const ok = PTS.SaveManager.save(save);
      if (ok) {
        save.savedAt = iso;
        PTS.loadedSave = save;
      }
      return ok;
    },

    deleteSave: function () {
      const ok = PTS.SaveManager.clear();
      PTS.loadedSave = null;
      return ok;
    },

    ensurePlayer: ensurePlayer,
    ensureCat: ensureCat,

    /* 存档摘要（主菜单继续 / 删除确认、手动保存提示等） */
    getSummary: function (save) {
      if (!save || typeof save !== 'object') return null;
      SaveSystem.normalize(save);
      const info = PTS.TimeSystem ? new PTS.TimeSystem(save).getInfo() : null;
      const characterName = save.selectedCharacter === 'female'
        ? '女角色'
        : (save.selectedCharacter === 'male' ? '男角色' : '未选择');
      return {
        version: save.version,
        day: save.day,
        gold: save.gold,
        character: save.selectedCharacter,
        characterName: characterName,
        dateLabel: info ? info.dateLabel : '第1年 春季 第1天',
        shortLabel: info ? info.shortLabel : '春季 第1天 · 周一 · 晴',
        fullLabel: info ? info.fullLabel : '第1年 春季 第1天 · 周一 · 晴',
        weatherName: info ? info.weatherName : '晴',
        restDays: save.cat ? save.cat.restDays : 0,
        savedAt: save.savedAt || null,
        savedAtText: SaveSystem.formatSavedAt(save.savedAt)
      };
    },

    formatSavedAt: function (iso) {
      if (!iso) return '';
      const date = new Date(iso);
      if (isNaN(date.getTime())) return '';
      const pad = function (n) { return n < 10 ? '0' + n : '' + n; };
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
        ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
    }
  };

  PTS.SaveSystem = SaveSystem;
})();
