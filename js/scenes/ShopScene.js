/* ==========================================================================
   商店场景 ShopScene
   - 购买种子（萝卜 10G / 草莓 20G / 玉米 15G / 鲜花 12G）
   - 出售农作物（萝卜 30G / 草莓 55G / 玉米 40G / 鲜花 25G）
   - 金币实时显示与更新；金币不足禁止购买；数量为 0 禁止出售
   - 每笔交易通过 EconomySystem（重入锁 + requestId 幂等 + 按钮节流）防止重复结算
   - 返回农场 / Esc 返回 FarmScene，保留日期 / 金币 / 背包 / 农场地块存档
   ========================================================================== */

(function () {
  const W = PTS.GAME_WIDTH;
  const H = PTS.GAME_HEIGHT;

  const CARD_RECTS = [
    { x: 36, y: 162, w: 432, h: 156 },
    { x: 492, y: 162, w: 432, h: 156 },
    { x: 36, y: 334, w: 432, h: 156 },
    { x: 492, y: 334, w: 432, h: 156 }
  ];

  class ShopScene extends Phaser.Scene {
    constructor() {
      super({ key: 'ShopScene' });
      this.saveData = null;
      this.inventory = null;
      this.economy = null;
      this.tab = 'buy';
      this.hitRects = [];
      this.displayCards = [];
      this.hoveredHitId = null;
      this.transitioning = false;
      this._settling = false;
      this._lastHitId = null;
      this._lastHitAt = 0;
      this.actionSeq = 0;
      this.goldText = null;
      this.cardTexts = [];
      this.tabTexts = null;
      this.backText = null;
      this.backRect = null;
      this.gDynamic = null;
    }

    init(data) {
      this.enterData = data || null;
      this.tab = 'buy';
      this.hitRects = [];
      this.displayCards = [];
      this.hoveredHitId = null;
      this.transitioning = false;
      this._settling = false;
      this._lastHitId = null;
      this._lastHitAt = 0;
      this.actionSeq = 0;
      this.cardTexts = [];
      this.tabTexts = null;
      this.backText = null;
      this.backRect = null;
    }

    create() {
      const save = (this.enterData && this.enterData.save)
        ? this.enterData.save
        : (PTS.SaveSystem.load() || PTS.SaveSystem.createNewGame());
      PTS.ensureSaveData(save);
      this.saveData = save;
      this.inventory = new PTS.InventorySystem(save);
      this.economy = new PTS.EconomySystem(save, this.inventory);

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

    /* ------------------------------ 静态背景 ------------------------------ */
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
      g.fillRect(0, 516, W, 124);
      g.fillStyle(PTS.COLORS.wood, 0.6);
      g.fillRect(0, 516, W, 4);
      g.fillStyle(0xB88962, 0.32);
      for (let x = 0; x < W; x += 80) {
        g.fillRect(x + 38, 522, 2, 118);
      }
      g.fillStyle(0xB88962, 0.22);
      g.fillRect(0, 578, W, 2);
    }

    /* ------------------------------ 静态文本 ------------------------------ */
    createTexts() {
      const self = this;

      /* 标题与副标题 */
      this.add.text(52, 46, '杂货商店', {
        fontFamily: PTS.FONT_CN, fontSize: '30px', fontStyle: 'bold',
        color: '#6E4B36', letterSpacing: 2, padding: { top: 2, bottom: 2 }
      }).setOrigin(0, 0.5).setDepth(10);
      this.add.text(216, 54, 'PIXEL TOWN SHOP', {
        fontFamily: PTS.FONT_PIXEL, fontSize: '10px', color: '#B88962'
      }).setOrigin(0, 0.5).setDepth(10);

      this.goldText = this.add.text(734, 46, '金币 500G', {
        fontFamily: PTS.FONT_CN, fontSize: '24px', fontStyle: 'bold',
        color: '#6E4B36', letterSpacing: 1, padding: { top: 2, bottom: 2 }
      }).setOrigin(0, 0.5).setDepth(10);

      /* 分类标签文字 */
      this.tabTexts = {
        buy: this.add.text(40 + 82, 102 + 21, '购买种子', {
          fontFamily: PTS.FONT_CN, fontSize: '18px', fontStyle: 'bold',
          color: '#5A3D2B', padding: { top: 2, bottom: 2 }
        }).setOrigin(0.5).setDepth(10),
        sell: this.add.text(214 + 90, 102 + 21, '出售农作物', {
          fontFamily: PTS.FONT_CN, fontSize: '18px', fontStyle: 'bold',
          color: '#5A3D2B', padding: { top: 2, bottom: 2 }
        }).setOrigin(0.5).setDepth(10)
      };

      /* 顶部说明 */
      this.add.text(420, 123, '购买种子会放入 20 格背包 · 每种作物价格与生长天数各不相同', {
        fontFamily: PTS.FONT_CN, fontSize: '14px', fontStyle: 'bold',
        color: '#8A6B4E', padding: { top: 2, bottom: 2 }
      }).setOrigin(0, 0.5).setDepth(10);

      /* 4 张商品卡片的文本池 */
      this.cardTexts = CARD_RECTS.map(function (card) {
        const title = self.add.text(card.x + 100, card.y + 24, '', {
          fontFamily: PTS.FONT_CN, fontSize: '22px', fontStyle: 'bold',
          color: '#5A3D2B', padding: { top: 2, bottom: 2 }
        }).setOrigin(0, 0).setDepth(10);
        const price = self.add.text(card.x + 100, card.y + 56, '', {
          fontFamily: PTS.FONT_CN, fontSize: '16px', fontStyle: 'bold',
          color: '#6E4B36', padding: { top: 2, bottom: 2 }
        }).setOrigin(0, 0).setDepth(10);
        const owned = self.add.text(card.x + 100, card.y + 80, '', {
          fontFamily: PTS.FONT_CN, fontSize: '15px', fontStyle: 'bold',
          color: '#8A6B4E', padding: { top: 2, bottom: 2 }
        }).setOrigin(0, 0).setDepth(10);
        const hint = self.add.text(card.x + 100, card.y + 104, '', {
          fontFamily: PTS.FONT_CN, fontSize: '13px', fontStyle: 'bold',
          color: '#A08C76', padding: { top: 2, bottom: 2 }
        }).setOrigin(0, 0).setDepth(10);
        const btn1 = self.add.text(card.x + 302 + 56, card.y + 34 + 19, '', {
          fontFamily: PTS.FONT_CN, fontSize: '15px', fontStyle: 'bold',
          color: '#5A3D2B', padding: { top: 2, bottom: 2 }
        }).setOrigin(0.5).setDepth(10);
        const btn2 = self.add.text(card.x + 302 + 56, card.y + 84 + 19, '', {
          fontFamily: PTS.FONT_CN, fontSize: '15px', fontStyle: 'bold',
          color: '#5A3D2B', padding: { top: 2, bottom: 2 }
        }).setOrigin(0.5).setDepth(10);
        return { title: title, price: price, owned: owned, hint: hint, btn1: btn1, btn2: btn2 };
      });

      /* 底部返回按钮文字与提示 */
      this.backText = this.add.text(374 + 106, 556 + 25, '返回农场', {
        fontFamily: PTS.FONT_CN, fontSize: '19px', fontStyle: 'bold',
        color: '#5A3D2B', padding: { top: 2, bottom: 2 }
      }).setOrigin(0.5).setDepth(10);
      this.add.text(40, 582, '金币不足时无法购买种子 · 数量为 0 时无法出售', {
        fontFamily: PTS.FONT_CN, fontSize: '14px', fontStyle: 'bold',
        color: '#8A6B4E', padding: { top: 2, bottom: 2 }
      }).setOrigin(0, 0.5).setDepth(10);
      this.add.text(920, 582, '每次交易立即结算并自动存档', {
        fontFamily: PTS.FONT_CN, fontSize: '14px', fontStyle: 'bold',
        color: '#8A6B4E', padding: { top: 2, bottom: 2 }
      }).setOrigin(1, 0.5).setDepth(10);
    }

    /* ------------------------------ 刷新界面数据与绘制 ------------------------------ */
    refresh() {
      const self = this;
      const inv = this.inventory;
      const gold = this.economy.getGold();
      this.goldText.setText('金币 ' + gold + 'G');

      const hits = [];
      hits.push({ id: 'tab:buy', kind: 'tab', tab: 'buy', x: 40, y: 102, w: 164, h: 42, enabled: true });
      hits.push({ id: 'tab:sell', kind: 'tab', tab: 'sell', x: 214, y: 102, w: 180, h: 42, enabled: true });
      const backRect = { id: 'back', kind: 'back', x: 374, y: 556, w: 212, h: 50, enabled: true };
      this.backRect = backRect;

      const cards = [];
      CARD_RECTS.forEach(function (card, i) {
        const cropId = PTS.CROP_ORDER[i];
        const crop = PTS.CROP_DATA[cropId];
        const texts = self.cardTexts[i];
        let itemId;
        let title;
        let priceText;
        let ownedText;
        let hintText;
        let label1;
        let label2;
        let enabled1;
        let enabled2;
        const btnX = card.x + 302;
        const btnW = 112;
        const btnH = 38;

        if (self.tab === 'buy') {
          itemId = PTS.seedItemId(cropId);
          const have = inv.countOf(itemId);
          title = crop.seedName;
          priceText = '价格 ' + crop.seedPrice + 'G / 个';
          ownedText = '背包已有：' + have + ' 个';
          hintText = '播种后 ' + crop.growDays + ' 天成熟';
          label1 = '购买 ×1';
          label2 = '购买 ×5';
          enabled1 = gold >= crop.seedPrice;
          enabled2 = gold >= crop.seedPrice * 5;
          const rect1 = {
            id: 'buy:' + cropId + ':1', kind: 'buy', cropId: cropId, qty: 1,
            x: btnX, y: card.y + 34, w: btnW, h: btnH, enabled: enabled1, primary: true
          };
          const rect2 = {
            id: 'buy:' + cropId + ':5', kind: 'buy', cropId: cropId, qty: 5,
            x: btnX, y: card.y + 84, w: btnW, h: btnH, enabled: enabled2, primary: false
          };
          hits.push(rect1, rect2);
          cards.push({ card: card, cropId: cropId, itemId: itemId, rect1: rect1, rect2: rect2, texts: texts });
        } else {
          itemId = cropId;
          const have = inv.countOf(cropId);
          title = crop.name;
          priceText = '售价 ' + crop.sellPrice + 'G / 个';
          ownedText = '持有：' + have + ' 个';
          hintText = '出售可获得 ' + crop.sellPrice + 'G / 个';
          label1 = '出售 ×1';
          label2 = '全部出售';
          enabled1 = have > 0;
          enabled2 = have > 0;
          const rect1 = {
            id: 'sell:' + cropId + ':1', kind: 'sell', cropId: cropId, qty: 1,
            x: btnX, y: card.y + 34, w: btnW, h: btnH, enabled: enabled1, primary: true
          };
          const rect2 = {
            id: 'sell:' + cropId + ':all', kind: 'sell', cropId: cropId, qty: 'all',
            x: btnX, y: card.y + 84, w: btnW, h: btnH, enabled: enabled2, primary: false
          };
          hits.push(rect1, rect2);
          cards.push({ card: card, cropId: cropId, itemId: itemId, rect1: rect1, rect2: rect2, texts: texts });
        }

        texts.title.setText(title);
        texts.price.setText(priceText);
        texts.owned.setText(ownedText);
        texts.hint.setText(hintText);
        texts.btn1.setText(label1);
        texts.btn2.setText(label2);
        texts.btn1.setColor(enabled1 ? '#5A3D2B' : '#A08C76');
        texts.btn2.setColor(enabled2 ? '#5A3D2B' : '#A08C76');
      });

      this.hitRects = hits;
      this.displayCards = cards;
      this.tabTexts.buy.setColor(this.tab === 'buy' ? '#4A2E20' : '#7A5B42');
      this.tabTexts.sell.setColor(this.tab === 'sell' ? '#4A2E20' : '#7A5B42');
      this.drawDynamic();
    }

    drawButton(g, rect, primary) {
      const hovered = this.hoveredHitId === rect.id;
      const disabled = !rect.enabled;
      let face;
      if (disabled) face = 0xE4D8BE;
      else if (primary) face = hovered ? 0xF7B6AE : PTS.COLORS.sakura;
      else face = hovered ? 0xFFF7E2 : PTS.COLORS.cream;
      const border = disabled ? 0xB7A58C : PTS.COLORS.woodDark;
      PTS.PixelDrawing.pixelRect(g, rect.x + 2, rect.y + 3, rect.w, rect.h, PTS.COLORS.woodShadow, disabled ? 0.15 : 0.32, 6);
      PTS.PixelDrawing.pixelRect(g, rect.x, rect.y, rect.w, rect.h, border, 1, 6);
      PTS.PixelDrawing.pixelRect(g, rect.x + 3, rect.y + 3, rect.w - 6, rect.h - 6, face, 1, 4);
      if (!disabled && (hovered || primary)) {
        g.fillStyle(0xFFF7E2, hovered ? 0.6 : 0.35);
        g.fillRect(rect.x + 7, rect.y + 5, rect.w - 14, 3);
      }
    }

    drawDynamic() {
      const self = this;
      const g = this.gDynamic;
      g.clear();

      /* 分类标签页 */
      const tabRects = this.hitRects.filter(function (r) { return r.kind === 'tab'; });
      tabRects.forEach(function (r) {
        const selected = self.tab === r.tab;
        const hovered = self.hoveredHitId === r.id;
        const face = selected ? PTS.COLORS.sakura : (hovered ? 0xFFF7E2 : PTS.COLORS.cream);
        const border = selected ? PTS.COLORS.woodDeep : PTS.COLORS.woodDark;
        PTS.PixelDrawing.pixelRect(g, r.x + 2, r.y + 3, r.w, r.h, PTS.COLORS.woodShadow, 0.28, 6);
        PTS.PixelDrawing.pixelRect(g, r.x, r.y, r.w, r.h, border, 1, 6);
        PTS.PixelDrawing.pixelRect(g, r.x + 3, r.y + 3, r.w - 6, r.h - 6, face, 1, 4);
        if (selected) {
          g.fillStyle(PTS.COLORS.woodDeep, 1);
          g.fillRect(r.x + 10, r.y + r.h - 6, r.w - 20, 2);
        }
      });

      /* 商品卡片 */
      this.displayCards.forEach(function (entry) {
        const c = entry.card;
        PTS.PixelDrawing.pixelRect(g, c.x + 3, c.y + 4, c.w, c.h, PTS.COLORS.woodShadow, 0.25, 10);
        PTS.PixelDrawing.pixelRect(g, c.x, c.y, c.w, c.h, PTS.COLORS.woodDark, 1, 10);
        PTS.PixelDrawing.pixelRect(g, c.x + 4, c.y + 4, c.w - 8, c.h - 8, 0xFFF7E2, 1, 8);
        /* 图标框 */
        PTS.PixelDrawing.pixelRect(g, c.x + 18, c.y + 42, 68, 68, PTS.COLORS.woodDark, 1, 8);
        PTS.PixelDrawing.pixelRect(g, c.x + 22, c.y + 46, 60, 60, PTS.COLORS.cream, 1, 6);
        PTS.InventorySystem.drawIcon(g, entry.itemId, c.x + 28, c.y + 52, 2);
        /* 底部装饰线 */
        g.fillStyle(PTS.COLORS.wood, 0.22);
        g.fillRect(c.x + 100, c.y + 132, c.w - 122, 2);
        /* 按钮 */
        self.drawButton(g, entry.rect1, true);
        self.drawButton(g, entry.rect2, false);
      });

      /* 返回按钮 */
      if (this.backRect) this.drawButton(g, this.backRect, false);
    }

    /* ------------------------------ 指针交互 ------------------------------ */
    getHitAt(px, py) {
      for (let i = 0; i < this.hitRects.length; i++) {
        const r = this.hitRects[i];
        if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return r;
      }
      if (this.backRect && px >= this.backRect.x && px <= this.backRect.x + this.backRect.w &&
        py >= this.backRect.y && py <= this.backRect.y + this.backRect.h) {
        return this.backRect;
      }
      return null;
    }

    handlePointerMove(pointer) {
      const hit = this.getHitAt(pointer.x, pointer.y);
      const id = hit ? hit.id : null;
      if (id !== this.hoveredHitId) {
        this.hoveredHitId = id;
        this.drawDynamic();
      }
    }

    handlePointerDown(pointer) {
      if (this.transitioning) return;
      const hit = this.getHitAt(pointer.x, pointer.y);
      if (!hit) return;
      this.handleHit(hit);
    }

    handleHit(hit) {
      if (this.transitioning || this._settling) return;

      if (hit.kind === 'tab') {
        if (this.tab !== hit.tab) {
          this.tab = hit.tab;
          this.hoveredHitId = null;
          PTS.AudioManager.playSfx('click');
          this.refresh();
        }
        return;
      }
      if (hit.kind === 'back') {
        this.handleBack();
        return;
      }

      /* 防止误触连点重复结算：同一按钮 160ms 内只结算一次 */
      const now = (window.performance && performance.now) ? performance.now() : Date.now();
      if (this._lastHitId === hit.id && now - this._lastHitAt < 160) return;
      this._lastHitId = hit.id;
      this._lastHitAt = now;

      this._settling = true;
      try {
        const requestId = 'shop-' + this.tab + '-' + hit.cropId + '-' + hit.qty + '-' + (++this.actionSeq);
        let result;
        if (hit.kind === 'buy') {
          result = this.economy.buySeed(hit.cropId, hit.qty, requestId);
        } else if (hit.kind === 'sell') {
          const have = this.inventory.countOf(hit.cropId);
          const qty = hit.qty === 'all' ? Math.max(1, have) : hit.qty;
          result = this.economy.sellCrop(hit.cropId, qty, requestId);
        } else {
          return;
        }

        if (result.ok) {
          PTS.SaveSystem.saveGame(this.saveData);
          PTS.AudioManager.playSfx(hit.kind === 'buy' ? 'click' : 'harvest');
          PTS.OverlayUI.showToast(result.message, 1650);
        } else {
          PTS.AudioManager.playSfx('error');
          PTS.OverlayUI.showToast(result.message, 1800);
        }
        /* 数量与金币变化后立即刷新金币、持有数量、按钮可用状态 */
        this.refresh();
      } finally {
        this._settling = false;
      }
    }

    handleBack() {
      if (this.transitioning) return;
      this.transitioning = true;
      this.cameras.main.fadeOut(200, 244, 233, 202);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start('FarmScene', { save: this.saveData });
      });
    }

    onShutdown() {
      if (this.input) {
        this.input.off('pointermove', this.handlePointerMove, this);
        this.input.off('pointerdown', this.handlePointerDown, this);
      }
      this.goldText = null;
      this.cardTexts = [];
      this.tabTexts = null;
      this.backText = null;
      this.hitRects = [];
      this.displayCards = [];
      this.gDynamic = null;
    }
  }

  PTS.ShopScene = ShopScene;
})();
