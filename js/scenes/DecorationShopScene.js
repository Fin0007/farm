/* ==========================================================================
   装饰商店 DecorationShopScene（木匠阿澈的铺子）
   - 6 种农场装饰：木栅栏、花盆、小木椅、路灯、花圃、小水井（PTS.DECOR_CATALOG）
   - 购买成功后扣除金币，装饰放入 20 格背包（InventorySystem 的「装饰」分类），
     之后可在背包中点击「布置」进入布置模式摆放
   - 金币不足 / 背包已满禁止购买；防重复结算：_settling 重入锁 + 同一按钮 160ms 节流
   - 已摆放装饰由 DecorationSystem 保存到 save.decorations.placed
   - 返回农场 / Esc 返回 FarmScene，保留日期 / 金币 / 背包 / 农田 / 订单 / 装饰存档
   ========================================================================== */

(function () {
  const W = PTS.GAME_WIDTH;
  const H = PTS.GAME_HEIGHT;

  PTS.ensureDecorationSave = function (save, inventory) {
    return PTS.DecorationSystem.ensureSaveData(save, inventory);
  };

  const CARD_RECTS = [
    { x: 36, y: 136, w: 432, h: 112 },
    { x: 492, y: 136, w: 432, h: 112 },
    { x: 36, y: 256, w: 432, h: 112 },
    { x: 492, y: 256, w: 432, h: 112 },
    { x: 36, y: 376, w: 432, h: 112 },
    { x: 492, y: 376, w: 432, h: 112 }
  ];
  const BUY_W = 112;
  const BUY_H = 40;
  const BACK_RECT = { x: 374, y: 556, w: 212, h: 50 };

  class DecorationShopScene extends Phaser.Scene {
    constructor() {
      super({ key: 'DecorationShopScene' });
      this.enterData = null;
      this.saveData = null;
      this.inventory = null;
      this.hoveredHitId = null;
      this.hitRects = [];
      this.buyBtns = [];
      this.buyLabels = [];
      this.ownedTexts = [];
      this.goldText = null;
      this.backLabel = null;
      this.gDynamic = null;
      this.transitioning = false;
      this._settling = false;
      this._lastHitId = null;
      this._lastHitAt = 0;
    }

    init(data) {
      this.enterData = data || null;
      this.hoveredHitId = null;
      this.hitRects = [];
      this.buyBtns = [];
      this.buyLabels = [];
      this.ownedTexts = [];
      this.goldText = null;
      this.backLabel = null;
      this.transitioning = false;
      this._settling = false;
      this._lastHitId = null;
      this._lastHitAt = 0;
    }

    create() {
      const incoming = this.enterData && this.enterData.save ? this.enterData.save : this.enterData;
      const save = incoming || PTS.SaveSystem.load() || PTS.SaveSystem.createNewGame();
      PTS.ensureSaveData(save);
      this.saveData = save;
      this.inventory = new PTS.InventorySystem(save);
      PTS.DecorationSystem.ensureSaveData(save, this.inventory);
      PTS.loadedSave = save;

      this.cameras.main.setBackgroundColor('#f4e9ca');
      this.cameras.main.fadeIn(240, 244, 233, 202);

      this.createBackground();
      this.createTexts();
      this.gDynamic = this.add.graphics().setDepth(6);

      this.input.on('pointermove', this.handlePointerMove, this);
      this.input.on('pointerdown', this.handlePointerDown, this);
      if (this.input.keyboard) {
        this.input.keyboard.on('keydown-ESC', () => this.handleBack());
      }
      this.events.once('shutdown', this.onShutdown, this);

      this.refresh();
    }

    createBackground() {
      const g = this.add.graphics().setDepth(0);
      /* 奶油底 + 木质顶部墙面 */
      g.fillStyle(0xF4E9CA, 1);
      g.fillRect(0, 0, W, H);
      g.fillStyle(PTS.COLORS.wood, 1);
      g.fillRect(0, 0, W, 104);
      g.fillStyle(PTS.COLORS.woodDark, 1);
      g.fillRect(0, 0, W, 6);
      g.fillRect(0, 98, W, 6);
      g.fillStyle(PTS.COLORS.woodLight, 0.45);
      for (let x = 0; x < W; x += 96) {
        g.fillRect(x + 22, 8, 3, 88);
        g.fillRect(x + 62, 8, 2, 88);
      }

      /* 顶部标题面板 */
      PTS.PixelDrawing.pixelRect(g, 26, 16, 916, 76, PTS.COLORS.woodShadow, 0.32, 10);
      PTS.PixelDrawing.pixelRect(g, 22, 12, 916, 76, PTS.COLORS.woodDeep, 1, 10);
      PTS.PixelDrawing.pixelRect(g, 28, 18, 904, 64, PTS.COLORS.cream, 1, 8);

      /* 右上金币面板与金币图标 */
      PTS.PixelDrawing.pixelRect(g, 676, 18, 244, 64, PTS.COLORS.woodShadow, 0.3, 8);
      PTS.PixelDrawing.pixelRect(g, 674, 14, 244, 64, PTS.COLORS.woodDark, 1, 8);
      PTS.PixelDrawing.pixelRect(g, 678, 18, 236, 56, 0xFFF7E2, 1, 6);
      PTS.PixelDrawing.pixelCircle(g, 704, 46, 14, 2, 0x8A5F42, 1);
      PTS.PixelDrawing.pixelCircle(g, 704, 46, 11, 2, 0xF2C94C, 1);
      g.fillStyle(0xFFF3C4, 1);
      g.fillRect(699, 40, 4, 4);
      g.fillStyle(0x8A5F42, 1);
      g.fillRect(703, 42, 2, 8);
      g.fillRect(701, 44, 6, 2);

      /* 底部木地板 */
      g.fillStyle(0xD9B48A, 1);
      g.fillRect(0, 508, W, 132);
      g.fillStyle(PTS.COLORS.wood, 0.6);
      g.fillRect(0, 508, W, 4);
      g.fillStyle(0xB88962, 0.32);
      for (let x = 0; x < W; x += 80) {
        g.fillRect(x + 38, 514, 2, 126);
      }
      g.fillStyle(0xB88962, 0.22);
      g.fillRect(0, 578, W, 2);
    }

    createTexts() {
      const self = this;

      this.add.text(52, 46, '阿澈的木工坊', {
        fontFamily: PTS.FONT_CN, fontSize: '30px', fontStyle: 'bold',
        color: '#6E4B36', letterSpacing: 2, padding: { top: 2, bottom: 2 }
      }).setOrigin(0, 0.5).setDepth(10);
      this.add.text(262, 54, 'PIXEL WOOD WORK', {
        fontFamily: PTS.FONT_PIXEL, fontSize: '10px', color: '#B88962'
      }).setOrigin(0, 0.5).setDepth(10);

      this.goldText = this.add.text(734, 46, '金币 500G', {
        fontFamily: PTS.FONT_CN, fontSize: '24px', fontStyle: 'bold',
        color: '#6E4B36', letterSpacing: 1, padding: { top: 2, bottom: 2 }
      }).setOrigin(0, 0.5).setDepth(10);

      this.add.text(52, 120, '购买后装饰会放入背包 · 在背包选择装饰点击「布置」即可摆放', {
        fontFamily: PTS.FONT_CN, fontSize: '13px', fontStyle: 'bold',
        color: '#8A6B4E', padding: { top: 2, bottom: 2 }
      }).setOrigin(0, 0.5).setDepth(10);

      const gCards = this.add.graphics().setDepth(4);
      PTS.DECOR_CATALOG.forEach(function (item, i) {
        const card = CARD_RECTS[i];
        PTS.PixelDrawing.pixelRect(gCards, card.x + 2, card.y + 3, card.w, card.h, PTS.COLORS.woodShadow, 0.2, 10);
        PTS.PixelDrawing.pixelRect(gCards, card.x, card.y, card.w, card.h, PTS.COLORS.woodDark, 1, 10);
        PTS.PixelDrawing.pixelRect(gCards, card.x + 4, card.y + 4, card.w - 8, card.h - 8, 0xFFF7E2, 1, 8);
        gCards.fillStyle(PTS.COLORS.wood, 0.22);
        gCards.fillRect(card.x + 18, card.y + card.h - 12, card.w - 36, 2);

        /* 图标底框 + 装饰图标（48×48） */
        PTS.PixelDrawing.pixelRect(gCards, card.x + 18, card.y + 22, 68, 68, PTS.COLORS.woodDark, 1, 8);
        PTS.PixelDrawing.pixelRect(gCards, card.x + 22, card.y + 26, 60, 60, 0xFBF1DC, 1, 6);
        PTS.DecorationSystem.drawIcon(gCards, item.id, card.x + 28, card.y + 32, 2);

        const base = card.x + 98;
        self.add.text(base, card.y + 27, item.name, {
          fontFamily: PTS.FONT_CN, fontSize: '20px', fontStyle: 'bold',
          color: '#5A3D2B', padding: { top: 2, bottom: 2 }
        }).setOrigin(0, 0.5).setDepth(10);

        self.add.text(base, card.y + 50, '价格 ' + item.price + 'G', {
          fontFamily: PTS.FONT_CN, fontSize: '15px', fontStyle: 'bold',
          color: '#C97F3E', padding: { top: 2, bottom: 2 }
        }).setOrigin(0, 0.5).setDepth(10);

        const owned = self.add.text(base, card.y + 70, '背包 0 · 已摆放 0', {
          fontFamily: PTS.FONT_CN, fontSize: '13px', fontStyle: 'bold',
          color: '#8A6B4E', padding: { top: 2, bottom: 2 }
        }).setOrigin(0, 0.5).setDepth(10);
        self.ownedTexts.push(owned);

        self.add.text(base, card.y + 89, item.desc, {
          fontFamily: PTS.FONT_CN, fontSize: '12px', color: '#8A6B4E',
          padding: { top: 2, bottom: 2 }
        }).setOrigin(0, 0.5).setDepth(10);

        const btn = {
          x: card.x + 302, y: card.y + 36, w: BUY_W, h: BUY_H,
          itemId: item.id, price: item.price
        };
        const label = self.add.text(btn.x + btn.w / 2, btn.y + btn.h / 2, '购买', {
          fontFamily: PTS.FONT_CN, fontSize: '18px', fontStyle: 'bold',
          color: '#4A2E20', padding: { top: 2, bottom: 2 }
        }).setOrigin(0.5).setDepth(10);
        self.buyBtns.push(btn);
        self.buyLabels.push(label);
      });

      this.add.text(36, 581, '金币不足或背包已满时无法购买 · 每次购买自动存档', {
        fontFamily: PTS.FONT_CN, fontSize: '13px', color: '#8A6B4E',
        padding: { top: 2, bottom: 2 }
      }).setOrigin(0, 0.5).setDepth(10);

      this.add.text(924, 581, 'Esc 返回农场', {
        fontFamily: PTS.FONT_CN, fontSize: '13px', color: '#8A6B4E',
        padding: { top: 2, bottom: 2 }
      }).setOrigin(1, 0.5).setDepth(10);

      this.backLabel = this.add.text(BACK_RECT.x + BACK_RECT.w / 2, BACK_RECT.y + BACK_RECT.h / 2, '返回农场', {
        fontFamily: PTS.FONT_CN, fontSize: '20px', fontStyle: 'bold',
        color: '#5A3D2B', padding: { top: 2, bottom: 2 }
      }).setOrigin(0.5).setDepth(10);
    }

    drawButton(g, rect, mode, hovered) {
      let face = PTS.COLORS.cream;
      let border = PTS.COLORS.woodDark;
      if (mode === 'primary') {
        face = hovered ? 0xF5BDB5 : PTS.COLORS.sakura;
        border = PTS.COLORS.woodDeep;
      } else if (mode === 'disabled') {
        face = 0xE4D8BE;
        border = 0xB7A58C;
      } else if (hovered) {
        face = PTS.COLORS.creamLight;
      }
      PTS.PixelDrawing.pixelRect(g, rect.x + 2, rect.y + 3, rect.w, rect.h, PTS.COLORS.woodShadow, 0.3, 6);
      PTS.PixelDrawing.pixelRect(g, rect.x, rect.y, rect.w, rect.h, border, 1, 6);
      PTS.PixelDrawing.pixelRect(g, rect.x + 3, rect.y + 3, rect.w - 6, rect.h - 6, face, 1, 4);
      if (mode !== 'disabled') {
        g.fillStyle(0xFFF7E2, 0.35);
        g.fillRect(rect.x + 7, rect.y + 5, rect.w - 14, 3);
      }
      if (hovered && mode !== 'disabled') {
        g.fillStyle(PTS.COLORS.woodDeep, 1);
        g.fillRect(rect.x + 10, rect.y + rect.h - 6, rect.w - 20, 2);
      }
    }

    countPlaced(itemId) {
      const placed = this.saveData.decorations && Array.isArray(this.saveData.decorations.placed)
        ? this.saveData.decorations.placed : [];
      let n = 0;
      for (let i = 0; i < placed.length; i++) {
        if (placed[i].itemId === itemId) n++;
      }
      return n;
    }

    refresh() {
      const gold = typeof this.saveData.gold === 'number' ? this.saveData.gold : 0;
      this.goldText.setText('金币 ' + gold + 'G');

      const hits = [];
      const g = this.gDynamic;
      g.clear();

      for (let i = 0; i < this.buyBtns.length; i++) {
        const btn = this.buyBtns[i];
        const canAfford = gold >= btn.price;
        const hitId = 'buy:' + btn.itemId;
        const hovered = this.hoveredHitId === hitId;
        this.drawButton(g, btn, canAfford ? 'primary' : 'disabled', hovered && canAfford);
        this.buyLabels[i].setColor(canAfford ? '#4A2E20' : '#A08C76');
        hits.push({ id: hitId, type: 'buy', itemId: btn.itemId, x: btn.x, y: btn.y, w: btn.w, h: btn.h });
      }

      const backHovered = this.hoveredHitId === 'back';
      this.drawButton(g, BACK_RECT, 'normal', backHovered);
      hits.push({ id: 'back', type: 'back', x: BACK_RECT.x, y: BACK_RECT.y, w: BACK_RECT.w, h: BACK_RECT.h });

      /* 同步“背包 / 已摆放”数量（购买或摆放后立即更新） */
      for (let i = 0; i < PTS.DECOR_CATALOG.length; i++) {
        const item = PTS.DECOR_CATALOG[i];
        const inBag = this.inventory ? this.inventory.countOf(item.id) : 0;
        const placed = this.countPlaced(item.id);
        this.ownedTexts[i].setText('背包 ' + inBag + ' · 已摆放 ' + placed);
        this.ownedTexts[i].setColor((inBag + placed) > 0 ? '#5E8F52' : '#8A6B4E');
      }

      this.hitRects = hits;
    }

    getHitAt(px, py) {
      for (let i = 0; i < this.hitRects.length; i++) {
        const r = this.hitRects[i];
        if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return r;
      }
      return null;
    }

    handlePointerMove(pointer) {
      if (this.transitioning) return;
      const hit = this.getHitAt(pointer.x, pointer.y);
      const id = hit ? hit.id : null;
      if (id !== this.hoveredHitId) {
        this.hoveredHitId = id;
        this.refresh();
        if (hit) PTS.AudioManager.playSfx('hover');
      }
    }

    handlePointerDown(pointer) {
      if (this.transitioning || this._settling) return;
      const hit = this.getHitAt(pointer.x, pointer.y);
      if (!hit) return;
      if (hit.type === 'back') {
        this.handleBack();
        return;
      }
      if (hit.type === 'buy') this.buyDecor(hit.itemId);
    }

    buyDecor(itemId) {
      if (this.transitioning || this._settling) return;
      const now = performance.now();
      if (this._lastHitId === itemId && now - this._lastHitAt < 160) return;
      this._lastHitId = itemId;
      this._lastHitAt = now;
      this._settling = true;
      try {
        const def = PTS.DecorationSystem.findDef(itemId);
        if (!def) return;
        const gold = typeof this.saveData.gold === 'number' ? this.saveData.gold : 0;
        if (gold < def.price) {
          PTS.AudioManager.playSfx('error');
          PTS.OverlayUI.showToast('金币不足！需要 ' + def.price + 'G，当前只有 ' + gold + 'G', 1800);
          return;
        }
        if (!this.inventory.canAdd(itemId, 1)) {
          PTS.AudioManager.playSfx('error');
          PTS.OverlayUI.showToast('背包已满（' + this.inventory.capacity + ' 格），无法放入新装饰', 1800);
          return;
        }
        this.saveData.gold = gold - def.price;
        this.inventory.addItem(itemId, 1);
        PTS.SaveSystem.saveGame(this.saveData);
        PTS.AudioManager.playSfx('click');
        PTS.OverlayUI.showToast('购买了「' + def.name + '」，已放入背包（背包 ×' + this.inventory.countOf(itemId) + '）', 1900);
        this.refresh();
      } finally {
        this._settling = false;
      }
    }

    handleBack() {
      if (this.transitioning) return;
      this.transitioning = true;
      PTS.SaveSystem.saveGame(this.saveData);
      PTS.AudioManager.playSfx('click');
      this.cameras.main.fadeOut(220, 244, 233, 202);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start('FarmScene', { save: this.saveData });
      });
    }

    onShutdown() {
      if (this.input) {
        this.input.off('pointermove', this.handlePointerMove, this);
        this.input.off('pointerdown', this.handlePointerDown, this);
      }
      this.hitRects = [];
      this.buyBtns = [];
      this.buyLabels = [];
      this.ownedTexts = [];
      this.goldText = null;
      this.backLabel = null;
      this.gDynamic = null;
      this.inventory = null;
    }
  }

  DecorationShopScene.CARD_RECTS = CARD_RECTS;
  DecorationShopScene.BACK_RECT = BACK_RECT;
  PTS.DecorationShopScene = DecorationShopScene;
})();
