/* ==========================================================================
   InventorySystem.js —— 背包系统（20 格 · 物品分类 · 堆叠数量 · 图标绘制）
   物品 ID：
   - 工具：hoe（锄头）、watering_can（水壶）
   - 种子：radish_seed / strawberry_seed / corn_seed / flower_seed
   - 农作物：radish / strawberry / corn / flower
   存档结构：save.inventory = { capacity: 20, slots: [ {itemId,count} | null × 20 ] }
   ========================================================================== */

(function () {
  const CAPACITY = PTS.INVENTORY_CAPACITY || 20;

  /* 物品分类（背包 / 商店分类标签共用） */
  PTS.ITEM_CATEGORIES = {
    all: '全部',
    tool: '工具',
    seed: '种子',
    crop: '农作物',
    decor: '装饰'
  };

  /* 物品图鉴（种子与农作物的价格 / 名称来自 CropData.js，保持数据统一） */
  PTS.ITEM_CATALOG = {
    hoe: {
      id: 'hoe', name: '锄头', category: 'tool', usable: true, sellable: false, tool: 'hoe',
      description: '农具：开垦草地，变成可以播种的农地'
    },
    watering_can: {
      id: 'watering_can', name: '水壶', category: 'tool', usable: true, sellable: false, tool: 'water',
      description: '农具：给农地浇水，浇过水的作物夜晚才会生长'
    }
  };

  PTS.CROP_ORDER.forEach(function (cropId) {
    const crop = PTS.CROP_DATA[cropId];
    PTS.ITEM_CATALOG[cropId + '_seed'] = {
      id: cropId + '_seed', name: crop.seedName, category: 'seed', cropId: cropId,
      usable: true, sellable: false, price: crop.seedPrice,
      description: '种子：播种在已开垦的农地，' + crop.growDays + ' 天成熟'
    };
    PTS.ITEM_CATALOG[cropId] = {
      id: cropId, name: crop.name, category: 'crop', cropId: cropId,
      usable: false, sellable: true, price: crop.sellPrice,
      description: '农作物：可在商店出售，售价 ' + crop.sellPrice + 'G'
    };
  });

  /* 农场装饰（来自 DecorationSystem.js 的 PTS.DECOR_CATALOG）：购买后放入背包，可进入布置模式摆放 */
  if (PTS.DECOR_CATALOG) {
    PTS.DECOR_CATALOG.forEach(function (item) {
      PTS.ITEM_CATALOG[item.id] = {
        id: item.id, name: item.name, category: 'decor', decorId: item.id,
        usable: true, sellable: false, price: item.price,
        description: '装饰：' + item.desc + '。点击「布置」可摆放到农场空地'
      };
    });
  }

  PTS.seedItemId = function (cropId) {
    return cropId + '_seed';
  };

  PTS.itemDef = function (itemId) {
    return PTS.ITEM_CATALOG[itemId] || null;
  };

  PTS.itemName = function (itemId) {
    const def = PTS.ITEM_CATALOG[itemId];
    return def ? def.name : itemId;
  };

  class InventorySystem {
    constructor(save) {
      this.save = save || PTS.createDefaultSave();
      InventorySystem.ensureInventory(this.save);
      this.capacity = this.save.inventory.capacity || CAPACITY;
      this.slots = this.save.inventory.slots;
    }

    /* ---------------------------- 静态：背包初始化 / 兼容旧存档 ---------------------------- */

    static createEmptySlots() {
      return new Array(CAPACITY).fill(null);
    }

    static createInitialSlots() {
      const slots = InventorySystem.createEmptySlots();
      slots[0] = { itemId: 'hoe', count: 1 };
      slots[1] = { itemId: 'watering_can', count: 1 };
      slots[2] = { itemId: 'radish_seed', count: 5 };
      return slots;
    }

    static normalizeEntry(entry) {
      if (!entry || typeof entry !== 'object') return null;
      const def = PTS.ITEM_CATALOG[entry.itemId];
      if (!def) return null;
      const count = Math.floor(entry.count);
      if (!(count > 0)) return null;
      if (def.category === 'tool') return { itemId: entry.itemId, count: 1 };
      return { itemId: entry.itemId, count: count };
    }

    /* 生成或修复 save.inventory（旧存档从 save.bag 迁移物品，新存档保留默认初始物品） */
    static ensureInventory(save) {
      if (!save || typeof save !== 'object') return null;
      const inv = save.inventory;
      if (inv && Array.isArray(inv.slots)) {
        inv.capacity = CAPACITY;
        while (inv.slots.length < CAPACITY) inv.slots.push(null);
        if (inv.slots.length > CAPACITY) inv.slots.length = CAPACITY;
        for (let i = 0; i < CAPACITY; i++) {
          inv.slots[i] = InventorySystem.normalizeEntry(inv.slots[i]);
        }
        return inv;
      }

      /* 旧版本存档：无 inventory 时，从旧 bag 迁移，或给出初始物品 */
      const slots = InventorySystem.createEmptySlots();
      let idx = 0;
      const put = function (itemId, count) {
        if (idx >= CAPACITY || !PTS.ITEM_CATALOG[itemId] || !(count > 0)) return;
        slots[idx++] = { itemId: itemId, count: Math.floor(count) };
      };
      put('hoe', 1);
      put('watering_can', 1);

      const legacy = save.bag;
      const hasLegacy = !!(legacy && typeof legacy === 'object' &&
        ((legacy.seeds && Object.keys(legacy.seeds).length) || (legacy.crops && Object.keys(legacy.crops).length)));
      if (hasLegacy) {
        PTS.CROP_ORDER.forEach(function (cropId) {
          const n = legacy.seeds ? legacy.seeds[cropId] : 0;
          if (typeof n === 'number' && n > 0) put(cropId + '_seed', n);
        });
        PTS.CROP_ORDER.forEach(function (cropId) {
          const n = legacy.crops ? legacy.crops[cropId] : 0;
          if (typeof n === 'number' && n > 0) put(cropId, n);
        });
      } else {
        put('radish_seed', 5);
      }

      save.inventory = { capacity: CAPACITY, slots: slots };
      return save.inventory;
    }

    /* ---------------------------- 查询 ---------------------------- */

    getSlots() {
      return this.slots;
    }

    getUsedSlots() {
      let used = 0;
      for (let i = 0; i < this.slots.length; i++) {
        if (this.slots[i]) used++;
      }
      return used;
    }

    countOf(itemId) {
      let total = 0;
      for (let i = 0; i < this.slots.length; i++) {
        const s = this.slots[i];
        if (s && s.itemId === itemId) total += s.count;
      }
      return total;
    }

    getSeedCount(cropId) {
      return this.countOf(PTS.seedItemId(cropId));
    }

    getCropCount(cropId) {
      return this.countOf(cropId);
    }

    /* 按分类返回物品列表（按格子顺序） */
    getItems(category) {
      const list = [];
      for (let i = 0; i < this.slots.length; i++) {
        const s = this.slots[i];
        if (!s) continue;
        const def = PTS.ITEM_CATALOG[s.itemId];
        if (!def) continue;
        if (category && category !== 'all' && def.category !== category) continue;
        list.push({ slotIndex: i, itemId: s.itemId, count: s.count, def: def });
      }
      return list;
    }

    findSlotIndex(itemId) {
      for (let i = 0; i < this.slots.length; i++) {
        if (this.slots[i] && this.slots[i].itemId === itemId) return i;
      }
      return -1;
    }

    /* 是否还能放入 qty 个 itemId（工具不可重复持有；种子/农作物堆叠；无同类堆叠时需空格子） */
    canAdd(itemId, qty) {
      if (qty === undefined) qty = 1;
      const def = PTS.ITEM_CATALOG[itemId];
      if (!def || qty <= 0 || Math.floor(qty) !== qty) return false;
      const existing = this.findSlotIndex(itemId);
      if (def.category === 'tool') return existing === -1;
      if (existing !== -1) return true;
      for (let i = 0; i < this.slots.length; i++) {
        if (!this.slots[i]) return true;
      }
      return false;
    }

    /* ---------------------------- 增删 ---------------------------- */

    addItem(itemId, qty) {
      if (qty === undefined) qty = 1;
      const def = PTS.ITEM_CATALOG[itemId];
      if (!def) return { ok: false, reason: '未知物品' };
      if (!(qty > 0) || Math.floor(qty) !== qty) return { ok: false, reason: '数量无效' };
      const existing = this.findSlotIndex(itemId);
      if (def.category === 'tool') {
        if (existing !== -1) return { ok: false, reason: '已拥有该工具' };
        for (let i = 0; i < this.slots.length; i++) {
          if (!this.slots[i]) {
            this.slots[i] = { itemId: itemId, count: 1 };
            return { ok: true, slotIndex: i, count: 1 };
          }
        }
        return { ok: false, reason: '背包已满（' + this.capacity + ' 格）' };
      }
      if (existing !== -1) {
        this.slots[existing].count += qty;
        return { ok: true, slotIndex: existing, count: this.slots[existing].count };
      }
      for (let i = 0; i < this.slots.length; i++) {
        if (!this.slots[i]) {
          this.slots[i] = { itemId: itemId, count: qty };
          return { ok: true, slotIndex: i, count: qty };
        }
      }
      return { ok: false, reason: '背包已满（' + this.capacity + ' 格）' };
    }

    removeItem(itemId, qty) {
      if (qty === undefined) qty = 1;
      if (!(qty > 0) || Math.floor(qty) !== qty) return { ok: false, reason: '数量无效' };
      if (this.countOf(itemId) < qty) return { ok: false, reason: '数量不足' };
      let left = qty;
      for (let i = 0; i < this.slots.length && left > 0; i++) {
        const s = this.slots[i];
        if (!s || s.itemId !== itemId) continue;
        const take = Math.min(s.count, left);
        s.count -= take;
        left -= take;
        if (s.count <= 0) this.slots[i] = null;
      }
      return { ok: true, remaining: this.countOf(itemId) };
    }

    /* ---------------------------- 使用物品 ---------------------------- */

    /*
     * 使用背包物品：
     * - 数量为 0 一律禁止使用；
     * - 种子：装备为当前种子（count > 0 才可使用），返回 { ok, tool:'seed', cropId }；
     * - 工具：切换当前工具，返回 { ok, tool:'hoe'|'water' }；
     * - 农作物：不可直接使用，仅可出售。
     */
    useItem(itemId) {
      const def = PTS.ITEM_CATALOG[itemId];
      if (!def) return { ok: false, message: '未知道具' };
      const count = this.countOf(itemId);
      if (count <= 0) return { ok: false, message: '数量为0，无法使用' };
      if (def.category === 'tool') {
        return { ok: true, tool: def.tool, message: '已切换到' + def.name };
      }
      if (def.category === 'seed') {
        return { ok: true, tool: 'seed', cropId: def.cropId, message: '已选择' + def.name + '，点击农地播种' };
      }
      if (def.category === 'decor') {
        return { ok: true, tool: 'decor', decorId: def.decorId || def.id, message: '选择' + def.name + '，进入布置模式' };
      }
      return { ok: false, message: def.name + '不能直接使用，可在商店出售' };
    }

    /* 种植系统调用：校验数量并消耗 1 个种子；数量为 0 时禁止使用 */
    useSeed(cropId) {
      const crop = PTS.CROP_DATA[cropId];
      if (!crop) return { ok: false, message: '未知种子' };
      const seedItemId = PTS.seedItemId(cropId);
      if (this.countOf(seedItemId) <= 0) {
        return { ok: false, message: '背包里的' + crop.seedName + '数量为0，无法使用' };
      }
      const res = this.removeItem(seedItemId, 1);
      if (!res.ok) return { ok: false, message: '背包里的' + crop.seedName + '数量为0，无法使用' };
      return { ok: true, remaining: res.remaining };
    }

    /* ---------------------------- 物品像素图标（24×24 基准，scale 整数倍） ---------------------------- */

    static drawIcon(g, itemId, x, y, scale) {
      const s = scale || 1;
      const def = PTS.ITEM_CATALOG[itemId];
      if (!def) return;
      const r = function (px, py, pw, ph, color, alpha) {
        g.fillStyle(color, alpha === undefined ? 1 : alpha);
        g.fillRect(x + px * s, y + py * s, pw * s, ph * s);
      };
      const hex = function (str) {
        return parseInt(String(str).replace('#', ''), 16);
      };

      /* 装饰图标由 DecorationSystem 统一绘制（24×24 基准，同样支持 scale） */
      if (def.category === 'decor') {
        if (PTS.DecorationSystem) PTS.DecorationSystem.drawIcon(g, itemId, x, y, s);
        return;
      }

      if (itemId === 'hoe') {
        /* 木柄（斜向阶梯） */
        r(15, 3, 3, 4, 0xC99B72); r(13, 7, 3, 4, 0xC99B72); r(11, 11, 3, 5, 0xC99B72);
        r(10, 16, 3, 4, 0x8A5F42);
        r(17, 4, 1, 5, 0x8A5F42); r(15, 9, 1, 4, 0x8A5F42); r(13, 13, 1, 5, 0x8A5F42);
        /* 金属锄刃 */
        r(5, 3, 10, 3, 0x8A5F42);
        r(6, 4, 8, 2, 0xC9D3DA);
        r(4, 5, 8, 4, 0x8A5F42);
        r(5, 6, 6, 2, 0xB9C4CC);
        r(5, 6, 3, 1, 0xE8EEF2);
        return;
      }

      if (itemId === 'watering_can') {
        /* 提手 */
        r(16, 4, 2, 2, 0x4E7A8E); r(18, 6, 2, 5, 0x4E7A8E); r(19, 11, 2, 2, 0x4E7A8E);
        r(15, 12, 5, 2, 0x4E7A8E);
        /* 壶嘴 */
        r(5, 8, 3, 3, 0x83B9D2); r(3, 6, 2, 2, 0x4E7A8E); r(2, 4, 2, 2, 0xA8D4E4);
        /* 壶身 */
        r(6, 8, 12, 12, 0x4E7A8E);
        r(7, 9, 10, 10, 0x83B9D2);
        r(8, 10, 3, 6, 0xD9EEF6);
        r(12, 12, 4, 2, 0xA8D4E4);
        r(8, 17, 8, 1, 0x4E7A8E, 0.55);
        r(8, 7, 8, 1, 0x4E7A8E);
        return;
      }

      if (def.category === 'seed') {
        const crop = PTS.CROP_DATA[def.cropId];
        const produce = hex(crop.colors.produce);
        const accent = hex(crop.colors.accent);
        const leaf = hex(crop.colors.leaf);
        const leafDark = hex(crop.colors.leafDark);
        /* 种子包 */
        r(5, 4, 14, 17, 0x6E4B36);
        r(6, 5, 12, 15, 0xFFF7E2);
        r(6, 5, 12, 5, accent);
        /* 种子图案 */
        r(9, 11, 6, 7, produce);
        r(10, 10, 4, 1, produce);
        r(10, 18, 4, 1, produce);
        r(11, 12, 2, 3, 0x6E4B36, 0.35);
        /* 顶部嫩芽 */
        r(11, 1, 2, 3, leaf);
        r(9, 2, 2, 2, leaf);
        r(13, 2, 2, 2, leafDark);
        return;
      }

      if (def.category === 'crop') {
        const crop = PTS.CROP_DATA[def.cropId];
        const produce = hex(crop.colors.produce);
        const accent = hex(crop.colors.accent);
        const leaf = hex(crop.colors.leaf);
        const leafDark = hex(crop.colors.leafDark);

        if (def.cropId === 'radish') {
          r(8, 2, 2, 5, leafDark); r(14, 2, 2, 5, leafDark); r(11, 1, 2, 5, leaf);
          r(6, 4, 2, 3, leaf); r(16, 4, 2, 3, leaf);
          r(7, 7, 10, 10, 0x6E4B36); r(9, 17, 6, 2, 0x6E4B36); r(11, 19, 2, 2, 0x6E4B36);
          r(8, 8, 8, 9, produce); r(10, 7, 4, 1, produce);
          r(10, 17, 4, 2, produce); r(11, 19, 2, 1, produce);
          r(8, 7, 8, 2, accent); r(9, 6, 6, 1, accent);
          r(13, 10, 2, 5, 0xD9CBB4); r(9, 12, 1, 3, 0xD9CBB4);
          return;
        }
        if (def.cropId === 'strawberry') {
          r(8, 5, 3, 3, leafDark); r(12, 4, 3, 3, leaf); r(15, 6, 3, 2, leafDark);
          r(6, 8, 12, 6, 0x9E3B3B); r(7, 14, 10, 3, 0x9E3B3B);
          r(9, 17, 6, 2, 0x9E3B3B); r(11, 19, 2, 1, 0x9E3B3B);
          r(7, 9, 10, 5, produce); r(8, 14, 8, 3, produce);
          r(10, 17, 4, 2, produce); r(11, 19, 2, 1, produce);
          r(9, 11, 1, 1, accent); r(13, 10, 1, 1, accent); r(12, 15, 1, 1, accent);
          r(8, 13, 1, 1, accent); r(15, 12, 1, 1, accent);
          return;
        }
        if (def.cropId === 'corn') {
          r(5, 6, 3, 13, leafDark); r(16, 6, 3, 13, leafDark);
          r(4, 8, 2, 8, leaf); r(18, 8, 2, 8, leaf);
          r(8, 4, 8, 16, accent); r(9, 3, 6, 1, accent); r(10, 20, 4, 1, accent);
          r(9, 5, 6, 14, produce);
          r(10, 7, 2, 2, accent, 0.75); r(13, 8, 1, 2, accent, 0.75);
          r(10, 11, 2, 2, accent, 0.75); r(13, 12, 1, 2, accent, 0.75);
          r(10, 15, 2, 2, accent, 0.75); r(13, 16, 1, 2, accent, 0.75);
          return;
        }
        /* 鲜花 */
        r(11, 13, 2, 8, leafDark);
        r(7, 15, 4, 3, leaf); r(8, 16, 2, 1, leafDark); r(13, 17, 4, 3, leaf);
        r(10, 2, 4, 4, produce); r(5, 6, 4, 4, produce);
        r(15, 6, 4, 4, produce); r(10, 10, 4, 4, produce);
        r(7, 4, 3, 3, 0xF7CCC5); r(15, 4, 3, 3, 0xF7CCC5);
        r(5, 9, 3, 3, 0xF7CCC5); r(16, 9, 3, 3, 0xF7CCC5);
        r(9, 7, 6, 5, accent); r(11, 8, 2, 3, 0xF2C94C);
      }
    }
  }

  InventorySystem.CAPACITY = CAPACITY;
  PTS.InventorySystem = InventorySystem;
})();
