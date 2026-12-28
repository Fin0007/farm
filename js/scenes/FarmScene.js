/* ==========================================================================
   农场场景 FarmScene
   - 使用 FarmMap.js（20×16 格 × 32px = 640×512）网格地图：地形层 / 碰撞层分离
   - 接入 CropSystem.js / FarmPlot.js / CropData.js：开垦、选种播种、浇水、睡觉、收获
   - 主相机缩放 2 倍并平滑跟随玩家，限制在地图边界内；独立 UI 相机渲染 HUD 与工具栏
   - 玩家加载存档中的角色；与树木、房屋、池塘、栅栏碰撞；受地图活动边界限制
   - 每次农事操作自动存档（日期 / 背包 / 每块土地状态）；Esc 返回主菜单
   ========================================================================== */

(function () {
  const W = PTS.GAME_WIDTH;
  const H = PTS.GAME_HEIGHT;

  /* 主相机缩放：2 倍像素整倍缩放，画面清晰且相机可在 640×512 地图内跟随滚动 */
  const CAMERA_ZOOM = 2;
  /* 出生点：农舍门前小路（col 3 中心 x=112，农舍下方 row 5） */
  const SPAWN = { x: 112, y: 180 };

  /* 背包界面布局（UI 相机坐标） */
  const BAG_TABS = [
    { id: 'all', label: '全部', x: 138 },
    { id: 'tool', label: '工具', x: 234 },
    { id: 'seed', label: '种子', x: 330 },
    { id: 'crop', label: '农作物', x: 426 },
    { id: 'decor', label: '装饰', x: 522 }
  ];
  const BAG_TAB_Y = 116;
  const BAG_TAB_W = 88;
  const BAG_TAB_H = 34;
  const BAG_GRID_X = 138;
  const BAG_GRID_Y = 168;
  const BAG_SLOT_SIZE = 66;
  const BAG_SLOT_STEP = 74;
  const BAG_USE_RECT = { x: 540, y: 392, w: 124, h: 46 };
  const BAG_CLOSE_RECT = { x: 686, y: 392, w: 124, h: 46 };
  /* 背包顶部「布置模式」入口按钮 */
  const BAG_DECO_MODE_RECT = { x: 548, y: 73, w: 132, h: 32 };

  /* 右上角 HUD 手动保存按钮（位于操作提示面板右侧） */
  const SAVE_BTN_RECT = { x: 852, y: 22, w: 84, h: 28 };

  /* 布置模式底部控制栏（UI 相机坐标） */
  const PLACE_BTN_MOVE = { x: 532, y: 582, w: 120, h: 44 };
  const PLACE_BTN_REMOVE = { x: 658, y: 582, w: 120, h: 44 };
  const PLACE_BTN_EXIT = { x: 784, y: 582, w: 140, h: 44 };

  /* 小林收购订单面板布局（UI 相机坐标） */
  const QUEST_PANEL = { x: 70, y: 56, w: 820, h: 496 };
  const QUEST_CARDS = [
    { x: 104, y: 150, w: 752, h: 154 },
    { x: 104, y: 318, w: 752, h: 154 }
  ];
  const QUEST_DELIVER = { dx: 584, dy: 50, w: 144, h: 46 };
  const QUEST_CLOSE_RECT = { x: 720, y: 486, w: 136, h: 44 };

  class FarmScene extends Phaser.Scene {
    constructor() {
      super({ key: 'FarmScene' });
      this.map = null;
      this.crops = null;
      this.inventory = null;
      this.economy = null;
      this.backpack = null;
      this.quests = null;
      this.questPanel = null;
      this.decorations = null;
      this.placementUI = null;
      this.dialogue = null;
      this.npcs = [];
      this.nearbyNpc = null;
      this.cat = null;
      this.nearbyCat = false;
      this.catHome = { x: 358, y: 363 };
      this._questSettling = false;
      this._questSeq = 0;
      this._lastQuestHit = null;
      this._lastQuestAt = 0;
      this.player = null;
      this.uiCamera = null;
      this.worldObjects = [];
      this.hudObjects = [];
      this.zzz = null;
      this.enterData = null;
      this.transitioning = false;
      this.sleeping = false;

      /* 工具栏状态 */
      this.activeTool = 'hoe';
      this.selectedSeed = 'radish';
      this.toolbarButtons = [];
      this.toolbarBg = null;
      this.dayText = null;
      this.goldText = null;
      this.weatherG = null;
      this.statusText = null;
      this.time = null;
      this.saveBtn = null;
      this._beforeUnloadHandler = null;
    }

    init(data) {
      this.enterData = data || null;
      this.transitioning = false;
      this.sleeping = false;
      this.activeTool = 'hoe';
      this.selectedSeed = 'radish';
      this.toolbarButtons = [];
      this.backpack = null;
      this.questPanel = null;
      this.decorations = null;
      this.placementUI = null;
      this.dialogue = null;
      this.npcs = [];
      this.nearbyNpc = null;
      this.cat = null;
      this.nearbyCat = false;
      this.catHome = { x: 358, y: 363 };
      this._questSettling = false;
      this._questSeq = 0;
      this._lastQuestHit = null;
      this._lastQuestAt = 0;
      this.dayText = null;
      this.goldText = null;
      this.weatherG = null;
      this.saveBtn = null;
    }

    create() {
      this.worldObjects = [];
      this.hudObjects = [];

      /* 存档数据：优先场景传入（兼容直接传存档对象或 { save } 包装），其次本地存档 */
      const incoming = this.enterData && this.enterData.save ? this.enterData.save : this.enterData;
      const save = incoming || PTS.SaveSystem.load() || PTS.SaveSystem.createNewGame();
      PTS.SaveSystem.normalize(save);
      this.saveData = save;
      /* 时间系统：日期 / 季节 / 星期 / 天气（与 save.time、save.day 同步） */
      this.time = new PTS.TimeSystem(save);
      /* 背包系统（20 格）、金币经济系统（初始 500G）与订单系统，共享同一份存档对象 */
      this.inventory = new PTS.InventorySystem(save);
      this.economy = new PTS.EconomySystem(save, this.inventory);
      this.quests = new PTS.QuestSystem(save, this.inventory, this.economy);
      PTS.loadedSave = save;
      const gender = save.selectedCharacter === 'male' ? 'male' : 'female';
      this.characterGender = gender;

      this.cameras.main.setBackgroundColor('#8fbf78');
      this.cameras.main.fadeIn(300, 244, 233, 202);

      /* -------------------- 地图：网格数据 + 分层像素渲染 -------------------- */
      this.map = new PTS.FarmMap();
      const mapObjects = this.map.render(this);
      for (let i = 0; i < mapObjects.length; i++) {
        this.worldObjects.push(mapObjects[i]);
      }

      /* -------------------- 农作物系统：逻辑层 + 土地/作物渲染层 -------------------- */
      this.crops = new PTS.CropSystem(this, this.map, this.saveData, this.inventory);
      const cropObjects = this.crops.getRenderObjects();
      for (let i = 0; i < cropObjects.length; i++) {
        this.worldObjects.push(cropObjects[i]);
      }

      /* -------------------- 农场装饰系统：读取已摆放装饰 + 渲染层 -------------------- */
      this.decorations = new PTS.DecorationSystem(this, this.map, save, this.inventory, {
        crops: this.crops,
        onChange: () => {
          this.persist();
          this.refreshCollisions();
          this.refreshToolbar();
          if (this.placementUI) this.refreshPlacementUI();
          if (this.backpack && this.backpack.open) this.refreshBackpack();
        }
      });
      const decoObjects = this.decorations.getRenderObjects();
      for (let i = 0; i < decoObjects.length; i++) {
        this.worldObjects.push(decoObjects[i]);
      }
      const decoRects = this.decorations.getSolidRects();

      /* 猫咪休息区 Zzz 小动画 */
      this.createCatZzz();

      /* -------------------- 小镇 NPC（森野婆婆 / 小林 / 阿澈） -------------------- */
      this.createNpcs();
      const npcRects = this.npcs.map(function (npc) { return npc.getSolidRect(); });

      /* -------------------- 玩家角色（与树木、房屋、NPC、已摆放装饰碰撞） -------------------- */
      this.player = new PTS.Player(this, SPAWN.x, SPAWN.y, gender, {
        obstacles: this.map.getSolidRects().concat(npcRects).concat(decoRects),
        bounds: this.map.getPlayBounds(),
        depth: 10
      });
      this.worldObjects.push(this.player);
      this.restorePlayerFromSave();

      /* -------------------- 橘猫「小橘」：跟随 / 互动 / 猫垫休息 -------------------- */
      this.createCat();

      /* -------------------- 主相机：跟随玩家 + 地图边界 -------------------- */
      const cam = this.cameras.main;
      cam.setBounds(0, 0, this.map.width, this.map.height);
      cam.setZoom(CAMERA_ZOOM);
      cam.startFollow(this.player, true, 0.12, 0.12);
      cam.setRoundPixels(true);

      /* -------------------- UI 相机：HUD 固定在屏幕层 -------------------- */
      this.uiCamera = this.cameras.add(0, 0, W, H);
      this.uiCamera.setName('uiCamera');
      this.uiCamera.setScroll(0, 0);

      this.createHud(gender);
      this.createToolbar();
      this.createBackpackUI();
      this.createQuestUI();
      this.createPlacementUI();
      this.dialogue = new PTS.DialogueSystem(this, {
        onOpen: () => this.setToolbarVisible(false),
        onClose: () => this.setToolbarVisible(true)
      });

      /* 隔离两层渲染：主相机不渲染 HUD，UI 相机不渲染世界 */
      cam.ignore(this.hudObjects);
      this.uiCamera.ignore(this.worldObjects);

      /* -------------------- 鼠标 / 触摸 / 键盘交互：土地、工具栏、NPC 对话 -------------------- */
      this.input.on('pointermove', this.handlePointerMove, this);
      this.input.on('pointerdown', this.handlePointerDown, this);

      if (this.input.keyboard) {
        this.input.keyboard.on('keydown-ESC', () => this.handleBack());
        this.input.keyboard.on('keydown-B', () => this.toggleBackpack());
        this.input.keyboard.on('keydown-E', () => this.handleInteractKey());
        this.input.keyboard.on('keydown-SPACE', () => this.handleSpaceKey());
      }

      this.events.once('shutdown', this.onShutdown, this);

      /* 刷新 / 关闭页面前自动保存当前进度（包含玩家位置） */
      this._beforeUnloadHandler = () => {
        if (this.saveData) this.persist();
      };
      window.addEventListener('beforeunload', this._beforeUnloadHandler);
    }

    /* 读档恢复玩家位置与朝向；若位置非法或与障碍重叠则回到出生点 */
    restorePlayerFromSave() {
      if (!this.player || !this.saveData) return;
      const p = this.saveData.player || {};
      const facing = ['down', 'left', 'right', 'up'].indexOf(p.facing) !== -1 ? p.facing : 'down';
      if (typeof p.x === 'number' && isFinite(p.x) && typeof p.y === 'number' && isFinite(p.y)) {
        if (!this.player.collidesAt(p.x, p.y)) {
          this.player.setPosition(p.x, p.y);
        }
      }
      this.player.facing = facing;
      this.player.setTexture(this.player.textureKey, facing + '-0');
    }

    /* 创建橘猫实体：读档恢复位置 / 跟随状态；新游戏或旧档则从玩家身边开始跟随 */
    createCat() {
      this.cat = null;
      this.nearbyCat = false;
      if (!PTS.Cat || !this.player || !this.map) return;

      const saved = PTS.SaveSystem.ensureCat(this.saveData);
      const cat = new PTS.Cat(this, this.player.x - 34, this.player.y + 7, {
        obstaclesProvider: () => (this.player ? this.player.obstacles : []),
        bounds: this.map.getPlayBounds(),
        depth: 9,
        home: this.catHome
      });

      const hasSavedPos = typeof saved.x === 'number' && isFinite(saved.x) &&
        typeof saved.y === 'number' && isFinite(saved.y) &&
        !cat.collidesAt(saved.x, saved.y);

      if (hasSavedPos) {
        cat.setPosition(saved.x, saved.y);
        cat.facing = saved.facing || 'down';
        cat.setFrame(cat.facing + '-0');
        cat.mode = saved.following ? 'follow' : 'rest';
        if (cat.mode === 'rest') cat.setPosition(this.catHome.x, this.catHome.y);
      } else if (saved.restDays > 0 || saved.x !== null) {
        /* 旧存档里猫咪已经在猫垫休息：保留休息状态 */
        cat.goHome();
      } else {
        /* 新游戏 / 更早存档：小橘从玩家身边开始跟随（优先右侧空地，避开农舍门口） */
        const spot = cat.findFreeNear(this.player.x + 34, this.player.y + 6) ||
          cat.findFreeNear(this.player.x - 34, this.player.y + 7) ||
          cat.findFreeNear(this.player.x, this.player.y + 30);
        if (spot) cat.setPosition(spot.x, spot.y);
        cat.facing = 'down';
        cat.setFrame('down-0');
        cat.mode = 'follow';
      }

      this.cat = cat;
      const objs = cat.getRenderObjects();
      for (let i = 0; i < objs.length; i++) this.worldObjects.push(objs[i]);
      if (this.zzz) this.zzz.setVisible(cat.mode === 'rest');
    }

    /* 把橘猫当前位置 / 朝向 / 跟随状态写回存档对象（由 persist 调用） */
    syncCatState() {
      if (!this.cat || !this.saveData) return;
      const c = PTS.SaveSystem.ensureCat(this.saveData);
      c.x = Math.round(this.cat.x * 100) / 100;
      c.y = Math.round(this.cat.y * 100) / 100;
      c.facing = this.cat.facing || 'down';
      c.following = this.cat.mode === 'follow';
      c.state = c.following ? 'following' : 'sleeping';
    }

    /* 把当前玩家位置 / 朝向写回存档对象（由 persist 调用） */
    syncPlayerState() {
      if (!this.player || !this.saveData) return;
      const p = PTS.SaveSystem.ensurePlayer(this.saveData);
      p.x = Math.round(this.player.x * 100) / 100;
      p.y = Math.round(this.player.y * 100) / 100;
      p.facing = this.player.facing || 'down';
    }

    /* 猫咪休息区上方漂浮的 Zzz（减少动态效果时静止） */
    createCatZzz() {
      const zzz = this.add.text(374, 336, 'z', {
        fontFamily: PTS.FONT_PIXEL,
        fontSize: '12px',
        color: '#FFF6DF',
        stroke: '#7A5238',
        strokeThickness: 4,
        padding: { top: 4, bottom: 4, left: 4, right: 4 }
      }).setOrigin(0.5).setDepth(2);
      this.zzz = zzz;
      this.worldObjects.push(zzz);

      const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (reduced) return;
      this.tweens.add({
        targets: zzz,
        y: 322,
        alpha: { from: 0.95, to: 0 },
        duration: 1800,
        repeat: -1,
        ease: 'Sine.easeOut'
      });
    }

    /* 创建固定在地图上的 NPC，并把它们的渲染对象加入世界层 */
    createNpcs() {
      this.npcs = [];
      this.nearbyNpc = null;
      const defs = PTS.NPC_DEFS || [];
      for (let i = 0; i < defs.length; i++) {
        const npc = new PTS.NPC(this, defs[i], this.saveData);
        this.npcs.push(npc);
        const objs = npc.getRenderObjects();
        for (let j = 0; j < objs.length; j++) this.worldObjects.push(objs[j]);
      }
    }

    /* ------------------------------ HUD（UI 相机） ------------------------------ */
    createHud(gender) {
      const g = this.add.graphics().setDepth(30);
      const info = this.time ? this.time.getInfo() : {
        shortLabel: '春季 第1天 · 周一 · 晴',
        year: 1,
        weather: 'sunny'
      };
      const roleName = gender === 'female' ? '女角色' : '男角色';
      const gold = this.economy ? this.economy.getGold() : (this.saveData.gold || 0);

      /* 左上：日期 / 星期 / 天气 + 年份 / 金币 / 当前角色（两行显示） */
      PTS.PixelDrawing.pixelRect(g, 16, 18, 280, 54, PTS.COLORS.woodShadow, 0.2, 8);
      PTS.PixelDrawing.pixelRect(g, 16, 14, 280, 54, PTS.COLORS.wood, 1, 8);
      PTS.PixelDrawing.pixelRect(g, 20, 18, 272, 46, PTS.COLORS.creamLight, 1, 6);

      const dayText = this.add.text(54, 31, info.shortLabel, {
        fontFamily: PTS.FONT_CN,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#6E4B36',
        letterSpacing: 0.3,
        padding: { top: 2, bottom: 2 }
      }).setOrigin(0, 0.5).setDepth(31);
      const goldText = this.add.text(54, 51, '第' + info.year + '年 · 金币 ' + gold + 'G · ' + roleName, {
        fontFamily: PTS.FONT_CN,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#6E4B36',
        letterSpacing: 0.3,
        padding: { top: 1, bottom: 1 }
      }).setOrigin(0, 0.5).setDepth(31);

      /* 像素天气图标（随睡觉推进日期刷新） */
      const weatherG = this.add.graphics().setDepth(31);
      PTS.TimeSystem.drawWeatherIcon(weatherG, info.weather, 36, 32);

      this.dayText = dayText;
      this.goldText = goldText;
      this.weatherG = weatherG;
      this.roleName = roleName;

      /* 顶部中间：地块状态 / 当前工具提示 */
      PTS.PixelDrawing.pixelRect(g, 310, 18, 308, 42, PTS.COLORS.woodShadow, 0.2, 8);
      PTS.PixelDrawing.pixelRect(g, 310, 14, 308, 42, PTS.COLORS.wood, 1, 8);
      PTS.PixelDrawing.pixelRect(g, 314, 18, 300, 34, PTS.COLORS.creamLight, 1, 6);
      const statusText = this.add.text(464, 35, '', {
        fontFamily: PTS.FONT_CN,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#6E4B36',
        letterSpacing: 0.5,
        padding: { top: 2, bottom: 2 }
      }).setOrigin(0.5).setDepth(31);
      this.statusText = statusText;

      /* 右上：操作提示 + 手动保存按钮 */
      PTS.PixelDrawing.pixelRect(g, 632, 20, 312, 40, PTS.COLORS.woodShadow, 0.2, 8);
      PTS.PixelDrawing.pixelRect(g, 632, 16, 312, 40, PTS.COLORS.wood, 1, 8);
      PTS.PixelDrawing.pixelRect(g, 636, 20, 304, 32, PTS.COLORS.creamLight, 1, 6);

      const hintText = this.add.text(646, 36, 'WASD 移动 · E 互动 · Esc 返回', {
        fontFamily: PTS.FONT_CN,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#6E4B36',
        letterSpacing: 0.2,
        padding: { top: 2, bottom: 2 }
      }).setOrigin(0, 0.5).setDepth(31);

      const saveG = this.add.graphics().setDepth(31);
      const saveLabel = this.add.text(
        SAVE_BTN_RECT.x + SAVE_BTN_RECT.w / 2,
        SAVE_BTN_RECT.y + SAVE_BTN_RECT.h / 2,
        '保存',
        {
          fontFamily: PTS.FONT_CN,
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#6E4B36',
          padding: { top: 2, bottom: 2 }
        }
      ).setOrigin(0.5).setDepth(32);
      this.saveBtn = { g: saveG, text: saveLabel, hover: false };
      this.refreshSaveButton();

      this.hudObjects.push(g, dayText, goldText, weatherG, statusText, hintText, saveG, saveLabel);
    }

    /* 右上角手动保存按钮外观（悬停高亮） */
    refreshSaveButton() {
      if (!this.saveBtn) return;
      const r = SAVE_BTN_RECT;
      const g = this.saveBtn.g;
      g.clear();
      const hover = !!this.saveBtn.hover;
      PTS.PixelDrawing.pixelRect(g, r.x + 2, r.y + 3, r.w, r.h, PTS.COLORS.woodShadow, 0.2, 6);
      PTS.PixelDrawing.pixelRect(g, r.x, r.y, r.w, r.h, PTS.COLORS.wood, 1, 6);
      PTS.PixelDrawing.pixelRect(g, r.x + 3, r.y + 3, r.w - 6, r.h - 6, hover ? PTS.COLORS.sprout : PTS.COLORS.creamLight, 1, 4);
      this.saveBtn.text.setColor(hover ? '#4A2E20' : '#6E4B36');
    }

    setSaveButtonHover(hover) {
      if (!this.saveBtn) return;
      const next = !!hover;
      if (this.saveBtn.hover === next) return;
      this.saveBtn.hover = next;
      this.refreshSaveButton();
    }

    isPointOnSaveButton(px, py) {
      return px >= SAVE_BTN_RECT.x && px <= SAVE_BTN_RECT.x + SAVE_BTN_RECT.w &&
        py >= SAVE_BTN_RECT.y && py <= SAVE_BTN_RECT.y + SAVE_BTN_RECT.h;
    }

    /* ------------------------------ 底部工具栏（UI 相机） ------------------------------ */
    createToolbar() {
      this.toolbarButtons = [];
      const defs = [
        { kind: 'tool', id: 'hoe', text: '锄头', w: 80, fontSize: '18px' },
        { kind: 'tool', id: 'water', text: '水壶', w: 80, fontSize: '18px' }
      ];
      PTS.CROP_ORDER.forEach(function (id) {
        defs.push({ kind: 'seed', id: id, cropId: id, text: '', w: 112, fontSize: '14px' });
      });
      defs.push({ kind: 'action', id: 'sleep', text: '睡觉', w: 84, fontSize: '18px' });
      defs.push({ kind: 'action', id: 'bag', text: '背包', w: 84, fontSize: '18px' });
      defs.push({ kind: 'action', id: 'shop', text: '商店', w: 84, fontSize: '18px' });

      const y = 582;
      const h = 44;
      let cursorX = 26;

      const panel = this.add.graphics().setDepth(30);
      PTS.PixelDrawing.pixelRect(panel, 18, 576, 928, 60, PTS.COLORS.woodShadow, 0.2, 8);
      PTS.PixelDrawing.pixelRect(panel, 14, 572, 932, 60, PTS.COLORS.wood, 1, 8);
      PTS.PixelDrawing.pixelRect(panel, 18, 576, 924, 52, PTS.COLORS.creamLight, 1, 6);
      this.hudObjects.push(panel);
      this.toolbarBg = panel;
      this.toolbarPanel = { x: 14, y: 572, w: 932, h: 60 };

      const self = this;
      defs.forEach(function (def) {
        def.x = cursorX;
        def.y = y;
        def.h = h;
        cursorX += def.w + 6;
        def.g = self.add.graphics().setDepth(32);
        /* 所有按钮统一为「左图标 + 右文字」布局，图标风格与商店/背包一致 */
        const labelX = def.x + def.w / 2 + 7;
        def.label = self.add.text(labelX, y + h / 2, def.text, {
          fontFamily: PTS.FONT_CN,
          fontSize: def.fontSize,
          fontStyle: 'bold',
          color: '#5A3D2B',
          letterSpacing: 0.3,
          padding: { top: 2, bottom: 2 }
        }).setOrigin(0.5).setDepth(33);
        def.hovered = false;
        def.selected = false;
        self.toolbarButtons.push(def);
        self.hudObjects.push(def.g, def.label);
      });

      this.refreshToolbar();
      this.setStatus(this.defaultStatus());
    }

    drawToolbarButton(btn) {
      const g = btn.g;
      g.clear();
      const selected = btn.selected;
      const hovered = btn.hovered;
      const face = selected ? PTS.COLORS.sakura : (hovered ? PTS.COLORS.creamLight : PTS.COLORS.cream);
      const border = selected ? PTS.COLORS.woodDark : PTS.COLORS.wood;
      PTS.PixelDrawing.pixelRect(g, btn.x + 2, btn.y + 3, btn.w, btn.h, PTS.COLORS.woodShadow, 0.22, 6);
      PTS.PixelDrawing.pixelRect(g, btn.x, btn.y, btn.w, btn.h, border, 1, 6);
      PTS.PixelDrawing.pixelRect(g, btn.x + 3, btn.y + 3, btn.w - 6, btn.h - 6, face, 1, 4);

      /* 顶部柔和高光，让按钮有奶油白搪瓷的微立体感 */
      g.fillStyle(PTS.COLORS.creamLight, selected ? 0.22 : 0.72);
      g.fillRect(btn.x + 7, btn.y + 5, btn.w - 14, 1);

      if (selected) {
        /* 选中态：底部木色压条 + 两侧小圆点 */
        g.fillStyle(PTS.COLORS.woodDeep, 1);
        g.fillRect(btn.x + 8, btn.y + btn.h - 5, btn.w - 16, 2);
        g.fillRect(btn.x + 6, btn.y + btn.h - 6, 2, 2);
        g.fillRect(btn.x + btn.w - 8, btn.y + btn.h - 6, 2, 2);
      }

      if (btn.kind === 'seed') {
        const crop = PTS.CROP_DATA[btn.cropId];
        const count = this.inventory ? this.inventory.getSeedCount(btn.cropId) : 0;
        btn.label.setText(crop.seedName + ' ×' + count);
        btn.label.setColor(selected ? '#4A2E20' : (count <= 0 ? '#A08C76' : '#5A3D2B'));
      } else {
        btn.label.setText(btn.text);
        btn.label.setColor(selected ? '#4A2E20' : '#5A3D2B');
      }

      this.drawToolbarIcon(g, btn);
    }

    /* 底部工具栏像素图标：统一 2px 阶梯、木色描边 + 规范六色填充，与商店/背包图标同语言 */
    drawToolbarIcon(g, btn) {
      const x = btn.x + 9;
      const cy = btn.y + Math.round(btn.h / 2);
      const r = function (px, py, pw, ph, color, alpha) {
        g.fillStyle(color, alpha === undefined ? 1 : alpha);
        g.fillRect(x + px, cy + py, pw, ph);
      };
      const C = PTS.COLORS;
      const outline = C.woodDeep;
      const brown = C.wood;
      const brownDark = C.woodDark;

      if (btn.kind === 'tool' && btn.id === 'hoe') {
        /* 斜向木柄 */
        r(12, -9, 2, 3, outline);
        r(10, -7, 2, 3, brown);
        r(8, -4, 2, 3, brown);
        r(6, -1, 2, 4, outline);
        r(11, -8, 1, 2, C.woodLight);
        r(9, -5, 1, 2, C.woodLight);
        r(7, -2, 1, 3, C.woodLight);
        /* 金属锄刃 */
        r(1, -9, 9, 3, outline);
        r(2, -8, 7, 2, 0xC9D3DA);
        r(2, -8, 4, 1, 0xE8EEF2);
        r(0, -6, 6, 3, outline);
        r(1, -5, 5, 2, 0xB9C4CC);
        return;
      }

      if (btn.kind === 'tool' && btn.id === 'water') {
        /* 提手 */
        r(10, -8, 2, 2, 0x4E7A8E);
        r(12, -6, 2, 5, 0x4E7A8E);
        r(10, -2, 2, 2, 0x4E7A8E);
        /* 壶嘴 */
        r(2, -4, 3, 3, 0x4E7A8E);
        r(0, -6, 2, 2, C.sky);
        r(0, -8, 2, 2, 0xA8D4E4);
        /* 壶身 */
        r(4, -4, 9, 11, 0x4E7A8E);
        r(5, -3, 7, 9, C.sky);
        r(6, -2, 2, 5, 0xD9EEF6);
        r(9, 0, 3, 2, 0xA8D4E4);
        r(5, 4, 6, 1, 0x4E7A8E, 0.55);
        return;
      }

      if (btn.kind === 'seed') {
        const crop = PTS.CROP_DATA[btn.cropId];
        const accent = parseInt(crop.colors.accent.replace('#', ''), 16);
        const produce = parseInt(crop.colors.produce.replace('#', ''), 16);
        const leaf = parseInt(crop.colors.leaf.replace('#', ''), 16);
        const leafDark = parseInt(crop.colors.leafDark.replace('#', ''), 16);
        /* 种子纸袋：顶部色带 + 种子图案 + 嫩芽，和商店种子图标呼应 */
        r(2, -6, 11, 13, outline);
        r(3, -5, 9, 11, 0xFFF7E2);
        r(3, -5, 9, 4, accent);
        r(4, -4, 3, 1, 0xFFF7E2, 0.55);
        r(3, 0, 9, 1, accent, 0.4);
        r(6, 1, 4, 4, produce);
        r(7, 1, 2, 1, accent);
        r(7, 3, 1, 1, outline, 0.35);
        /* 顶部嫩芽 */
        r(7, -9, 2, 3, leaf);
        r(5, -8, 2, 2, leaf);
        r(9, -8, 2, 2, leafDark);
        return;
      }

      if (btn.id === 'sleep') {
        /* 弯月 + 小星点 */
        r(5, -8, 4, 2, 0xF2C94C);
        r(3, -6, 5, 2, 0xF2C94C);
        r(1, -4, 5, 6, 0xF2C94C);
        r(3, 2, 5, 2, 0xF2C94C);
        r(5, 4, 4, 2, 0xF2C94C);
        r(6, -7, 2, 1, 0xFFE9A0);
        r(2, -4, 2, 1, 0xFFE9A0);
        r(1, 0, 2, 2, 0xD9A83C);
        r(11, -5, 2, 2, C.creamLight);
        r(10, 3, 2, 2, C.creamLight);
        return;
      }

      if (btn.id === 'bag') {
        /* 小背包：奶油白翻盖 + 木色包身 */
        r(3, -8, 2, 3, outline);
        r(9, -8, 2, 3, outline);
        r(1, -6, 12, 13, outline);
        r(2, -5, 10, 11, brown);
        r(2, -5, 10, 4, C.woodLight);
        r(2, -1, 10, 1, brownDark);
        r(5, 1, 4, 4, brownDark);
        r(5, 1, 4, 3, brown);
        r(6, 2, 2, 2, C.creamLight);
        return;
      }

      if (btn.id === 'shop') {
        /* 杂货小摊：樱花粉遮阳棚 + 奶油白柜台 */
        r(1, -8, 12, 2, outline);
        r(2, -7, 2, 2, C.sakura);
        r(5, -7, 2, 2, C.creamLight);
        r(8, -7, 2, 2, C.sakura);
        r(11, -7, 1, 2, C.creamLight);
        r(0, -5, 14, 1, outline);
        r(1, -4, 12, 2, C.sakuraLight);
        r(2, -2, 2, 8, outline);
        r(10, -2, 2, 8, outline);
        r(4, -2, 6, 8, C.cream);
        r(4, 0, 6, 1, C.sakura);
        r(2, 5, 10, 1, outline);
      }
    }

    refreshToolbar() {
      const self = this;
      this.toolbarButtons.forEach(function (btn) {
        if (btn.kind === 'tool') btn.selected = self.activeTool === btn.id;
        else if (btn.kind === 'seed') btn.selected = self.activeTool === 'seed' && self.selectedSeed === btn.cropId;
        else btn.selected = false;
        self.drawToolbarButton(btn);
      });
    }

    getToolbarButtonAt(px, py) {
      for (let i = 0; i < this.toolbarButtons.length; i++) {
        const b = this.toolbarButtons[i];
        if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b;
      }
      return null;
    }

    isPointOnToolbar(px, py) {
      const p = this.toolbarPanel;
      return !!p && px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h;
    }

    updateToolbarHover(px, py) {
      const hit = this.getToolbarButtonAt(px, py);
      let changed = false;
      const self = this;
      this.toolbarButtons.forEach(function (btn) {
        const isHover = btn === hit;
        if (btn.hovered !== isHover) {
          btn.hovered = isHover;
          self.drawToolbarButton(btn);
          changed = true;
        }
      });
      return changed;
    }

    clearToolbarHover() {
      const self = this;
      this.toolbarButtons.forEach(function (btn) {
        if (btn.hovered) {
          btn.hovered = false;
          self.drawToolbarButton(btn);
        }
      });
    }

    /* 对话进行时隐藏底部工具栏，避免与对话框边缘重叠 */
    setToolbarVisible(visible) {
      if (this.toolbarBg) this.toolbarBg.setVisible(visible);
      this.toolbarButtons.forEach(function (btn) {
        if (btn.g) btn.g.setVisible(visible);
        if (btn.label) btn.label.setVisible(visible);
      });
      if (this.saveBtn) {
        this.saveBtn.g.setVisible(visible);
        this.saveBtn.text.setVisible(visible);
      }
    }

    getToolStatusText() {
      if (this.activeTool === 'hoe') return '锄头 · 点击草地开垦农地';
      if (this.activeTool === 'water') return '水壶 · 点击农地浇水';
      const crop = PTS.CROP_DATA[this.selectedSeed];
      const count = this.inventory ? this.inventory.getSeedCount(this.selectedSeed) : 0;
      return (crop ? crop.seedName : '种子') + ' · 剩余 ' + count + ' · 点击农地播种';
    }

    defaultStatus() {
      return '当前工具：' + this.getToolStatusText();
    }

    setStatus(text) {
      if (this.statusText) this.statusText.setText(text || this.defaultStatus());
    }

    updateDayText() {
      if (!this.saveData) return;
      const info = this.time ? this.time.getInfo() : null;
      const gold = this.economy ? this.economy.getGold() : (this.saveData.gold || 0);
      if (this.dayText && info) this.dayText.setText(info.shortLabel);
      if (this.goldText && info) {
        this.goldText.setText('第' + info.year + '年 · 金币 ' + gold + 'G · ' + this.roleName);
      }
      if (this.weatherG && info) {
        this.weatherG.clear();
        PTS.TimeSystem.drawWeatherIcon(this.weatherG, info.weather, 36, 32);
      }
    }

    /* ------------------------------ 鼠标 / 触摸交互 ------------------------------ */

    handlePointerMove(pointer) {
      if (!this.map || !this.crops) return;
      if (this.dialogue && this.dialogue.isOpen()) {
        this.clearToolbarHover();
        return;
      }
      if ((this.backpack && this.backpack.open) || (this.questPanel && this.questPanel.open)) {
        this.clearToolbarHover();
        return;
      }
      /* 布置模式：更新半透明预览与底部控制栏 */
      if (this.decorations && this.decorations.isActive()) {
        this.clearToolbarHover();
        if (this.crops) this.crops.setHover(null, null);
        this.decorations.handlePointerMove(pointer);
        this.refreshPlacementUI();
        return;
      }
      if (this.isPointOnSaveButton(pointer.x, pointer.y)) {
        this.clearToolbarHover();
        this.setSaveButtonHover(true);
        this.crops.setHover(null, null);
        this.setStatus('点击「保存」手动保存当前进度');
        return;
      }
      this.setSaveButtonHover(false);
      if (this.isPointOnToolbar(pointer.x, pointer.y)) {
        this.updateToolbarHover(pointer.x, pointer.y);
        this.crops.setHover(null, null);
        this.setStatus(this.defaultStatus());
        return;
      }
      this.clearToolbarHover();
      if (pointer.y >= 560) {
        this.crops.setHover(null, null);
        return;
      }
      const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      if (this.isPointOnCat(point.x, point.y)) {
        this.crops.setHover(null, null);
        this.setStatus(this.getCatStatusText() + (this.nearbyCat ? ' · 按 E 抚摸' : ' · 靠近后按 E 抚摸'));
        return;
      }
      const tile = this.map.worldToTile(point.x, point.y);
      if (this.map.inBounds(tile.col, tile.row)) {
        if (this.isCatRestTile(tile.col, tile.row)) {
          this.crops.setHover(null, null);
          this.setStatus(this.getCatStatusText());
        } else if (this.decorations && this.decorations.hasDecorationAt(tile.col, tile.row)) {
          const d = this.decorations.getDecorationAt(tile.col, tile.row);
          this.crops.setHover(null, null);
          this.setStatus('装饰：' + PTS.itemName(d.itemId) + ' · 进入布置模式可调整');
        } else {
          this.crops.setHover(tile.col, tile.row);
          this.setStatus(this.crops.describeTile(tile.col, tile.row));
        }
      } else {
        this.crops.setHover(null, null);
        this.setStatus('');
      }
    }

    handlePointerDown(pointer) {
      if (this.transitioning || this.sleeping) return;
      /* 对话进行中：点击任意位置继续下一句 */
      if (this.dialogue && this.dialogue.isOpen()) {
        this.dialogue.advance();
        return;
      }
      if (this.backpack && this.backpack.open) {
        this.handleBackpackPointer(pointer);
        return;
      }
      if (this.questPanel && this.questPanel.open) {
        this.handleQuestPointer(pointer);
        return;
      }
      if (this.decorations && this.decorations.isActive()) {
        this.handleDecorationPointerDown(pointer);
        return;
      }
      if (this.isPointOnSaveButton(pointer.x, pointer.y)) {
        this.handleManualSave();
        return;
      }
      if (this.isPointOnToolbar(pointer.x, pointer.y)) {
        const btn = this.getToolbarButtonAt(pointer.x, pointer.y);
        if (btn) this.handleToolbarClick(btn);
        return;
      }
      if (pointer.y >= 560) return;
      const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      if (this.isPointOnCat(point.x, point.y)) {
        this.petCat();
        return;
      }
      const tile = this.map.worldToTile(point.x, point.y);
      this.handleTileClick(tile.col, tile.row);
    }

    handleToolbarClick(btn) {
      if (this.sleeping || this.transitioning) return;
      if (btn.kind === 'tool') {
        this.activeTool = btn.id;
        PTS.AudioManager.playSfx('click');
      } else if (btn.kind === 'seed') {
        this.activeTool = 'seed';
        this.selectedSeed = btn.cropId;
        PTS.AudioManager.playSfx('click');
      } else if (btn.kind === 'action' && btn.id === 'sleep') {
        this.handleSleep();
        return;
      } else if (btn.kind === 'action' && btn.id === 'bag') {
        this.openBackpack();
        return;
      } else if (btn.kind === 'action' && btn.id === 'shop') {
        this.goToShop();
        return;
      }
      this.refreshToolbar();
      this.setStatus(this.defaultStatus());
    }

    handleTileClick(col, row) {
      if (!this.map || !this.crops || !this.map.inBounds(col, row)) return;
      if (this.decorations && this.decorations.hasDecorationAt(col, row)) {
        PTS.AudioManager.playSfx('error');
        PTS.OverlayUI.showToast('这里有装饰，请先进入布置模式移动或收回', 1800);
        return;
      }
      const tool = this.activeTool;
      const result = this.crops.handleTileClick(tool, this.selectedSeed, col, row);
      if (!result.message) return;

      if (result.ok) {
        let sfx = 'click';
        if (result.cropId) sfx = 'harvest';
        else if (tool === 'hoe') sfx = 'till';
        else if (tool === 'water') sfx = 'water';
        else if (tool === 'seed') sfx = 'plant';
        PTS.AudioManager.playSfx(sfx);
        this.persist();
      } else {
        PTS.AudioManager.playSfx('error');
      }
      PTS.OverlayUI.showToast(result.message, result.ok ? 1650 : 1850);
      this.refreshToolbar();
      this.setStatus(this.crops.describeTile(col, row));
    }

    /* 睡觉：淡出 → TimeSystem 推进 1 天 + 作物生长 + 猫咪休息 → 自动保存 → 淡入 */
    handleSleep() {
      if (this.sleeping || this.transitioning) return;
      this.sleeping = true;
      const cam = this.cameras.main;
      cam.fadeOut(180, 18, 24, 38);
      cam.once('camerafadeoutcomplete', () => {
        if (!this.crops || !this.scene) {
          this.sleeping = false;
          return;
        }
        const timeResult = this.time.advanceDay();
        const result = this.crops.sleep();
        this.advanceCatState();
        /* 每次推进日期自动保存：时间 / 天气 / 玩家位置 / 金币 / 背包 / 作物 / 猫咪 / 装饰 */
        this.persist();
        this.updateDayText();
        this.refreshToolbar();
        this.updatePointerHoverCache();
        cam.fadeIn(260, 18, 24, 38);
        this.sleeping = false;
        PTS.AudioManager.playSfx(result.matured > 0 ? 'harvest' : 'sleep');

        const info = timeResult.current;
        let message = '睡了一觉，来到 ' + info.shortLabel;
        if (result.matured > 0) message += '，有 ' + result.matured + ' 株作物成熟了！';
        else if (result.grew > 0) message += '，' + result.grew + ' 株作物长大了';
        if (info.weather === 'rain') message += ' · 今天下着小雨';
        message += '\n已自动保存进度';
        PTS.OverlayUI.showToast(message, 2400);
        this.setStatus('新的一天：给作物浇水后点击「睡觉」继续生长');
      });
    }

    /* 睡觉后让悬停状态文字与当前鼠标位置保持一致 */
    updatePointerHoverCache() {
      if (!this.input || !this.input.activePointer) return;
      this.handlePointerMove(this.input.activePointer);
    }

    /* 手动保存：右上角「保存」按钮触发 */
    handleManualSave() {
      if (this.sleeping || this.transitioning) return;
      PTS.AudioManager.unlock();
      const ok = this.persist();
      if (ok) {
        const info = this.time.getInfo();
        const gold = this.economy ? this.economy.getGold() : (this.saveData.gold || 0);
        PTS.AudioManager.playSfx('click');
        PTS.OverlayUI.showToast('已手动保存 · ' + info.fullLabel + ' · 金币 ' + gold + 'G', 2100);
        this.setStatus('当前进度已保存到本地存档');
      } else {
        PTS.AudioManager.playSfx('error');
        PTS.OverlayUI.showToast('保存失败：浏览器本地存储不可用或空间不足', 2400);
      }
    }

    /* ------------------------------ 猫咪状态（存档于 save.cat） ------------------------------ */

    isCatRestTile(col, row) {
      const region = this.map && this.map.getRegion ? this.map.getRegion('cat-rest') : null;
      if (!region) return false;
      return col >= region.col && col < region.col + region.cols &&
        row >= region.row && row < region.row + region.rows;
    }

    getCatStatusText() {
      const cat = PTS.SaveSystem.ensureCat(this.saveData);
      const following = this.cat && this.cat.mode === 'follow';
      /* 文案保持简洁，确保能完整显示在顶部 300px 状态条内 */
      const head = following ? (cat.name + '跟随中') : (cat.name + '打盹中');
      return head + ' · 已休息 ' + cat.restDays + ' 天 · 互动 ' + cat.petCount + ' 次';
    }

    /* 每过一天：猫咪回到猫垫休息，休息天数 +1，心情按周期变化，状态随存档保存 */
    advanceCatState() {
      const cat = PTS.SaveSystem.ensureCat(this.saveData);
      cat.restDays = (cat.restDays || 0) + 1;
      cat.lastAdvancedDay = this.saveData.day || 1;
      cat.state = 'sleeping';
      cat.mood = cat.restDays % 3 === 0 ? 'happy' : 'peaceful';
      if (this.cat) {
        this.cat.goHome();
        this.syncCatState();
      }
      this.nearbyCat = false;
      if (this.zzz) this.zzz.setVisible(true);
    }

    /* ------------------------------ 背包界面逻辑（20 格 · 分类 · 使用种子） ------------------------------ */

    createBackpackUI() {
      const self = this;
      const bag = {
        open: false, category: 'all', selectedItemId: null,
        hitRects: [], useUsable: false, useReason: '',
        texts: {}, slotTexts: [], objects: [], gItems: null
      };
      this.backpack = bag;

      const gDim = this.add.graphics().setDepth(48).setVisible(false);
      gDim.fillStyle(0x1A1410, 1);
      gDim.fillRect(0, 0, W, H);
      gDim.setAlpha(0.45);

      const gFrame = this.add.graphics().setDepth(49).setVisible(false);
      PTS.PixelDrawing.pixelRect(gFrame, 116, 62, 740, 500, PTS.COLORS.woodShadow, 0.35, 12);
      PTS.PixelDrawing.pixelRect(gFrame, 110, 56, 740, 500, PTS.COLORS.woodDeep, 1, 12);
      PTS.PixelDrawing.pixelRect(gFrame, 116, 62, 728, 488, PTS.COLORS.cream, 1, 10);
      gFrame.fillStyle(PTS.COLORS.wood, 0.35);
      gFrame.fillRect(138, 106, 684, 2);
      gFrame.fillRect(138, 472, 684, 2);
      PTS.PixelDrawing.pixelRect(gFrame, 520, 168, 310, 288, PTS.COLORS.woodDark, 1, 8);
      PTS.PixelDrawing.pixelRect(gFrame, 524, 172, 302, 280, 0xFFF7E2, 1, 6);

      const gItems = this.add.graphics().setDepth(50).setVisible(false);
      bag.gItems = gItems;
      bag.objects.push(gDim, gFrame, gItems);

      const mk = function (x, y, text, fontSize, color, ox, oy, extra) {
        const style = Object.assign({
          fontFamily: PTS.FONT_CN, fontSize: fontSize, fontStyle: 'bold',
          color: color, padding: { top: 2, bottom: 2, left: 2, right: 2 }
        }, extra || {});
        const t = self.add.text(x, y, text, style).setOrigin(ox, oy).setDepth(52).setVisible(false);
        bag.objects.push(t);
        return t;
      };

      bag.texts.title = mk(138, 86, '背包', '26px', '#6E4B36', 0, 0.5);
      bag.texts.summary = mk(214, 90, '', '15px', '#8A6B4E', 0, 0.5);
      bag.texts.gold = mk(822, 88, '', '20px', '#6E4B36', 1, 0.5);
      bag.texts.modeLabel = mk(BAG_DECO_MODE_RECT.x + BAG_DECO_MODE_RECT.w / 2, BAG_DECO_MODE_RECT.y + BAG_DECO_MODE_RECT.h / 2, '布置模式', '15px', '#5A3D2B', 0.5, 0.5);

      bag.texts.tabs = {};
      BAG_TABS.forEach(function (tab) {
        bag.texts.tabs[tab.id] = mk(tab.x + BAG_TAB_W / 2, BAG_TAB_Y + BAG_TAB_H / 2, tab.label, '16px', '#5A3D2B', 0.5, 0.5);
      });

      for (let i = 0; i < 20; i++) {
        const col = i % 5;
        const row = Math.floor(i / 5);
        const sx = BAG_GRID_X + col * BAG_SLOT_STEP;
        const sy = BAG_GRID_Y + row * BAG_SLOT_STEP;
        bag.slotTexts.push(mk(sx + 61, sy + 59, '', '14px', '#6E4B36', 1, 1));
      }

      bag.texts.itemName = mk(624, 198, '', '22px', '#5A3D2B', 0, 0.5);
      bag.texts.itemCategory = mk(624, 228, '', '14px', '#8A6B4E', 0, 0.5);
      bag.texts.itemDesc = mk(540, 270, '', '15px', '#6E4B36', 0, 0, {
        wordWrap: { width: 272, useAdvancedWrap: true }, lineSpacing: 4
      });
      bag.texts.itemQty = mk(540, 334, '', '17px', '#6E4B36', 0, 0.5);
      bag.texts.itemPrice = mk(540, 360, '', '14px', '#8A6B4E', 0, 0.5);
      bag.texts.useLabel = mk(BAG_USE_RECT.x + BAG_USE_RECT.w / 2, BAG_USE_RECT.y + BAG_USE_RECT.h / 2, '使用', '18px', '#4A2E20', 0.5, 0.5);
      bag.texts.closeLabel = mk(BAG_CLOSE_RECT.x + BAG_CLOSE_RECT.w / 2, BAG_CLOSE_RECT.y + BAG_CLOSE_RECT.h / 2, '关闭', '18px', '#5A3D2B', 0.5, 0.5);
      bag.texts.hint = mk(138, 500, '按 B / Esc 关闭 · 种子/工具点「使用」· 装饰点「布置」进入布置模式摆放', '14px', '#8A6B4E', 0, 0.5);

      for (let i = 0; i < bag.objects.length; i++) this.hudObjects.push(bag.objects[i]);
    }

    drawBagButton(g, rect, mode) {
      let face = PTS.COLORS.cream;
      let border = PTS.COLORS.woodDark;
      if (mode === 'primary') face = PTS.COLORS.sakura;
      else if (mode === 'disabled') {
        face = 0xE4D8BE;
        border = 0xB7A58C;
      }
      PTS.PixelDrawing.pixelRect(g, rect.x + 2, rect.y + 3, rect.w, rect.h, PTS.COLORS.woodShadow, 0.3, 6);
      PTS.PixelDrawing.pixelRect(g, rect.x, rect.y, rect.w, rect.h, border, 1, 6);
      PTS.PixelDrawing.pixelRect(g, rect.x + 3, rect.y + 3, rect.w - 6, rect.h - 6, face, 1, 4);
      if (mode !== 'disabled') {
        g.fillStyle(0xFFF7E2, 0.35);
        g.fillRect(rect.x + 7, rect.y + 5, rect.w - 14, 3);
      }
    }

    openBackpack() {
      if (!this.backpack || this.backpack.open) return;
      if (this.transitioning || this.sleeping) return;
      if (this.dialogue && this.dialogue.isOpen()) return;
      if (this.questPanel && this.questPanel.open) return;
      if (this.decorations && this.decorations.isActive()) return;
      this.clearNpcPrompt();
      const bag = this.backpack;
      bag.open = true;
      bag.category = 'all';
      bag.selectedItemId = null;
      this.clearToolbarHover();
      if (this.crops) this.crops.setHover(null, null);
      for (let i = 0; i < bag.objects.length; i++) bag.objects[i].setVisible(true);
      PTS.AudioManager.playSfx('click');
      this.refreshBackpack();
    }

    closeBackpack() {
      const bag = this.backpack;
      if (!bag || !bag.open) return;
      bag.open = false;
      for (let i = 0; i < bag.objects.length; i++) bag.objects[i].setVisible(false);
      PTS.AudioManager.playSfx('click');
      this.refreshToolbar();
      this.setStatus(this.defaultStatus());
    }

    toggleBackpack() {
      if (!this.backpack) return;
      if (this.transitioning || this.sleeping) return;
      if (this.dialogue && this.dialogue.isOpen()) return;
      if (this.questPanel && this.questPanel.open) return;
      if (this.decorations && this.decorations.isActive()) return;
      if (this.backpack.open) this.closeBackpack();
      else this.openBackpack();
    }

    /* 重绘背包：20 格网格、图标数量、分类标签、详情与按钮（数量 / 金币变化后立即调用） */
    refreshBackpack() {
      const bag = this.backpack;
      if (!bag || !bag.open || !this.inventory) return;
      const inv = this.inventory;
      const gold = this.economy ? this.economy.getGold() : (this.saveData.gold || 0);
      const items = inv.getItems(bag.category);
      const hasSelected = bag.selectedItemId && items.some(function (it) { return it.itemId === bag.selectedItemId; });
      if (!hasSelected) bag.selectedItemId = items.length ? items[0].itemId : null;

      bag.texts.summary.setText('已用 ' + inv.getUsedSlots() + ' / ' + inv.capacity + ' 格 · 共 ' + inv.getItems('all').length + ' 种物品');
      bag.texts.gold.setText('金币 ' + gold + 'G');

      const g = bag.gItems;
      g.clear();
      const hits = [];

      /* 顶部「布置模式」入口按钮（仅查看全部时可进入） */
      this.drawBagButton(g, BAG_DECO_MODE_RECT, 'normal');
      hits.push({ type: 'decorMode', x: BAG_DECO_MODE_RECT.x, y: BAG_DECO_MODE_RECT.y, w: BAG_DECO_MODE_RECT.w, h: BAG_DECO_MODE_RECT.h });

      /* 分类标签 */
      BAG_TABS.forEach(function (tab) {
        const active = bag.category === tab.id;
        const rect = { x: tab.x, y: BAG_TAB_Y, w: BAG_TAB_W, h: BAG_TAB_H };
        PTS.PixelDrawing.pixelRect(g, rect.x + 2, rect.y + 3, rect.w, rect.h, PTS.COLORS.woodShadow, 0.25, 6);
        PTS.PixelDrawing.pixelRect(g, rect.x, rect.y, rect.w, rect.h, active ? PTS.COLORS.woodDeep : PTS.COLORS.woodDark, 1, 6);
        PTS.PixelDrawing.pixelRect(g, rect.x + 3, rect.y + 3, rect.w - 6, rect.h - 6, active ? PTS.COLORS.sakura : PTS.COLORS.cream, 1, 4);
        if (active) {
          g.fillStyle(PTS.COLORS.woodDeep, 1);
          g.fillRect(rect.x + 10, rect.y + rect.h - 6, rect.w - 20, 2);
        }
        bag.texts.tabs[tab.id].setColor(active ? '#4A2E20' : '#5A3D2B');
        hits.push({ type: 'tab', category: tab.id, x: rect.x, y: rect.y, w: rect.w, h: rect.h });
      });

      /* 20 格网格（按当前分类展示，空格保留） */
      for (let i = 0; i < 20; i++) {
        const col = i % 5;
        const row = Math.floor(i / 5);
        const sx = BAG_GRID_X + col * BAG_SLOT_STEP;
        const sy = BAG_GRID_Y + row * BAG_SLOT_STEP;
        const it = items[i] || null;
        const slotText = bag.slotTexts[i];
        if (!it) {
          PTS.PixelDrawing.pixelRect(g, sx, sy, BAG_SLOT_SIZE, BAG_SLOT_SIZE, 0xCDBA9B, 1, 8);
          PTS.PixelDrawing.pixelRect(g, sx + 4, sy + 4, BAG_SLOT_SIZE - 8, BAG_SLOT_SIZE - 8, 0xEFE3C8, 1, 6);
          slotText.setText('').setVisible(false);
          continue;
        }
        const selected = it.itemId === bag.selectedItemId;
        PTS.PixelDrawing.pixelRect(g, sx, sy, BAG_SLOT_SIZE, BAG_SLOT_SIZE, selected ? PTS.COLORS.woodDeep : PTS.COLORS.woodDark, 1, 8);
        PTS.PixelDrawing.pixelRect(g, sx + 4, sy + 4, BAG_SLOT_SIZE - 8, BAG_SLOT_SIZE - 8, selected ? 0xFFF7E2 : 0xFBF1DC, 1, 6);
        PTS.InventorySystem.drawIcon(g, it.itemId, sx + 9, sy + 8, 2);
        g.fillStyle(selected ? 0xFFF7E2 : 0xFBF1DC, 0.9);
        g.fillRect(sx + 34, sy + 44, 28, 18);
        if (selected) {
          g.fillStyle(PTS.COLORS.sakura, 1);
          g.fillRect(sx + 4, sy + 58, BAG_SLOT_SIZE - 8, 4);
        }
        slotText.setText('×' + it.count).setVisible(true).setColor(selected ? '#4A2E20' : '#6E4B36');
        hits.push({ type: 'slot', itemId: it.itemId, x: sx, y: sy, w: BAG_SLOT_SIZE, h: BAG_SLOT_SIZE });
      }

      /* 右侧详情面板 */
      const itemId = bag.selectedItemId;
      const def = itemId ? PTS.itemDef(itemId) : null;
      if (def) {
        const count = inv.countOf(itemId);
        PTS.PixelDrawing.pixelRect(g, 540, 188, 72, 72, PTS.COLORS.woodDark, 1, 8);
        PTS.PixelDrawing.pixelRect(g, 544, 192, 64, 64, PTS.COLORS.cream, 1, 6);
        PTS.InventorySystem.drawIcon(g, itemId, 552, 200, 2);
        bag.texts.itemName.setText(def.name);
        bag.texts.itemCategory.setText('分类：' + PTS.ITEM_CATEGORIES[def.category]);
        bag.texts.itemDesc.setText(def.description || '');
        bag.texts.itemQty.setText('数量：×' + count);
        if (def.category === 'seed') bag.texts.itemPrice.setText('购买价：' + def.price + 'G / 个');
        else if (def.category === 'crop') bag.texts.itemPrice.setText('出售价：' + def.price + 'G / 个');
        else if (def.category === 'decor') bag.texts.itemPrice.setText('购买价：' + def.price + 'G / 个 · 可放置 1 次');
        else bag.texts.itemPrice.setText('农具：可重复使用，不消耗数量');
        bag.useUsable = count > 0 && (def.category === 'tool' || def.category === 'seed' || def.category === 'decor');
        bag.useReason = bag.useUsable ? '' : (def.category === 'crop' ? '农作物不能直接使用，请在商店出售' : '数量为0，无法使用');
        bag.texts.useLabel.setText(def.category === 'decor' ? '布置' : '使用');
        bag.texts.useLabel.setColor(bag.useUsable ? '#4A2E20' : '#A08C76');
      } else {
        bag.texts.itemName.setText('未选中物品');
        bag.texts.itemCategory.setText('分类：' + PTS.ITEM_CATEGORIES[bag.category]);
        if (bag.category === 'decor') bag.texts.itemDesc.setText('还没有装饰，去找木匠阿澈的装饰商店买几件吧。');
        else bag.texts.itemDesc.setText('这个分类下还没有物品，去商店购买种子或收获农作物吧。');
        bag.texts.itemQty.setText('');
        bag.texts.itemPrice.setText('');
        bag.useUsable = false;
        bag.useReason = '数量为0，无法使用';
        bag.texts.useLabel.setText(bag.category === 'decor' ? '布置' : '使用');
        bag.texts.useLabel.setColor('#A08C76');
      }
      this.drawBagButton(g, BAG_USE_RECT, bag.useUsable ? 'primary' : 'disabled');
      this.drawBagButton(g, BAG_CLOSE_RECT, 'normal');
      hits.push({ type: 'use', x: BAG_USE_RECT.x, y: BAG_USE_RECT.y, w: BAG_USE_RECT.w, h: BAG_USE_RECT.h });
      hits.push({ type: 'close', x: BAG_CLOSE_RECT.x, y: BAG_CLOSE_RECT.y, w: BAG_CLOSE_RECT.w, h: BAG_CLOSE_RECT.h });
      bag.hitRects = hits;
    }

    handleBackpackPointer(pointer) {
      const bag = this.backpack;
      if (!bag || !bag.open) return;
      let hit = null;
      for (let i = 0; i < bag.hitRects.length; i++) {
        const r = bag.hitRects[i];
        if (pointer.x >= r.x && pointer.x <= r.x + r.w && pointer.y >= r.y && pointer.y <= r.y + r.h) {
          hit = r;
          break;
        }
      }
      if (!hit) {
        /* 点击面板外区域关闭背包 */
        if (pointer.x < 110 || pointer.x > 850 || pointer.y < 56 || pointer.y > 556) this.closeBackpack();
        return;
      }
      if (hit.type === 'tab') {
        bag.category = hit.category;
        bag.selectedItemId = null;
        PTS.AudioManager.playSfx('click');
        this.refreshBackpack();
        return;
      }
      if (hit.type === 'slot') {
        bag.selectedItemId = hit.itemId;
        PTS.AudioManager.playSfx('hover');
        this.refreshBackpack();
        return;
      }
      if (hit.type === 'close') {
        this.closeBackpack();
        return;
      }
      if (hit.type === 'decorMode') {
        this.enterDecorationMode(null);
        return;
      }
      if (hit.type === 'use') this.handleUseSelectedItem();
    }

    hideBackpackSilently() {
      const bag = this.backpack;
      if (!bag || !bag.open) return;
      bag.open = false;
      for (let i = 0; i < bag.objects.length; i++) bag.objects[i].setVisible(false);
    }

    handleUseSelectedItem() {
      const bag = this.backpack;
      if (!bag || !bag.selectedItemId) return;
      const res = this.inventory.useItem(bag.selectedItemId);
      if (!res.ok) {
        PTS.AudioManager.playSfx('error');
        PTS.OverlayUI.showToast(res.message, 1700);
        this.refreshBackpack();
        return;
      }
      if (res.tool === 'decor') {
        /* 装饰：收起背包并进入布置模式，手持该装饰显示半透明预览 */
        this.hideBackpackSilently();
        this.enterDecorationMode(res.decorId);
        return;
      }
      PTS.AudioManager.playSfx('click');
      if (res.tool === 'seed') {
        this.activeTool = 'seed';
        this.selectedSeed = res.cropId;
      } else if (res.tool === 'hoe' || res.tool === 'water') {
        this.activeTool = res.tool;
      }
      this.closeBackpack();
      this.refreshToolbar();
      this.setStatus(res.message);
      PTS.OverlayUI.showToast(res.message, 1650);
    }

    /* ------------------------------ 橘猫「小橘」互动（抚摸 / 跟随唤醒） ------------------------------ */

    isPointOnCat(wx, wy) {
      if (!this.cat) return false;
      return Math.abs(wx - this.cat.x) <= 16 && wy >= this.cat.y - 28 && wy <= this.cat.y + 4;
    }

    /* E 键互动：优先抚摸身边的小橘，否则与附近 NPC 对话 */
    handleInteractKey() {
      if (this.transitioning || this.sleeping) return;
      if (this.dialogue && this.dialogue.isOpen()) return;
      if ((this.backpack && this.backpack.open) || (this.questPanel && this.questPanel.open)) return;
      if (this.decorations && this.decorations.isActive()) return;
      /* 靠近 NPC 时 E 优先对话；没有 NPC 在旁时 E 抚摸小橘 */
      if (this.nearbyNpc) {
        this.tryInteractNpc();
        return;
      }
      if (this.nearbyCat) {
        this.petCat();
        return;
      }
    }

    /* 抚摸小橘：记录互动次数、心情变开心、唤醒跟随并保存 */
    petCat() {
      if (!this.cat || !this.saveData || !this.player) return;
      if (this.transitioning || this.sleeping) return;
      if (this.dialogue && this.dialogue.isOpen()) return;
      if ((this.backpack && this.backpack.open) || (this.questPanel && this.questPanel.open)) return;
      if (this.decorations && this.decorations.isActive()) return;

      const dx = this.player.x - this.cat.x;
      const dy = this.player.y - this.cat.y;
      if (dx * dx + dy * dy > 76 * 76) {
        PTS.AudioManager.playSfx('error');
        PTS.OverlayUI.showToast('走近一点再和小橘互动', 1600);
        return;
      }

      this.cat.wake();
      this.cat.faceToward(this.player.x, this.player.y);
      if (this.zzz) this.zzz.setVisible(false);
      this.cat.showHeart();
      PTS.AudioManager.playSfx('plant');

      const c = PTS.SaveSystem.ensureCat(this.saveData);
      c.petCount = (c.petCount || 0) + 1;
      c.mood = 'happy';
      c.state = 'following';
      c.following = true;
      this.persist();

      PTS.OverlayUI.showToast('小橘开心地蹭了蹭你 · 已互动 ' + c.petCount + ' 次', 1800);
      this.setStatus('小橘心情：开心 · 累计互动 ' + c.petCount + ' 次');
    }

    /* 每帧检测玩家与小橘的距离：靠近时显示「E」气泡 */
    updateNearbyCat() {
      if (!this.cat || !this.player) {
        this.nearbyCat = false;
        if (this.cat) this.cat.setNear(false);
        return;
      }
      const dx = this.player.x - this.cat.x;
      const dy = this.player.y - this.cat.y;
      /* 同时靠近 NPC 时隐藏小橘的 E 气泡，避免两个互动提示重叠 */
      const near = (dx * dx + dy * dy) <= 60 * 60 && !this.nearbyNpc;
      const prev = this.nearbyCat;
      this.nearbyCat = near;
      this.cat.setNear(near);
      if (prev !== near) {
        if (near) {
          const c = PTS.SaveSystem.ensureCat(this.saveData);
          this.setStatus('小橘在你身边 · 按 E 抚摸（已互动 ' + c.petCount + ' 次）');
        } else if (!this.nearbyNpc) {
          this.setStatus(this.defaultStatus());
        }
      }
    }

    /* ------------------------------ NPC 交互与对话（森野婆婆 / 小林 / 阿澈） ------------------------------ */

    clearNpcPrompt() {
      if (this.nearbyNpc) this.nearbyNpc.setNear(false);
      this.nearbyNpc = null;
    }

    /* 每帧检测玩家是否靠近 NPC：显示「按 E 对话」气泡与状态提示 */
    updateNearbyNpc() {
      if (!this.player || !this.npcs || !this.npcs.length) return;
      const px = this.player.x;
      const py = this.player.y;
      let best = null;
      let bestScore = Infinity;
      for (let i = 0; i < this.npcs.length; i++) {
        const npc = this.npcs[i];
        const dx = Math.abs(px - npc.x);
        const dy = Math.abs(py - npc.y);
        if (dx <= 46 && dy <= 44) {
          const score = dx + dy;
          if (score < bestScore) {
            bestScore = score;
            best = npc;
          }
        }
      }
      if (best === this.nearbyNpc) return;
      if (this.nearbyNpc) this.nearbyNpc.setNear(false);
      this.nearbyNpc = best;
      if (best) {
        best.setNear(true);
        this.setStatus('按 E 与 ' + best.name + ' 对话（' + best.role + '）');
      } else if (this.nearbyCat) {
        this.setStatus('小橘在你身边 · 按 E 抚摸');
      } else {
        this.setStatus(this.defaultStatus());
      }
    }

    tryInteractNpc() {
      if (this.transitioning || this.sleeping) return;
      if (this.dialogue && this.dialogue.isOpen()) return;
      if ((this.backpack && this.backpack.open) || (this.questPanel && this.questPanel.open)) return;
      if (!this.nearbyNpc) return;
      this.startDialogue(this.nearbyNpc);
    }

    handleSpaceKey() {
      if (this.transitioning) return;
      if (this.dialogue && this.dialogue.isOpen()) this.dialogue.advance();
    }

    startDialogue(npc) {
      if (!npc || !this.dialogue || this.dialogue.isOpen()) return;
      if ((this.backpack && this.backpack.open) || (this.questPanel && this.questPanel.open)) return;
      const lines = npc.pickDialogue();
      if (!lines || !lines.length) return;
      this.clearNpcPrompt();
      this.clearToolbarHover();
      if (this.crops) this.crops.setHover(null, null);
      this.setStatus('正在与' + npc.name + '对话 · 点击 / 空格继续');
      PTS.AudioManager.playSfx('click');
      this.dialogue.start(npc, lines, () => this.handleDialogueAction(npc));
    }

    handleDialogueAction(npc) {
      if (!npc || this.transitioning || this.sleeping) return;
      if (npc.action === 'shop') this.goToShop();
      else if (npc.action === 'quest') this.openQuestPanel();
      else if (npc.action === 'decor') this.goToDecorationShop();
    }

    /* ------------------------------ 送货订单面板（小林的农作物订单） ------------------------------ */

    createQuestUI() {
      const self = this;
      const panel = {
        open: false, hitRects: [], objects: [], texts: { cards: [] }, g: null
      };
      this.questPanel = panel;

      const gDim = this.add.graphics().setDepth(54).setVisible(false);
      gDim.fillStyle(0x1A1410, 1);
      gDim.fillRect(0, 0, W, H);
      gDim.setAlpha(0.45);

      const g = this.add.graphics().setDepth(55).setVisible(false);
      panel.g = g;
      panel.objects.push(gDim, g);

      const mk = function (x, y, text, fontSize, color, ox, oy, extra) {
        const style = Object.assign({
          fontFamily: PTS.FONT_CN, fontSize: fontSize, fontStyle: 'bold',
          color: color, padding: { top: 2, bottom: 2, left: 2, right: 2 }
        }, extra || {});
        const t = self.add.text(x, y, text, style).setOrigin(ox, oy).setDepth(56).setVisible(false);
        panel.objects.push(t);
        return t;
      };

      panel.texts.title = mk(104, 90, '小林的收购订单', '26px', '#6E4B36', 0, 0.5);
      panel.texts.gold = mk(856, 90, '', '20px', '#6E4B36', 1, 0.5);
      panel.texts.sub = mk(104, 120, '', '14px', '#8A6B4E', 0, 0.5);

      for (let i = 0; i < QUEST_CARDS.length; i++) {
        const card = QUEST_CARDS[i];
        const baseX = card.x + 24;
        panel.texts.cards.push({
          title: mk(baseX, card.y + 28, '', '22px', '#5A3D2B', 0, 0.5),
          desc: mk(baseX, card.y + 58, '', '14px', '#8A6B4E', 0, 0.5),
          req: mk(baseX, card.y + 86, '', '16px', '#6E4B36', 0, 0.5),
          reward: mk(baseX, card.y + 112, '', '16px', '#C97F3E', 0, 0.5),
          status: mk(card.x + 548, card.y + 108, '', '13px', '#8A6B4E', 0.5, 0.5),
          btn: mk(card.x + QUEST_DELIVER.dx + QUEST_DELIVER.w / 2, card.y + QUEST_DELIVER.dy + QUEST_DELIVER.h / 2, '交付订单', '18px', '#4A2E20', 0.5, 0.5)
        });
      }

      panel.texts.closeLabel = mk(QUEST_CLOSE_RECT.x + QUEST_CLOSE_RECT.w / 2, QUEST_CLOSE_RECT.y + QUEST_CLOSE_RECT.h / 2, '关闭', '18px', '#5A3D2B', 0.5, 0.5);
      panel.texts.hint = mk(104, 508, '集齐订单所需农作物后点击「交付订单」领取金币 · 按 Esc 关闭', '14px', '#8A6B4E', 0, 0.5);

      for (let i = 0; i < panel.objects.length; i++) this.hudObjects.push(panel.objects[i]);
    }

    openQuestPanel() {
      if (!this.questPanel || this.questPanel.open) return;
      if (this.transitioning || this.sleeping) return;
      if (this.dialogue && this.dialogue.isOpen()) return;
      if (this.backpack && this.backpack.open) return;
      this.clearNpcPrompt();
      const panel = this.questPanel;
      panel.open = true;
      for (let i = 0; i < panel.objects.length; i++) panel.objects[i].setVisible(true);
      this.clearToolbarHover();
      if (this.crops) this.crops.setHover(null, null);
      PTS.AudioManager.playSfx('click');
      this.setStatus('小林的收购订单 · 交付农作物领取金币');
      this.refreshQuestPanel();
    }

    closeQuestPanel() {
      const panel = this.questPanel;
      if (!panel || !panel.open) return;
      panel.open = false;
      for (let i = 0; i < panel.objects.length; i++) panel.objects[i].setVisible(false);
      PTS.AudioManager.playSfx('click');
      this.refreshToolbar();
      this.setStatus(this.defaultStatus());
    }

    /* 重绘订单面板：订单内容、持有进度、金币与按钮状态（交付后立即刷新） */
    refreshQuestPanel() {
      const panel = this.questPanel;
      if (!panel || !panel.open || !this.quests) return;
      const g = panel.g;
      g.clear();
      const gold = this.economy ? this.economy.getGold() : (this.saveData.gold || 0);
      const completed = this.quests.getCompletedCount();
      const orders = this.quests.getActiveOrders();

      panel.texts.gold.setText('金币 ' + gold + 'G');
      panel.texts.sub.setText('已完成 ' + completed + ' 单 · 把背包里的农作物交给小林，就能领取金币奖励');

      PTS.PixelDrawing.pixelRect(g, 74, 62, 820, 496, PTS.COLORS.woodShadow, 0.35, 12);
      PTS.PixelDrawing.pixelRect(g, QUEST_PANEL.x, QUEST_PANEL.y, QUEST_PANEL.w, QUEST_PANEL.h, PTS.COLORS.woodDeep, 1, 12);
      PTS.PixelDrawing.pixelRect(g, QUEST_PANEL.x + 6, QUEST_PANEL.y + 6, QUEST_PANEL.w - 12, QUEST_PANEL.h - 12, PTS.COLORS.cream, 1, 10);
      g.fillStyle(PTS.COLORS.wood, 0.35);
      g.fillRect(104, 136, 752, 2);
      g.fillRect(104, 480, 752, 2);

      const hits = [];
      for (let i = 0; i < QUEST_CARDS.length; i++) {
        const card = QUEST_CARDS[i];
        const order = orders[i] || null;
        const t = panel.texts.cards[i];

        PTS.PixelDrawing.pixelRect(g, card.x + 2, card.y + 3, card.w, card.h, PTS.COLORS.woodShadow, 0.2, 10);
        PTS.PixelDrawing.pixelRect(g, card.x, card.y, card.w, card.h, PTS.COLORS.woodDark, 1, 10);
        PTS.PixelDrawing.pixelRect(g, card.x + 4, card.y + 4, card.w - 8, card.h - 8, 0xFFF7E2, 1, 8);
        g.fillStyle(PTS.COLORS.wood, 0.25);
        g.fillRect(card.x + 20, card.y + card.h - 16, card.w - 40, 2);

        if (!order) {
          t.title.setText('暂无订单');
          t.desc.setText('小林正在准备新的收购订单，稍后再来看看吧。');
          t.req.setText('');
          t.reward.setText('');
          t.status.setText('');
          t.btn.setText('');
          t.btn.setVisible(false);
          continue;
        }
        t.btn.setText('交付订单');
        t.btn.setVisible(true);
        t.title.setText(order.title);
        t.desc.setText(order.desc);
        t.req.setText('需求：' + order.progressText);
        t.req.setColor(order.canComplete ? '#5E8F52' : '#6E4B36');
        t.reward.setText('奖励：' + order.reward + 'G');

        /* 可交付状态圆标 */
        const cx = card.x + 548;
        const cy = card.y + 73;
        if (order.canComplete) {
          PTS.PixelDrawing.pixelCircle(g, cx, cy, 17, 2, PTS.COLORS.grassDeep, 1);
          PTS.PixelDrawing.pixelCircle(g, cx, cy, 13, 2, PTS.COLORS.grass, 1);
          g.fillStyle(0xFFF7E2, 1);
          g.fillRect(cx - 8, cy - 1, 4, 4);
          g.fillRect(cx - 4, cy + 3, 4, 4);
          g.fillRect(cx, cy - 2, 4, 4);
          g.fillRect(cx + 4, cy - 6, 4, 4);
        } else {
          PTS.PixelDrawing.pixelCircle(g, cx, cy, 17, 2, 0x9A8A78, 1);
          PTS.PixelDrawing.pixelCircle(g, cx, cy, 13, 2, 0xE4D8BE, 1);
          g.fillStyle(0x9A8A78, 1);
          g.fillRect(cx - 6, cy - 4, 3, 3);
          g.fillRect(cx - 1, cy - 4, 3, 3);
          g.fillRect(cx + 4, cy - 4, 3, 3);
        }
        t.status.setText(order.canComplete ? '可交付' : '未集齐');
        t.status.setColor(order.canComplete ? '#5E8F52' : '#A08C76');

        const rect = { x: card.x + QUEST_DELIVER.dx, y: card.y + QUEST_DELIVER.dy, w: QUEST_DELIVER.w, h: QUEST_DELIVER.h };
        this.drawBagButton(g, rect, order.canComplete ? 'primary' : 'disabled');
        t.btn.setColor(order.canComplete ? '#4A2E20' : '#A08C76');
        hits.push({ type: 'deliver', orderId: order.id, x: rect.x, y: rect.y, w: rect.w, h: rect.h });
      }

      this.drawBagButton(g, QUEST_CLOSE_RECT, 'normal');
      hits.push({ type: 'close', x: QUEST_CLOSE_RECT.x, y: QUEST_CLOSE_RECT.y, w: QUEST_CLOSE_RECT.w, h: QUEST_CLOSE_RECT.h });
      panel.hitRects = hits;
    }

    handleQuestPointer(pointer) {
      const panel = this.questPanel;
      if (!panel || !panel.open) return;
      let hit = null;
      for (let i = 0; i < panel.hitRects.length; i++) {
        const r = panel.hitRects[i];
        if (pointer.x >= r.x && pointer.x <= r.x + r.w && pointer.y >= r.y && pointer.y <= r.y + r.h) {
          hit = r;
          break;
        }
      }
      if (!hit) {
        /* 点击面板外区域关闭订单面板 */
        if (pointer.x < QUEST_PANEL.x || pointer.x > QUEST_PANEL.x + QUEST_PANEL.w ||
            pointer.y < QUEST_PANEL.y || pointer.y > QUEST_PANEL.y + QUEST_PANEL.h) {
          this.closeQuestPanel();
        }
        return;
      }
      if (hit.type === 'close') {
        this.closeQuestPanel();
        return;
      }
      if (hit.type === 'deliver') this.deliverQuestOrder(hit.orderId);
    }

    /* 交付订单：防重复结算（160ms 同按钮节流 + 结算锁 + QuestSystem requestId 幂等） */
    deliverQuestOrder(orderId) {
      if (!this.quests || this._questSettling) return;
      const now = performance.now();
      if (this._lastQuestHit === orderId && now - this._lastQuestAt < 160) return;
      this._lastQuestHit = orderId;
      this._lastQuestAt = now;
      this._questSettling = true;
      try {
        const requestId = 'quest-' + orderId + '-' + (++this._questSeq);
        const res = this.quests.completeOrder(orderId, requestId);
        if (res.ok) {
          this.persist();
          PTS.AudioManager.playSfx('harvest');
          PTS.OverlayUI.showToast(res.message, 2200);
        } else {
          PTS.AudioManager.playSfx('error');
          PTS.OverlayUI.showToast(res.message, 1800);
        }
        this.refreshQuestPanel();
        this.updateDayText();
        this.refreshToolbar();
      } finally {
        this._questSettling = false;
      }
    }

    /* ------------------------------ 农场装饰布置模式（半透明预览 / 放置 / 移动 / 收回） ------------------------------ */

    createPlacementUI() {
      const self = this;
      const ui = { active: false, hitRects: [], objects: [], g: null, texts: {} };
      this.placementUI = ui;

      const g = this.add.graphics().setDepth(38).setVisible(false);
      ui.g = g;
      ui.objects.push(g);

      const mk = function (x, y, text, fontSize, color, ox, oy) {
        const t = self.add.text(x, y, text, {
          fontFamily: PTS.FONT_CN, fontSize: fontSize, fontStyle: 'bold',
          color: color, letterSpacing: 0.3, padding: { top: 2, bottom: 2 }
        }).setOrigin(ox, oy).setDepth(40).setVisible(false);
        ui.objects.push(t);
        return t;
      };

      ui.texts.hint = mk(36, 604, '', '14px', '#5A3D2B', 0, 0.5);
      ui.texts.moveLabel = mk(PLACE_BTN_MOVE.x + PLACE_BTN_MOVE.w / 2, PLACE_BTN_MOVE.y + PLACE_BTN_MOVE.h / 2, '移动', '18px', '#4A2E20', 0.5, 0.5);
      ui.texts.removeLabel = mk(PLACE_BTN_REMOVE.x + PLACE_BTN_REMOVE.w / 2, PLACE_BTN_REMOVE.y + PLACE_BTN_REMOVE.h / 2, '收回', '18px', '#4A2E20', 0.5, 0.5);
      ui.texts.exitLabel = mk(PLACE_BTN_EXIT.x + PLACE_BTN_EXIT.w / 2, PLACE_BTN_EXIT.y + PLACE_BTN_EXIT.h / 2, '退出布置', '16px', '#5A3D2B', 0.5, 0.5);

      for (let i = 0; i < ui.objects.length; i++) this.hudObjects.push(ui.objects[i]);
    }

    /* 重绘布置控制栏（按钮状态、提示、已选装饰名）；不激活时隐藏 */
    refreshPlacementUI() {
      const ui = this.placementUI;
      const deco = this.decorations;
      if (!ui || !deco) return;
      if (!deco.isActive()) {
        if (ui.active) {
          ui.active = false;
          ui.g.clear();
          for (let i = 0; i < ui.objects.length; i++) ui.objects[i].setVisible(false);
        }
        return;
      }
      if (!ui.active) {
        ui.active = true;
        for (let i = 0; i < ui.objects.length; i++) ui.objects[i].setVisible(true);
      }
      const g = ui.g;
      g.clear();
      PTS.PixelDrawing.pixelRect(g, 18, 576, 928, 60, PTS.COLORS.woodShadow, 0.3, 8);
      PTS.PixelDrawing.pixelRect(g, 14, 572, 932, 60, PTS.COLORS.woodDark, 1, 8);
      PTS.PixelDrawing.pixelRect(g, 18, 576, 924, 52, PTS.COLORS.cream, 1, 6);

      const holding = deco.getHolding();
      const selected = deco.getSelected();
      const hover = deco.getHoverTile();
      const canAct = !holding && !!selected;

      this.drawBagButton(g, PLACE_BTN_MOVE, canAct ? 'primary' : 'disabled');
      this.drawBagButton(g, PLACE_BTN_REMOVE, canAct ? 'primary' : 'disabled');
      this.drawBagButton(g, PLACE_BTN_EXIT, 'normal');
      ui.texts.moveLabel.setColor(canAct ? '#4A2E20' : '#A08C76');
      ui.texts.removeLabel.setColor(canAct ? '#4A2E20' : '#A08C76');
      ui.texts.exitLabel.setColor('#4A2E20');

      let hint = '';
      let shortStatus = '';
      if (holding) {
        const name = PTS.itemName(holding.itemId);
        if (hover) {
          if (hover.valid) {
            hint = '正在布置「' + name + '」 · 点击绿色地块放置 · Esc 取消';
            shortStatus = '布置模式 · 点击绿色地块放置';
          } else {
            hint = '正在布置「' + name + '」 · ' + hover.reason + ' · Esc 取消';
            shortStatus = hover.reason;
          }
        } else {
          hint = '正在布置「' + name + '」 · 移动鼠标到空地显示预览 · Esc 取消';
          shortStatus = '布置模式 · 移动鼠标预览';
        }
      } else if (selected) {
        const name = PTS.itemName(selected.itemId);
        hint = '已选中「' + name + '」 · 点击「移动」重新摆放，或「收回」放回背包';
        shortStatus = '已选中「' + name + '」';
      } else {
        hint = '布置模式 · 点击地图上已摆放的装饰，可选中后移动或收回';
        shortStatus = '布置模式 · 点击已有装饰选中';
      }
      ui.texts.hint.setText(hint);

      ui.hitRects = [
        { type: 'move', x: PLACE_BTN_MOVE.x, y: PLACE_BTN_MOVE.y, w: PLACE_BTN_MOVE.w, h: PLACE_BTN_MOVE.h },
        { type: 'remove', x: PLACE_BTN_REMOVE.x, y: PLACE_BTN_REMOVE.y, w: PLACE_BTN_REMOVE.w, h: PLACE_BTN_REMOVE.h },
        { type: 'exit', x: PLACE_BTN_EXIT.x, y: PLACE_BTN_EXIT.y, w: PLACE_BTN_EXIT.w, h: PLACE_BTN_EXIT.h }
      ];
      this.setStatus(shortStatus);
    }

    getPlacementHitAt(px, py) {
      const ui = this.placementUI;
      if (!ui || !ui.active) return null;
      for (let i = 0; i < ui.hitRects.length; i++) {
        const r = ui.hitRects[i];
        if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return r;
      }
      return null;
    }

    /* 进入布置模式：itemId 为空表示空手进入（可选择已有装饰），否则从背包扣除并手持该装饰 */
    enterDecorationMode(itemId) {
      if (!this.decorations) return;
      if (this.transitioning || this.sleeping) return;
      if (this.dialogue && this.dialogue.isOpen()) return;
      if (this.questPanel && this.questPanel.open) return;
      if (this.decorations.isActive()) return;
      if (itemId && (!this.inventory || this.inventory.countOf(itemId) <= 0)) {
        PTS.AudioManager.playSfx('error');
        PTS.OverlayUI.showToast('数量为0，无法使用', 1700);
        return;
      }
      this.hideBackpackSilently();
      this.clearNpcPrompt();
      this.clearToolbarHover();
      this.setToolbarVisible(false);
      if (this.crops) this.crops.setHover(null, null);

      let res = null;
      if (itemId) {
        res = this.decorations.enterWithItem(itemId);
        if (!res.ok) {
          this.setToolbarVisible(true);
          PTS.AudioManager.playSfx('error');
          PTS.OverlayUI.showToast(res.message, 1700);
          return;
        }
      } else {
        this.decorations.enterMode();
      }
      PTS.AudioManager.playSfx('click');
      this.refreshPlacementUI();
      if (res && res.message) PTS.OverlayUI.showToast(res.message, 1600);
    }

    /* 退出布置模式：恢复底部工具栏与角色控制；未放置的装饰自动放回背包 */
    exitDecorationMode() {
      const deco = this.decorations;
      if (!deco || !deco.isActive()) return;
      const res = deco.exitMode();
      const ui = this.placementUI;
      if (ui && ui.active) {
        ui.active = false;
        ui.g.clear();
        for (let i = 0; i < ui.objects.length; i++) ui.objects[i].setVisible(false);
      }
      this.setToolbarVisible(true);
      PTS.AudioManager.playSfx('click');
      this.refreshToolbar();
      this.persist();
      PTS.OverlayUI.showToast(res.message || '已退出布置模式', 1700);
      if (this.input && this.input.activePointer) {
        this.handlePointerMove(this.input.activePointer);
      } else {
        this.setStatus(this.defaultStatus());
      }
    }

    handleDecorationPointerDown(pointer) {
      const deco = this.decorations;
      if (!deco || !deco.isActive()) return;

      /* 底部布置控制栏按钮 */
      if (pointer.y >= 560) {
        const hit = this.getPlacementHitAt(pointer.x, pointer.y);
        if (!hit) return;
        if (hit.type === 'exit') {
          this.exitDecorationMode();
          return;
        }
        if (hit.type === 'move' || hit.type === 'remove') {
          const res = hit.type === 'move' ? deco.beginMoveSelected() : deco.removeSelected();
          if (res.ok) {
            PTS.AudioManager.playSfx('click');
            PTS.OverlayUI.showToast(res.message, 1700);
          } else {
            PTS.AudioManager.playSfx('error');
            PTS.OverlayUI.showToast(res.message, 1600);
          }
          this.refreshPlacementUI();
          return;
        }
        return;
      }

      /* 点击地图：放置 / 选中已有装饰 */
      const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const tile = this.map.worldToTile(point.x, point.y);
      const res = deco.handleTileClick(tile.col, tile.row);
      if (res) {
        if (res.silent) {
          if (res.ok) PTS.AudioManager.playSfx('hover');
        } else if (res.message) {
          if (res.ok) {
            PTS.AudioManager.playSfx('click');
            PTS.OverlayUI.showToast(res.message, 1600);
          } else {
            PTS.AudioManager.playSfx('error');
            PTS.OverlayUI.showToast(res.message, 1700);
          }
        }
      }
      if (!res || !res.silent) this.refreshPlacementUI();
    }

    goToShop() {
      if (this.transitioning || this.sleeping) return;
      if ((this.backpack && this.backpack.open) || (this.questPanel && this.questPanel.open)) return;
      if (this.decorations && this.decorations.isActive()) return;
      this.transitioning = true;
      this.persist();
      this.cameras.main.fadeOut(220, 244, 233, 202);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start('ShopScene', { save: this.saveData });
      });
    }

    /* 阿澈的装饰商店 */
    goToDecorationShop() {
      if (this.transitioning || this.sleeping) return;
      if ((this.backpack && this.backpack.open) || (this.questPanel && this.questPanel.open)) return;
      if (this.decorations && this.decorations.isActive()) return;
      this.transitioning = true;
      this.persist();
      this.cameras.main.fadeOut(220, 244, 233, 202);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start('DecorationShopScene', { save: this.saveData });
      });
    }

    persist() {
      if (!this.saveData) return false;
      this.syncPlayerState();
      this.syncCatState();
      const ok = PTS.SaveSystem.saveGame(this.saveData);
      if (ok) PTS.loadedSave = this.saveData;
      return ok;
    }

    /* 地图 / NPC / 装饰变更后刷新玩家碰撞矩形（地图碰撞层本身不变） */
    refreshCollisions() {
      if (this.player && this.map) {
        const rects = this.map.getSolidRects();
        if (this.npcs && this.npcs.length) {
          for (let i = 0; i < this.npcs.length; i++) rects.push(this.npcs[i].getSolidRect());
        }
        if (this.decorations && this.decorations.getSolidRects) {
          const decoRects = this.decorations.getSolidRects();
          for (let i = 0; i < decoRects.length; i++) rects.push(decoRects[i]);
        }
        this.player.obstacles = rects;
      }
    }

    /* Esc：优先取消对话 / 关闭弹窗 / 退出布置模式，最后返回主菜单 */
    handleBack() {
      if (this.transitioning || this.sleeping) return;
      if (this.dialogue && this.dialogue.isOpen()) {
        this.dialogue.cancel();
        this.setStatus(this.defaultStatus());
        return;
      }
      if (this.backpack && this.backpack.open) {
        this.closeBackpack();
        return;
      }
      if (this.questPanel && this.questPanel.open) {
        this.closeQuestPanel();
        return;
      }
      if (this.decorations && this.decorations.isActive()) {
        this.exitDecorationMode();
        return;
      }
      /* 返回主菜单前保存当前进度（含玩家位置） */
      this.persist();
      this.transitioning = true;
      this.cameras.main.fadeOut(220, 244, 233, 202);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start('MenuScene');
      });
    }

    update(time, delta) {
      /* 对话 / 背包 / 订单面板 / 布置模式打开时暂停角色移动与 NPC 提示 */
      const modalOpen = (this.dialogue && this.dialogue.isOpen()) ||
        (this.backpack && this.backpack.open) ||
        (this.questPanel && this.questPanel.open) ||
        (this.decorations && this.decorations.isActive());
      if (modalOpen) {
        if (this.nearbyNpc) this.clearNpcPrompt();
        this.nearbyCat = false;
        if (this.cat) this.cat.setNear(false);
        return;
      }
      if (this.player) this.player.update(delta);
      if (this.cat) this.cat.update(delta, this.player);
      if (this.zzz) this.zzz.setVisible(this.cat ? this.cat.mode === 'rest' : true);
      this.updateNearbyCat();
      this.updateNearbyNpc();
    }

    onShutdown() {
      if (this._beforeUnloadHandler) {
        window.removeEventListener('beforeunload', this._beforeUnloadHandler);
        this._beforeUnloadHandler = null;
      }
      if (this.input) {
        this.input.off('pointermove', this.handlePointerMove, this);
        this.input.off('pointerdown', this.handlePointerDown, this);
      }
      this.player = null;
      this.map = null;
      this.crops = null;
      this.inventory = null;
      this.economy = null;
      this.time = null;
      this.backpack = null;
      this.quests = null;
      this.questPanel = null;
      this.decorations = null;
      this.placementUI = null;
      this.dialogue = null;
      this.npcs = [];
      this.nearbyNpc = null;
      this.cat = null;
      this.nearbyCat = false;
      this.zzz = null;
      this.uiCamera = null;
      this.toolbarBg = null;
      this.toolbarButtons = [];
      this.dayText = null;
      this.goldText = null;
      this.weatherG = null;
      this.statusText = null;
      this.saveBtn = null;
      this.worldObjects = [];
      this.hudObjects = [];
    }
  }

  FarmScene.SPAWN = SPAWN;
  FarmScene.CAMERA_ZOOM = CAMERA_ZOOM;

  PTS.FarmScene = FarmScene;
})();
