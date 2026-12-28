/* ==========================================================================
   角色选择场景 CharacterSelectScene
   - 男女角色卡片选择：点击卡片 /「切换角色」按钮 / 键盘 A·D 或 ←·→ 切换
   - 选中角色播放四方向行走动画轮播（展示下/左/右/上四方向行走动画）
   - 确认后写入 LocalStorage 存档（selectedCharacter），并进入农场 FarmScene 加载对应角色
   - 支持 Esc /「返回主菜单」返回
   ========================================================================== */

(function () {
  const C = PTS.COLORS;
  const PD = PTS.PixelDrawing;

  const W = PTS.GAME_WIDTH;
  const H = PTS.GAME_HEIGHT;
  const HORIZON = 344;

  /* 角色卡片配置：cx 为卡片中心 x，卡片统一 y=336、尺寸 280×336 */
  const CARD_Y = 336;
  const CARD_W = 280;
  const CARD_H = 336;
  const PREVIEW_Y = 312;
  const PREVIEW_SCALE = 4;

  const SHOWCASE_DIRS = ['down', 'left', 'right', 'up'];
  const SHOWCASE_INTERVAL = 1300;

  const CHARACTERS = [
    {
      gender: 'female',
      cx: 250,
      name: '女角色',
      desc1: '米色背带裤 · 白衬衫',
      desc2: '草帽 · 小背包'
    },
    {
      gender: 'male',
      cx: 710,
      name: '男角色',
      desc1: '浅绿色衬衫 · 棕色长裤',
      desc2: '草帽 · 小背包'
    }
  ];

  class CharacterSelectScene extends Phaser.Scene {
    constructor() {
      super({ key: 'CharacterSelectScene' });
      this.cards = [];
      this.selected = 'female';
      this.resumedSave = null;
      this.fresh = false;
      this.transitioning = false;
      this.showcaseIndex = 0;
      this.showcaseTimer = 0;
    }

    init(data) {
      this.fresh = !!(data && data.fresh);
      this.resumedSave = !this.fresh && data && data.resumedSave ? data.resumedSave : null;
    }

    create() {
      this.transitioning = false;
      this.cards = [];
      this.showcaseIndex = 0;
      this.showcaseTimer = 0;

      /* 初始选中：新游戏默认女角色；读档继续时优先沿用存档 / 上次选择的角色 */
      const savedChar = this.resumedSave && this.resumedSave.selectedCharacter;
      const lastChar = this.fresh
        ? 'female'
        : (savedChar || PTS.selectedCharacter || (PTS.SaveSystem.load() || {}).selectedCharacter);
      this.selected = lastChar === 'male' ? 'male' : 'female';
      PTS.selectedCharacter = this.selected;

      this.cameras.main.setBackgroundColor('#83b9d2');
      this.cameras.main.fadeIn(300, 244, 233, 202);

      this.drawBackdrop();
      this.createTitle();
      this.createCards();
      this.createControls();
      this.setupKeyboard();

      this.events.once('shutdown', this.onShutdown, this);
    }

    /* ------------------------------ 像素背景 ------------------------------ */
    drawBackdrop() {
      const g = this.add.graphics().setDepth(0);

      /* 天空色带 */
      g.fillStyle(C.skyDark, 1);
      g.fillRect(0, 0, W, 76);
      g.fillStyle(C.sky, 1);
      g.fillRect(0, 76, W, 120);
      g.fillStyle(0x93c5d9, 1);
      g.fillRect(0, 196, W, 72);
      g.fillStyle(C.skyLight, 1);
      g.fillRect(0, 268, W, HORIZON - 268);

      /* 像素太阳 */
      PD.pixelCircle(g, 136, 92, 44, 4, 0xfff3cf, 0.22);
      PD.pixelCircle(g, 136, 92, 32, 4, 0xfbf0cc, 0.5);
      PD.pixelCircle(g, 136, 92, 22, 4, 0xfdf3d2, 1);

      /* 远山与缓坡 */
      PD.hillBand(g, W, HORIZON, H, 50, 0.0072, 2.2, C.sprout, 8);
      PD.hillBand(g, W, HORIZON, H, 32, 0.0102, 0.4, 0x9fcb87, 8);

      /* 草地 */
      g.fillStyle(C.grass, 1);
      g.fillRect(0, HORIZON, W, H - HORIZON);
      g.fillStyle(C.grassPale, 1);
      g.fillRect(0, HORIZON, W, 10);
      g.fillStyle(C.sprout, 0.35);
      g.fillRect(0, HORIZON + 10, W, 8);
      PD.pixelRect(g, 180, 470, 600, 130, C.sprout, 0.14, 16);

      /* 小草簇 */
      const rand = PD.mulberry32(51520);
      g.fillStyle(C.grassDark, 0.9);
      for (let i = 0; i < 60; i++) {
        const x = Math.round(rand() * (W - 10)) + 2;
        const y = Math.round(360 + rand() * (H - 376));
        g.fillRect(x, y, 2, 5);
        g.fillRect(x + 4, y + 2, 2, 4);
        g.fillRect(x - 3, y + 3, 2, 3);
      }
      g.fillStyle(C.sprout, 0.85);
      for (let i = 0; i < 36; i++) {
        const x = Math.round(rand() * (W - 6)) + 2;
        const y = Math.round(364 + rand() * (H - 380));
        g.fillRect(x, y, 2, 4);
        g.fillRect(x + 3, y + 2, 2, 3);
      }

      /* 两侧树木与灌木 */
      PD.drawTree(g, 58, 530, 20, 104, 58, 4);
      PD.drawTree(g, 910, 536, 22, 112, 62, 4);
      PD.drawBush(g, 132, 594, 20, 4);
      PD.drawBush(g, 842, 596, 20, 4);

      /* 花朵 */
      const flowers = [
        [200, 604, C.sakura], [232, 620, C.cream], [262, 598, C.sky],
        [700, 606, C.sakura], [732, 620, C.cream], [764, 598, C.sky],
        [30, 626, C.cream], [936, 630, C.sakura]
      ];
      for (let i = 0; i < flowers.length; i++) {
        const f = flowers[i];
        const center = f[2] === C.cream ? C.wood : C.creamLight;
        PD.drawFlower(g, f[0], f[1], f[2], center);
      }
    }

    createTitle() {
      const title = this.add.text(480, 76, '选择你的角色', {
        fontFamily: PTS.FONT_CN,
        fontSize: '56px',
        fontStyle: 'bold',
        color: '#F7EDD2',
        stroke: '#7A5238',
        strokeThickness: 11,
        letterSpacing: 6,
        padding: { left: 16, right: 16, top: 12, bottom: 12 }
      }).setOrigin(0.5).setDepth(10);
      title.setShadow(0, 6, '#4E3626', 0, true, true);

      this.add.text(480, 130, 'CHOOSE YOUR CHARACTER', {
        fontFamily: PTS.FONT_PIXEL,
        fontSize: '13px',
        color: '#FFF6DF',
        stroke: '#7A5238',
        strokeThickness: 6,
        letterSpacing: 3,
        padding: { left: 8, right: 8, top: 6, bottom: 6 }
      }).setOrigin(0.5).setDepth(10);
    }

    /* ------------------------------ 角色卡片 ------------------------------ */
    createCards() {
      PTS.Player.ensureTextures(this);
      PTS.Player.ensureAnims(this);

      for (let i = 0; i < CHARACTERS.length; i++) {
        const info = CHARACTERS[i];
        const g = this.add.graphics().setDepth(5);
        const texKey = PTS.Player.TEXTURE_KEYS[info.gender];

        const title = this.add.text(info.cx, 210, info.name, {
          fontFamily: PTS.FONT_CN,
          fontSize: '26px',
          fontStyle: 'bold',
          color: '#6E4B36',
          letterSpacing: 4
        }).setOrigin(0.5).setDepth(12);

        const desc1 = this.add.text(info.cx, 444, info.desc1, {
          fontFamily: PTS.FONT_CN,
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#8A5F42',
          letterSpacing: 1
        }).setOrigin(0.5).setDepth(12);

        const desc2 = this.add.text(info.cx, 468, info.desc2, {
          fontFamily: PTS.FONT_CN,
          fontSize: '16px',
          color: '#8A5F42',
          letterSpacing: 1
        }).setOrigin(0.5).setDepth(12);

        const sprite = this.add
          .sprite(info.cx, PREVIEW_Y, texKey, 'down-0')
          .setOrigin(0.5, 0.5)
          .setScale(PREVIEW_SCALE)
          .setDepth(12);

        const zone = this.add.zone(info.cx, CARD_Y, CARD_W, CARD_H).setOrigin(0.5).setInteractive({ useHandCursor: true });
        zone.setDepth(20);

        const card = {
          gender: info.gender,
          cx: info.cx,
          g: g,
          title: title,
          desc1: desc1,
          desc2: desc2,
          sprite: sprite,
          zone: zone,
          hovered: false,
          showcaseDir: 'down'
        };
        this.cards.push(card);

        zone.on('pointerover', () => {
          if (card.hovered) return;
          card.hovered = true;
          this.refreshCards();
          if (this.selected !== card.gender) {
            PTS.AudioManager.unlock();
            PTS.AudioManager.playSfx('hover');
          }
        });
        zone.on('pointerout', () => {
          card.hovered = false;
          this.refreshCards();
        });
        zone.on('pointerup', () => this.selectCharacter(info.gender));
      }

      this.refreshCards();
    }

    /* 刷新卡片外观与预览动画 */
    refreshCards() {
      for (let i = 0; i < this.cards.length; i++) {
        const card = this.cards[i];
        const selected = this.selected === card.gender;
        const g = card.g;
        const cx = card.cx;
        const left = cx - CARD_W / 2;
        const top = CARD_Y - CARD_H / 2;

        g.clear();

        /* 底部投影 */
        PD.pixelRect(g, left + 8, top + 10, CARD_W, CARD_H, C.woodShadow, 0.28, 10);
        /* 外框：选中时深木色 */
        PD.pixelRect(g, left, top, CARD_W, CARD_H, selected ? C.woodDeep : C.woodDark, 1, 10);
        /* 中层框：选中樱花粉 / 悬停木棕亮色 / 默认木棕 */
        PD.pixelRect(g, left + 5, top + 5, CARD_W - 10, CARD_H - 10, selected ? C.sakura : (card.hovered ? C.woodLight : C.wood), 1, 7);
        /* 内面 */
        PD.pixelRect(g, left + 9, top + 9, CARD_W - 18, CARD_H - 18, selected ? C.creamLight : C.cream, 1, 6);
        /* 顶部装饰条 */
        g.fillStyle(selected ? C.sakura : C.sprout, 1);
        g.fillRect(left + 26, top + 18, CARD_W - 52, 5);
        /* 底部装饰条 */
        g.fillStyle(selected ? C.sakura : C.creamShade, 1);
        g.fillRect(left + 40, top + CARD_H - 24, CARD_W - 80, 3);

        /* 选中标记：标题左侧樱花粉像素菱形 */
        if (selected) {
          const dx = cx - 64;
          const dy = 210;
          g.fillStyle(C.sakura, 1);
          g.fillRect(dx - 2, dy - 6, 4, 12);
          g.fillRect(dx - 5, dy - 3, 10, 6);
          g.fillStyle(C.creamLight, 1);
          g.fillRect(dx - 1, dy - 2, 2, 4);
        }

        card.title.setColor(selected ? '#5A3E2E' : '#6E4B36');
        card.desc1.setColor(selected ? '#6E4B36' : '#8A5F42');
        card.desc2.setColor(selected ? '#6E4B36' : '#8A5F42');

        /* 预览：选中角色播放四方向行走轮播；未选中显示站立帧 */
        if (selected) {
          card.sprite.setAlpha(1);
          card.sprite.play('pts-walk-' + card.gender + '-' + card.showcaseDir, true);
        } else {
          card.sprite.anims.stop();
          card.sprite.setAlpha(0.88);
          card.sprite.setTexture(PTS.Player.TEXTURE_KEYS[card.gender], 'down-0');
        }
      }
    }

    /* ------------------------------ 切换 / 确认控件 ------------------------------ */
    createControls() {
      /* 中间「切换角色」按钮 */
      this.switchButton = new PTS.PixelButton(this, 480, CARD_Y, 172, 50, '切换角色', () => this.toggleSelection(), {
        fontSize: 20,
        depth: 20
      });

      this.add.text(480, CARD_Y + 52, 'A / D 或 ← → 切换', {
        fontFamily: PTS.FONT_CN,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#6E4B36',
        stroke: '#F4E9CA',
        strokeThickness: 4,
        padding: { left: 6, right: 6, top: 4, bottom: 4 }
      }).setOrigin(0.5).setDepth(10);

      /* 底部确认按钮 */
      this.confirmButton = new PTS.PixelButton(this, 480, 578, 260, 56, '确认选择', () => this.confirmSelection(), {
        fontSize: 24,
        depth: 20
      });

      /* 左上返回按钮 */
      this.backButton = new PTS.PixelButton(this, 104, 48, 176, 44, '返回主菜单', () => this.handleBack(), {
        fontSize: 17,
        depth: 20
      });

      /* 操作提示 */
      this.add.text(480, 536, 'Enter 确认 · Esc 返回', {
        fontFamily: PTS.FONT_CN,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#6E4B36',
        stroke: '#F4E9CA',
        strokeThickness: 4,
        padding: { left: 6, right: 6, top: 4, bottom: 4 }
      }).setOrigin(0.5).setDepth(10);
    }

    setupKeyboard() {
      if (!this.input.keyboard) return;
      const kb = this.input.keyboard;
      kb.on('keydown-A', () => this.toggleSelection());
      kb.on('keydown-D', () => this.toggleSelection());
      kb.on('keydown-LEFT', () => this.toggleSelection());
      kb.on('keydown-RIGHT', () => this.toggleSelection());
      kb.on('keydown-ENTER', () => {
        if (!this.transitioning && !PTS.OverlayUI.isOpen() && this.confirmButton) this.confirmButton.activate();
      });
      kb.on('keydown-SPACE', () => {
        if (!this.transitioning && !PTS.OverlayUI.isOpen() && this.confirmButton) this.confirmButton.activate();
      });
      kb.on('keydown-ESC', () => {
        if (!this.transitioning && !PTS.OverlayUI.isOpen() && this.backButton) this.backButton.activate();
      });
    }

    /* ------------------------------ 选择逻辑 ------------------------------ */
    resetShowcase() {
      this.showcaseIndex = 0;
      this.showcaseTimer = 0;
      for (let i = 0; i < this.cards.length; i++) {
        this.cards[i].showcaseDir = 'down';
      }
    }

    selectCharacter(gender) {
      if (this.transitioning) return;
      if (gender !== 'female' && gender !== 'male') return;
      PTS.AudioManager.unlock();
      PTS.AudioManager.playSfx('click');
      if (this.selected === gender) return;
      this.selected = gender;
      PTS.selectedCharacter = gender;
      this.resetShowcase();
      this.refreshCards();
    }

    toggleSelection() {
      if (this.transitioning || PTS.OverlayUI.isOpen()) return;
      const next = this.selected === 'female' ? 'male' : 'female';
      this.selected = next;
      PTS.selectedCharacter = next;
      PTS.AudioManager.unlock();
      PTS.AudioManager.playSfx('hover');
      this.resetShowcase();
      this.refreshCards();
    }

    /* 确认选择：新游戏创建全新存档（覆盖旧档）或读档沿用原进度，随后进入农场 */
    confirmSelection() {
      if (this.transitioning) return;
      PTS.AudioManager.unlock();
      let base;
      if (!this.fresh && this.resumedSave) {
        base = PTS.SaveSystem.normalize(Object.assign({}, this.resumedSave));
        base.selectedCharacter = this.selected;
      } else {
        base = PTS.SaveSystem.createNewGame();
        base.selectedCharacter = this.selected;
      }
      PTS.AudioManager.playSfx('click');
      const ok = PTS.SaveSystem.saveGame(base);
      PTS.loadedSave = base;
      PTS.selectedCharacter = this.selected;
      this.fadeToScene('FarmScene', base);
      return ok;
    }

    handleBack() {
      if (this.transitioning) return;
      this.fadeToScene('MenuScene');
    }

    fadeToScene(key, data) {
      if (this.transitioning) return;
      this.transitioning = true;
      this.cameras.main.fadeOut(240, 244, 233, 202);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start(key, data);
      });
    }

    /* 选中角色预览每 1.3 秒轮换一个方向（下 → 左 → 右 → 上） */
    update(time, delta) {
      if (this.transitioning || !this.cards.length) return;
      this.showcaseTimer += delta;
      if (this.showcaseTimer < SHOWCASE_INTERVAL) return;
      this.showcaseTimer = 0;
      this.showcaseIndex = (this.showcaseIndex + 1) % SHOWCASE_DIRS.length;
      const dir = SHOWCASE_DIRS[this.showcaseIndex];
      for (let i = 0; i < this.cards.length; i++) {
        const card = this.cards[i];
        if (card.gender === this.selected) {
          card.showcaseDir = dir;
          card.sprite.play('pts-walk-' + card.gender + '-' + dir, true);
        }
      }
    }

    onShutdown() {
      this.cards = [];
      this.switchButton = null;
      this.confirmButton = null;
      this.backButton = null;
    }
  }

  PTS.CharacterSelectScene = CharacterSelectScene;
})();
