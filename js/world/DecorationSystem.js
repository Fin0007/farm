/* ==========================================================================
   DecorationSystem.js —— 农场装饰系统（购买 → 背包 → 半透明预览 → 合法放置）
   - 6 种装饰：木栅栏 wood_fence / 花盆 flower_pot / 小木椅 wood_chair /
              路灯 street_lamp / 花圃 flower_bed / 小水井 small_well
   - 装饰购买后放入背包（InventorySystem 分类 decor），从背包点击「布置」或
     「布置模式」进入摆放；点击已有装饰可选中并移动，或收回放回背包
   - 放置合法性：不可放在水面、建筑、树木、栅栏、农田、不可通行格、
     猫咪休息区、NPC 位置、已摆放装饰上以及玩家脚下
   - 不改动 FarmMap 的地形层 / 碰撞层：已摆放装饰的碰撞矩形单独提供给
     Player.obstacles（FarmScene.refreshCollisions 合并），原有地图和碰撞不变
   - 摆放数据保存到 save.decorations = { placed: [ { itemId, col, row } ] }
   ========================================================================== */

(function () {
  const TILE = 32;

  /* 装饰图鉴（价格单位 G；名称与需求一致） */
  PTS.DECOR_CATALOG = [
    { id: 'wood_fence', name: '木栅栏', price: 80, desc: '原木矮栅栏，围出农场的小边界' },
    { id: 'flower_pot', name: '花盆', price: 60, desc: '陶土花盆，种着可爱的小花' },
    { id: 'wood_chair', name: '小木椅', price: 90, desc: '阿澈手作小木椅，坐下歇歇脚' },
    { id: 'street_lamp', name: '路灯', price: 150, desc: '暖黄灯光，点亮傍晚的农场' },
    { id: 'flower_bed', name: '花圃', price: 120, desc: '开满鲜花的小花圃' },
    { id: 'small_well', name: '小水井', price: 200, desc: '石头砌成的小水井，清凉又怀旧' }
  ];

  /* 旧版装饰商店 ID → 新版装饰 ID（兼容模块 6 已购买记录） */
  const LEGACY_ID_MAP = {
    garden_fence: 'wood_fence',
    flower_bed: 'flower_bed',
    scarecrow: 'flower_pot',
    stone_lamp: 'street_lamp'
  };

  function findDef(id) {
    const cat = PTS.DECOR_CATALOG;
    for (let i = 0; i < cat.length; i++) {
      if (cat[i].id === id) return cat[i];
    }
    return null;
  }

  function nameOf(id) {
    if (PTS.itemName && PTS.ITEM_CATALOG && PTS.ITEM_CATALOG[id]) return PTS.itemName(id);
    const def = findDef(id);
    return def ? def.name : id;
  }

  /* 装饰像素图标：24×24 基准，scale 整数倍；alpha 为整体透明度 */
  function drawIcon(g, id, x, y, scale, alpha) {
    const s = scale || 1;
    const gauge = alpha === undefined ? 1 : alpha;
    const r = function (px, py, pw, ph, color, a) {
      g.fillStyle(color, (a === undefined ? 1 : a) * gauge);
      g.fillRect(x + px * s, y + py * s, pw * s, ph * s);
    };

    if (id === 'wood_fence') {
      r(1, 21, 22, 2, 0x1A1410, 0.15);
      const posts = [3, 10, 17];
      for (let i = 0; i < posts.length; i++) {
        const px = posts[i];
        r(px, 8, 4, 13, 0x6E4B36);
        r(px + 1, 9, 2, 11, 0xB88962);
        r(px + 1, 9, 1, 9, 0xE0C3A0);
        r(px, 6, 4, 2, 0x6E4B36);
        r(px + 1, 4, 2, 2, 0x8A5F42);
        r(px + 1, 5, 1, 2, 0xC99B72);
      }
      r(1, 10, 22, 3, 0x6E4B36);
      r(1, 11, 22, 1, 0xC99B72);
      r(1, 15, 22, 3, 0x6E4B36);
      r(1, 16, 22, 1, 0xC99B72);
      r(0, 21, 3, 3, 0x8FBF78);
      r(21, 21, 3, 3, 0x8FBF78);
      r(5, 22, 1, 2, 0x74A862);
      r(19, 22, 1, 2, 0x74A862);
      r(7, 21, 2, 2, 0xE9A9A1);
      r(7, 21, 1, 1, 0xF7CCC5);
      r(14, 22, 2, 1, 0xF2C94C);
      return;
    }

    if (id === 'flower_pot') {
      r(3, 22, 18, 2, 0x1A1410, 0.15);
      /* 陶土花盆 */
      r(5, 15, 14, 3, 0x8A4A30);
      r(6, 15, 12, 2, 0xD08A62);
      r(7, 15, 10, 1, 0xE8A98A);
      r(6, 18, 12, 5, 0x9A5A3C);
      r(7, 18, 10, 4, 0xC97F5A);
      r(7, 18, 2, 3, 0xE0A07E);
      r(10, 18, 1, 4, 0xB06A48);
      r(15, 18, 1, 4, 0xB06A48);
      r(6, 22, 12, 1, 0x6E4B36);
      /* 枝叶 */
      r(11, 9, 2, 6, 0x5E8F52);
      r(8, 11, 4, 3, 0x8FBF78);
      r(9, 12, 2, 1, 0x74A862);
      r(13, 10, 4, 3, 0x74A862);
      r(14, 11, 2, 1, 0x5E8F52);
      r(10, 8, 2, 3, 0x8FBF78);
      r(15, 13, 3, 2, 0x5E8F52);
      r(6, 13, 2, 2, 0x74A862);
      /* 樱花粉花簇 */
      r(9, 3, 4, 2, 0xE9A9A1);
      r(8, 5, 6, 2, 0xE9A9A1);
      r(10, 4, 2, 2, 0xF7CCC5);
      r(10, 5, 2, 2, 0xF2C94C);
      r(7, 4, 1, 1, 0xD98E87);
      r(14, 4, 1, 1, 0xD98E87);
      /* 小黄花 */
      r(15, 6, 3, 2, 0xF2C94C);
      r(16, 7, 2, 2, 0xF2C94C);
      r(15, 8, 3, 1, 0xE0B03C);
      r(16, 7, 1, 1, 0x9A6B45);
      return;
    }

    if (id === 'wood_chair') {
      r(3, 22, 18, 2, 0x1A1410, 0.15);
      /* 靠背立柱 */
      r(5, 3, 3, 12, 0x6E4B36);
      r(6, 4, 1, 10, 0xC99B72);
      r(16, 3, 3, 12, 0x6E4B36);
      r(17, 4, 1, 10, 0xC99B72);
      /* 靠背横板 */
      r(5, 3, 14, 3, 0x6E4B36);
      r(6, 4, 12, 1, 0xD0A67D);
      r(7, 7, 10, 2, 0x8A5F42);
      r(8, 7, 8, 1, 0xB88962);
      r(7, 10, 10, 2, 0x8A5F42);
      r(8, 10, 8, 1, 0xB88962);
      /* 座面 */
      r(3, 14, 18, 3, 0x6E4B36);
      r(4, 14, 16, 2, 0xC99B72);
      r(5, 14, 14, 1, 0xE0BE94);
      r(4, 17, 16, 2, 0x8A5F42);
      r(5, 17, 14, 1, 0xB88962);
      /* 椅腿与横撑 */
      r(4, 19, 3, 4, 0x6E4B36);
      r(5, 19, 1, 4, 0xC99B72);
      r(16, 19, 3, 4, 0x6E4B36);
      r(17, 19, 1, 4, 0xC99B72);
      r(7, 21, 9, 1, 0x8A5F42);
      return;
    }

    if (id === 'street_lamp') {
      r(4, 22, 16, 1, 0x1A1410, 0.16);
      /* 底座与灯杆 */
      r(8, 20, 8, 3, 0x3E464E);
      r(9, 20, 6, 2, 0x8E969C);
      r(10, 21, 4, 1, 0xB4BAC0);
      r(11, 10, 2, 11, 0x3E464E);
      r(12, 10, 1, 10, 0x7E878E);
      r(9, 13, 6, 1, 0x3E464E);
      r(10, 14, 4, 1, 0x6E767C);
      /* 顶盖 */
      r(10, 1, 4, 2, 0x3E464E);
      r(8, 3, 8, 2, 0x3E464E);
      r(9, 2, 6, 1, 0x7E878E);
      r(7, 5, 10, 2, 0x3E464E);
      r(8, 5, 8, 1, 0x7E878E);
      /* 灯罩与暖黄玻璃 */
      r(8, 7, 8, 7, 0x3E464E);
      r(9, 8, 2, 5, 0xF2C94C);
      r(13, 8, 2, 5, 0xF2C94C);
      r(11, 8, 2, 5, 0x3E464E);
      r(9, 9, 2, 2, 0xFFF3C4);
      r(13, 9, 2, 2, 0xFFF3C4);
      r(11, 10, 2, 2, 0xFFF7E2);
      r(8, 14, 8, 1, 0x3E464E);
      /* 暖光点 */
      r(5, 8, 2, 2, 0xF2C94C, 0.45);
      r(17, 9, 2, 2, 0xF2C94C, 0.45);
      r(11, 0, 2, 1, 0xF2C94C, 0.5);
      return;
    }

    if (id === 'flower_bed') {
      r(1, 22, 22, 1, 0x1A1410, 0.15);
      /* 木框花圃 */
      r(2, 14, 20, 8, 0x6E4B36);
      r(3, 15, 18, 6, 0x8A5F42);
      r(4, 16, 16, 4, 0x9A6B45);
      r(2, 20, 20, 2, 0x8A5F42);
      r(3, 20, 18, 1, 0xD0A67D);
      r(1, 18, 2, 5, 0x6E4B36);
      r(21, 18, 2, 5, 0x6E4B36);
      r(1, 18, 2, 1, 0xC99B72);
      r(21, 18, 2, 1, 0xC99B72);
      /* 绿叶与花茎 */
      r(4, 12, 4, 4, 0x74A862);
      r(8, 11, 5, 5, 0x8FBF78);
      r(14, 12, 4, 4, 0x74A862);
      r(18, 13, 2, 3, 0x5E8F52);
      r(5, 11, 1, 4, 0x5E8F52);
      r(10, 10, 1, 4, 0x5E8F52);
      r(16, 11, 1, 4, 0x5E8F52);
      /* 粉色花 */
      r(4, 7, 4, 2, 0xE9A9A1);
      r(3, 9, 6, 2, 0xE9A9A1);
      r(5, 8, 2, 2, 0xF7CCC5);
      r(5, 8, 2, 1, 0xF2C94C);
      /* 黄色花 */
      r(10, 5, 4, 2, 0xF2C94C);
      r(9, 7, 6, 2, 0xF2C94C);
      r(11, 6, 2, 2, 0xFFE9A0);
      r(11, 6, 2, 1, 0xC97F3E);
      /* 天空蓝小花 */
      r(16, 7, 3, 2, 0x83B9D2);
      r(15, 9, 5, 2, 0x83B9D2);
      r(17, 8, 1, 2, 0xFFF7E2);
      r(16, 8, 3, 1, 0xA8D1E0);
      r(19, 9, 2, 2, 0xE9A9A1);
      r(7, 9, 2, 2, 0xF7CCC5);
      return;
    }

    /* 小水井 */
    r(2, 22, 20, 2, 0x1A1410, 0.15);
    /* 井口石沿与水面 */
    r(4, 12, 16, 3, 0x6E767C);
    r(5, 11, 14, 2, 0x9AA0A6);
    r(6, 11, 12, 1, 0xC8CDD2);
    r(7, 12, 10, 2, 0x2F4B56);
    r(8, 12, 6, 1, 0x83B9D2);
    r(9, 13, 4, 1, 0x4E7A8E);
    /* 石砌井身 */
    r(4, 15, 16, 7, 0x6E767C);
    r(5, 15, 14, 6, 0x9AA0A6);
    r(5, 17, 14, 1, 0x6E767C);
    r(5, 19, 14, 1, 0x6E767C);
    r(8, 15, 1, 2, 0x6E767C);
    r(13, 15, 1, 2, 0x6E767C);
    r(18, 15, 1, 2, 0x6E767C);
    r(6, 18, 1, 1, 0x6E767C);
    r(11, 18, 1, 1, 0x6E767C);
    r(16, 18, 1, 1, 0x6E767C);
    r(5, 20, 14, 1, 0x8E969C);
    r(6, 15, 2, 2, 0xC8CDD2);
    r(6, 18, 1, 1, 0xC8CDD2);
    r(3, 21, 18, 2, 0x4E5860);
    r(4, 21, 16, 1, 0x7E878E);
    /* 木架与小屋顶 */
    r(4, 4, 2, 8, 0x6E4B36);
    r(5, 4, 1, 8, 0xC99B72);
    r(18, 4, 2, 8, 0x6E4B36);
    r(19, 4, 1, 8, 0xC99B72);
    r(2, 5, 20, 2, 0x8A5F42);
    r(4, 3, 16, 2, 0xB88962);
    r(7, 2, 10, 1, 0xC97F5A);
    r(5, 3, 14, 1, 0xD9B894);
    r(2, 6, 20, 1, 0x6E4B36);
    /* 绳子与吊桶 */
    r(11, 7, 2, 2, 0xC9B48A);
    r(10, 9, 4, 3, 0x6E4B36);
    r(11, 9, 2, 3, 0xC99B72);
    r(11, 10, 2, 1, 0x83B9D2);
  }

  /* 绘制 2px 宽的格子边框 */
  function drawTileFrame(g, col, row, color, alpha, t) {
    const x = col * TILE;
    const y = row * TILE;
    const th = t || 2;
    g.fillStyle(color, alpha === undefined ? 1 : alpha);
    g.fillRect(x, y, TILE, th);
    g.fillRect(x, y + TILE - th, TILE, th);
    g.fillRect(x, y, th, TILE);
    g.fillRect(x + TILE - th, y, th, TILE);
  }

  class DecorationSystem {
    constructor(scene, map, save, inventory, options) {
      this.scene = scene;
      this.map = map;
      this.save = save;
      this.inventory = inventory;
      options = options || {};
      this.crops = options.crops || null;
      this.onChange = typeof options.onChange === 'function' ? options.onChange : null;

      this.active = false;
      this.holding = null;       /* { itemId, mode:'new'|'move', original?:{col,row} } */
      this.selectedIndex = -1;
      this.hoverTile = null;     /* { col, row, valid, reason } */

      DecorationSystem.ensureSaveData(this.save, this.inventory);
      this.placed = this.save.decorations.placed;
      this._sanitizePlaced();

      this.gPlaced = scene.add.graphics().setDepth(4);
      this.gPreview = scene.add.graphics().setDepth(15);

      this.renderPlaced();
      this.renderPreview();
    }

    /* ---------------------------- 静态：存档数据 / 兼容旧版 ---------------------------- */

    static ensureSaveData(save, inventory) {
      if (!save || typeof save !== 'object') return null;
      if (!save.decorations || typeof save.decorations !== 'object') save.decorations = { placed: [] };
      const d = save.decorations;
      if (!Array.isArray(d.placed)) d.placed = [];
      const placedList = d.placed;

      /* 清理无效 / 重复摆放记录（原地更新数组，保持 DecorationSystem 内部引用同步） */
      const clean = [];
      const seen = {};
      for (let i = 0; i < placedList.length; i++) {
        const p = placedList[i];
        if (!p || typeof p !== 'object') continue;
        if (!findDef(p.itemId)) continue;
        const col = Math.floor(Number(p.col));
        const row = Math.floor(Number(p.row));
        if (!isFinite(col) || !isFinite(row)) continue;
        const key = col + ',' + row;
        if (seen[key]) continue;
        seen[key] = true;
        clean.push({ itemId: p.itemId, col: col, row: row });
      }
      placedList.length = 0;
      for (let i = 0; i < clean.length; i++) placedList.push(clean[i]);
      d.placed = placedList;

      /* 旧版（模块 6）save.decorations.owned 购买记录迁移进背包 */
      if (d.owned && typeof d.owned === 'object' && inventory && typeof inventory.addItem === 'function') {
        Object.keys(d.owned).forEach(function (oldId) {
          const n = d.owned[oldId];
          const newId = LEGACY_ID_MAP[oldId];
          if (!newId || typeof n !== 'number' || n <= 0) return;
          let left = Math.floor(n);
          while (left > 0 && inventory.canAdd(newId, 1)) {
            inventory.addItem(newId, 1);
            left--;
          }
        });
      }
      delete d.owned;
      return d;
    }

    static findDef(id) {
      return findDef(id);
    }

    static drawIcon(g, id, x, y, scale, alpha) {
      drawIcon(g, id, x, y, scale, alpha);
    }

    getRenderObjects() {
      return [this.gPlaced, this.gPreview];
    }

    /* ---------------------------- 查询 ---------------------------- */

    isActive() {
      return !!this.active;
    }

    getPlaced() {
      return this.placed;
    }

    getSelected() {
      if (this.selectedIndex < 0 || this.selectedIndex >= this.placed.length) return null;
      return this.placed[this.selectedIndex];
    }

    getHolding() {
      return this.holding;
    }

    getHoverTile() {
      return this.hoverTile;
    }

    findPlacedIndex(col, row) {
      for (let i = 0; i < this.placed.length; i++) {
        if (this.placed[i].col === col && this.placed[i].row === row) return i;
      }
      return -1;
    }

    getDecorationAt(col, row) {
      const idx = this.findPlacedIndex(col, row);
      return idx === -1 ? null : this.placed[idx];
    }

    hasDecorationAt(col, row) {
      return this.findPlacedIndex(col, row) !== -1;
    }

    /* 提供给 Player 的额外碰撞矩形（不修改 FarmMap 碰撞层） */
    getSolidRects() {
      const rects = [];
      for (let i = 0; i < this.placed.length; i++) {
        const p = this.placed[i];
        rects.push({ x: p.col * TILE + 4, y: p.row * TILE + 10, w: 24, h: 20 });
      }
      return rects;
    }

    /* 启动时清理不可用的摆放记录（越界 / 水面 / 建筑 / 障碍 / 重复） */
    _sanitizePlaced() {
      const map = this.map;
      const clean = [];
      const seen = {};
      for (let i = 0; i < this.placed.length; i++) {
        const p = this.placed[i];
        if (!map.inBounds(p.col, p.row)) continue;
        const ground = map.getGround(p.col, p.row);
        if (ground === 'water' || ground === 'house' || ground === 'tree' || ground === 'fence') continue;
        if (map.getCollision(p.col, p.row) === 1) continue;
        const key = p.col + ',' + p.row;
        if (seen[key]) continue;
        seen[key] = true;
        clean.push(p);
      }
      if (clean.length !== this.placed.length) {
        this.save.decorations.placed = clean;
        this.placed = clean;
      }
    }

    /* ---------------------------- 放置合法性校验 ---------------------------- */

    validatePlacement(col, row, itemId) {
      const map = this.map;
      if (!findDef(itemId)) return { valid: false, reason: '未知的装饰' };
      if (!map.inBounds(col, row)) return { valid: false, reason: '超出农场范围' };

      const ground = map.getGround(col, row);
      if (ground === 'water') return { valid: false, reason: '不能放在水面' };
      if (ground === 'house') return { valid: false, reason: '不能放在建筑上' };
      if (ground === 'tree') return { valid: false, reason: '这里被树木挡住，不能放置' };
      if (ground === 'fence') return { valid: false, reason: '这里不可通行，不能放置' };
      if (ground === 'farm') return { valid: false, reason: '不能放在农田里' };
      if (map.getCollision(col, row) === 1) return { valid: false, reason: '这里不可通行，不能放置' };

      /* 已开垦农地 / 作物 */
      if (this.crops && typeof this.crops.getPlot === 'function' && this.crops.getPlot(col, row)) {
        return { valid: false, reason: '这里有农地或作物，不能放置' };
      }

      /* 猫咪休息区 */
      const catRegion = map.getRegion('cat-rest');
      if (catRegion && col >= catRegion.col && col < catRegion.col + catRegion.cols &&
          row >= catRegion.row && row < catRegion.row + catRegion.rows) {
        return { valid: false, reason: '不能占用猫咪休息区' };
      }

      /* NPC 所在格及其头顶格 */
      const defs = PTS.NPC_DEFS || [];
      for (let i = 0; i < defs.length; i++) {
        const d = defs[i];
        if (d.tileCol === col && (d.tileRow === row || d.tileRow - 1 === row)) {
          return { valid: false, reason: '这里站着 NPC，不能放置' };
        }
      }

      /* 已有装饰 */
      if (this.findPlacedIndex(col, row) !== -1) {
        return { valid: false, reason: '这里已经摆放了装饰' };
      }

      /* 玩家脚下 */
      const player = this.scene && this.scene.player ? this.scene.player : null;
      if (player) {
        const pr = { x: player.x - 10, y: player.y - 18, w: 20, h: 20 };
        const tr = { x: col * TILE, y: row * TILE, w: TILE, h: TILE };
        if (this._rectsOverlap(pr, tr)) {
          return { valid: false, reason: '你正站在这里，请换个位置' };
        }
      }

      return { valid: true, reason: '' };
    }

    _rectsOverlap(a, b) {
      return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }

    /* ---------------------------- 模式切换与摆放 / 移动 / 收回 ---------------------------- */

    /* 进入布置模式（空手，可选择已有装饰） */
    enterMode() {
      if (this.active) return { ok: false, message: '已经在布置模式中' };
      this.active = true;
      this.holding = null;
      this.selectedIndex = -1;
      this.hoverTile = null;
      this.renderPlaced();
      this.renderPreview();
      this._changed();
      return { ok: true, message: '进入布置模式' };
    }

    /* 从背包拿起一个装饰进入布置模式（从背包扣除 1 个，取消时放回） */
    enterWithItem(itemId) {
      if (!findDef(itemId)) return { ok: false, message: '未知的装饰' };
      if (!this.inventory || this.inventory.countOf(itemId) <= 0) {
        return { ok: false, message: '数量为0，无法使用' };
      }
      if (this.holding) this._cancelHoldingInternal();
      this.active = true;
      const removed = this.inventory.removeItem(itemId, 1);
      if (!removed || !removed.ok) {
        return { ok: false, message: '数量为0，无法使用' };
      }
      this.holding = { itemId: itemId, mode: 'new' };
      this.selectedIndex = -1;
      this.hoverTile = null;
      this.renderPlaced();
      this.renderPreview();
      this._changed();
      return { ok: true, message: '已拿起「' + nameOf(itemId) + '」，点击绿色地块放置' };
    }

    /* 移动鼠标：计算格子 + 预览 */
    handlePointerMove(pointer) {
      if (!this.active || !this.holding) {
        if (this.hoverTile) {
          this.hoverTile = null;
          this.renderPreview();
        }
        return;
      }
      if (!pointer || pointer.y >= 560) {
        this.hoverTile = null;
        this.renderPreview();
        return;
      }
      const point = this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const tile = this.map.worldToTile(point.x, point.y);
      if (!this.map.inBounds(tile.col, tile.row)) {
        this.hoverTile = null;
        this.renderPreview();
        return;
      }
      const v = this.validatePlacement(tile.col, tile.row, this.holding.itemId);
      this.hoverTile = { col: tile.col, row: tile.row, valid: v.valid, reason: v.reason };
      this.renderPreview();
    }

    /* 点击地图格子：手持时放置；空手时选中 / 取消选中已有装饰 */
    handleTileClick(col, row) {
      if (!this.active) return { ok: false, message: '' };
      if (!this.map.inBounds(col, row)) return { ok: false, message: '超出农场范围' };

      if (this.holding) {
        const itemId = this.holding.itemId;
        const mode = this.holding.mode;
        const v = this.validatePlacement(col, row, itemId);
        if (!v.valid) return { ok: false, message: v.reason };

        this.placed.push({ itemId: itemId, col: col, row: row });
        this.holding = null;
        this.hoverTile = null;
        this.selectedIndex = this.placed.length - 1;
        this.renderPlaced();
        this.renderPreview();
        this._changed();
        const name = nameOf(itemId);
        return {
          ok: true,
          message: mode === 'move' ? '已移动「' + name + '」到新位置' : '已摆放「' + name + '」'
        };
      }

      /* 空手：点击已摆放的装饰进行选中 / 取消选中 */
      const idx = this.findPlacedIndex(col, row);
      if (idx === -1) {
        if (this.selectedIndex !== -1) {
          this.selectedIndex = -1;
          this.renderPlaced();
          this._changed();
        }
        return { ok: true, silent: true, message: '' };
      }
      this.selectedIndex = this.selectedIndex === idx ? -1 : idx;
      this.hoverTile = null;
      this.renderPlaced();
      this.renderPreview();
      this._changed();
      return { ok: true, silent: true, selected: this.selectedIndex === idx };
    }

    /* 把选中的已有装饰拿起来移动 */
    beginMoveSelected() {
      if (this.holding) return { ok: false, message: '请先完成当前摆放' };
      const idx = this.selectedIndex;
      if (idx < 0 || idx >= this.placed.length) {
        return { ok: false, message: '请先点击选择一个已摆放的装饰' };
      }
      const item = this.placed.splice(idx, 1)[0];
      this.holding = {
        itemId: item.itemId, mode: 'move',
        original: { col: item.col, row: item.row }
      };
      this.selectedIndex = -1;
      this.hoverTile = null;
      this.renderPlaced();
      this.renderPreview();
      this._changed();
      return { ok: true, message: '移动「' + nameOf(item.itemId) + '」：点击绿色地块放置，Esc 取消' };
    }

    /* 拆除选中的装饰，放回背包（背包已满则拒绝） */
    removeSelected() {
      if (this.holding) return { ok: false, message: '请先完成当前摆放' };
      const idx = this.selectedIndex;
      if (idx < 0 || idx >= this.placed.length) {
        return { ok: false, message: '请先点击选择一个已摆放的装饰' };
      }
      const item = this.placed[idx];
      if (!this.inventory || !this.inventory.canAdd(item.itemId, 1)) {
        return { ok: false, message: '背包已满（' + (this.inventory ? this.inventory.capacity : 20) + ' 格），无法收回装饰' };
      }
      this.inventory.addItem(item.itemId, 1);
      this.placed.splice(idx, 1);
      this.selectedIndex = -1;
      this.hoverTile = null;
      this.renderPlaced();
      this.renderPreview();
      this._changed();
      return { ok: true, message: '已收回「' + nameOf(item.itemId) + '」，放回背包' };
    }

    /* 取消当前手持（放回背包或恢复原位） */
    _cancelHoldingInternal() {
      const h = this.holding;
      if (!h) return;
      this.holding = null;
      if (h.mode === 'new') {
        if (this.inventory && typeof this.inventory.addItem === 'function') {
          this.inventory.addItem(h.itemId, 1);
        }
      } else if (h.mode === 'move' && h.original) {
        this.placed.push({ itemId: h.itemId, col: h.original.col, row: h.original.row });
      }
    }

    /* 退出布置模式：取消手持物（放回背包 / 恢复原位），恢复正常角色控制 */
    exitMode() {
      if (!this.active) return { ok: false, message: '' };
      let message = '已退出布置模式，恢复角色控制';
      if (this.holding) {
        const mode = this.holding.mode;
        this._cancelHoldingInternal();
        message = mode === 'new' ? '已取消布置，装饰已放回背包' : '已取消移动，装饰已回到原位';
      }
      this.active = false;
      this.holding = null;
      this.selectedIndex = -1;
      this.hoverTile = null;
      this.renderPlaced();
      this.renderPreview();
      this._changed();
      return { ok: true, message: message };
    }

    _changed() {
      /* 始终把内部摆放列表同步回存档对象，避免引用分离导致摆放状态丢失 */
      if (this.save && this.save.decorations) this.save.decorations.placed = this.placed;
      if (this.onChange) this.onChange();
    }

    /* ---------------------------- 渲染 ---------------------------- */

    _drawWorldItem(g, itemId, col, row, alpha) {
      const x = col * TILE;
      const y = row * TILE;
      g.fillStyle(0x1A1410, 0.16 * alpha);
      g.fillRect(x + 5, y + 27, 22, 4);
      drawIcon(g, itemId, x + 4, y + 4, 1, alpha);
    }

    renderPlaced() {
      const g = this.gPlaced;
      if (!g) return;
      g.clear();
      for (let i = 0; i < this.placed.length; i++) {
        const p = this.placed[i];
        this._drawWorldItem(g, p.itemId, p.col, p.row, 1);
      }
      /* 选中高亮 */
      const sel = this.getSelected();
      if (sel) {
        drawTileFrame(g, sel.col, sel.row, 0xF2C94C, 0.95, 2);
        const x = sel.col * TILE;
        const y = sel.row * TILE;
        g.fillStyle(0xFFF7E2, 0.95);
        g.fillRect(x + 10, y + 10, 6, 2);
        g.fillRect(x + 16, y + 12, 2, 6);
        g.fillRect(x + 10, y + 18, 2, 6);
        g.fillRect(x + 12, y + 18, 2, 2);
      }
    }

    renderPreview() {
      const g = this.gPreview;
      if (!g) return;
      g.clear();
      if (!this.active || !this.holding || !this.hoverTile) {
        g.setVisible(false);
        return;
      }
      g.setVisible(true);
      const h = this.hoverTile;
      const x = h.col * TILE;
      const y = h.row * TILE;
      const valid = h.valid;

      /* 半透明格子提示 */
      g.fillStyle(valid ? 0x8FBF78 : 0xE57373, 0.34);
      g.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
      drawTileFrame(g, h.col, h.row, valid ? 0x4E9A4E : 0xC94A4A, 0.95, 2);

      /* 半透明装饰预览 */
      this._drawWorldItem(g, this.holding.itemId, h.col, h.row, 0.62);

      if (!valid) {
        /* 无效位置红色叉号 */
        g.fillStyle(0xC94A4A, 0.95);
        for (let i = 0; i < 5; i++) {
          g.fillRect(x + 7 + i * 4, y + 7 + i * 4, 3, 3);
          g.fillRect(x + 24 - i * 4, y + 7 + i * 4, 3, 3);
        }
      }
    }
  }

  DecorationSystem.TILE = TILE;
  DecorationSystem.LEGACY_ID_MAP = LEGACY_ID_MAP;
  DecorationSystem.nameOf = nameOf;
  PTS.DecorationSystem = DecorationSystem;
})();
