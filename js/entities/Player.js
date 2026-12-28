/* ==========================================================================
   玩家角色 Player（Phaser.GameObjects.Sprite 封装）
   功能：
   - 男女角色：女=米色背带裤 + 白衬衫 + 草帽 + 小背包；男=浅绿色衬衫 + 棕色长裤 + 草帽 + 小背包
   - 四方向（下/左/右/上）站立帧 + 3 帧行走动画（每方向共 4 帧）
   - WASD 与方向键移动，对角速度归一化，男女移动速度一致
   - 与矩形障碍物（树木、房屋、栅栏等）分轴碰撞，可贴墙滑动

   ===== 正式 Sprite Sheet 规格（缺少素材时使用本文件内的程序化占位角色，不引用外部图片）=====
   - 单帧尺寸：32 × 48 px；整张表：128 × 192 px（4 列 × 4 行）
   - 列排列：第 1 列 = 站立帧(stand)；第 2~4 列 = 行走帧 1 / 2 / 3
   - 行排列：第 1 行 = 朝下 down；第 2 行 = 朝左 left；第 3 行 = 朝右 right；第 4 行 = 朝上 up
   - 建议文件：assets/sprites/player-female.png、assets/sprites/player-male.png（透明背景 PNG）
   - 接入正式素材：在场景 preload 中用 this.load.image('pts-player-female', 'assets/sprites/player-female.png')
     加载后调用 Player.ensureTextures(scene)，会自动按上方网格建立统一的命名帧
     （down-0..3 / left-0..3 / right-0..3 / up-0..3），无需改动动画与游戏逻辑。
   ========================================================================== */

(function () {
  const FRAME_W = 32;
  const FRAME_H = 48;
  const SHEET_COLS = 4;
  const SHEET_ROWS = 4;
  const SHEET_W = FRAME_W * SHEET_COLS;
  const SHEET_H = FRAME_H * SHEET_ROWS;

  /* 行顺序与正式素材规格一致 */
  const DIRS = ['down', 'left', 'right', 'up'];
  const TEX_KEYS = { female: 'pts-player-female', male: 'pts-player-male' };

  /* 男女移动速度一致（像素/秒） */
  const MOVE_SPEED = 140;
  const WALK_FPS = 8;

  /* 占位角色配色（与规范六色保持同一色系） */
  const COLOR = {
    skin: '#F6D3A8',
    skinShade: '#E2B58A',
    hair: '#8A5F42',
    hairDark: '#5E4232',
    eye: '#4E3626',
    mouth: '#C98F6B',
    blush: '#E9A9A1',
    straw: '#E9CD86',
    strawLight: '#F4E1A6',
    strawShade: '#C29B58',
    band: '#B88962',
    white: '#FFFBF0',
    whiteShade: '#E4DCC6',
    lightGreen: '#C5DDA0',
    lightGreenShade: '#A3C67F',
    beige: '#E7D4AC',
    beigeShade: '#C9B283',
    brownPants: '#9A6B45',
    brownPantsShade: '#7A5238',
    pack: '#B88962',
    packLight: '#D2A87F',
    packDark: '#8A5F42',
    shoe: '#6E4B36',
    shoeLight: '#8A5F42'
  };

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function cloth(gender) {
    const girl = gender === 'female';
    return {
      girl: girl,
      shirt: girl ? COLOR.white : COLOR.lightGreen,
      shirtShade: girl ? COLOR.whiteShade : COLOR.lightGreenShade,
      pants: girl ? COLOR.beige : COLOR.brownPants,
      pantsShade: girl ? COLOR.beigeShade : COLOR.brownPantsShade
    };
  }

  function drawShadow(ctx, ox, oy) {
    /* 与 NPC / 橘猫统一的暖棕软阴影，让角色稳稳贴在地面上 */
    ctx.fillStyle = 'rgba(78, 59, 42, 0.24)';
    ctx.fillRect(ox + 7, oy + 45, 18, 3);
    ctx.fillStyle = 'rgba(78, 59, 42, 0.16)';
    ctx.fillRect(ox + 9, oy + 48, 14, 1);
  }

  /* 草帽（正/背面共用） */
  function drawHatFront(ctx, ox, oy, girl) {
    px(ctx, ox + 10, oy + 4, 12, 5, COLOR.straw);
    px(ctx, ox + 11, oy + 4, 4, 2, COLOR.strawLight);
    px(ctx, ox + 18, oy + 4, 4, 5, COLOR.strawShade);
    px(ctx, ox + 9, oy + 8, 14, 2, COLOR.band);
    if (girl) px(ctx, ox + 21, oy + 7, 3, 3, COLOR.blush);
    px(ctx, ox + 4, oy + 10, 24, 3, COLOR.straw);
    px(ctx, ox + 4, oy + 13, 24, 1, COLOR.strawShade);
    px(ctx, ox + 6, oy + 10, 12, 1, COLOR.strawLight);
  }

  /* 正面/背面双腿与鞋（frame: 0 站立, 1 左脚, 2 过渡, 3 右脚） */
  function drawLegsFront(ctx, ox, oy, c, frame) {
    const leftLift = frame === 1 ? 2 : 0;
    const rightLift = frame === 3 ? 2 : 0;
    /* 左腿 */
    px(ctx, ox + 9, oy + 33, 6, 9 - leftLift, c.pants);
    px(ctx, ox + 13, oy + 33, 2, 9 - leftLift, c.pantsShade);
    px(ctx, ox + 8, oy + 42 - leftLift, 8, 4, COLOR.shoe);
    px(ctx, ox + 8, oy + 42 - leftLift, 8, 1, COLOR.shoeLight);
    /* 右腿 */
    px(ctx, ox + 17, oy + 33, 6, 9 - rightLift, c.pants);
    px(ctx, ox + 21, oy + 33, 2, 9 - rightLift, c.pantsShade);
    px(ctx, ox + 16, oy + 42 - rightLift, 8, 4, COLOR.shoe);
    px(ctx, ox + 16, oy + 42 - rightLift, 8, 1, COLOR.shoeLight);
  }

  /* 朝下（正面） */
  function drawFront(ctx, ox, oy, gender, frame) {
    const c = cloth(gender);
    const swing = frame === 1 ? 2 : (frame === 3 ? -2 : 0);
    drawShadow(ctx, ox, oy);

    drawLegsFront(ctx, ox, oy, c, frame);

    /* 裤腰 / 背带裤腰 */
    px(ctx, ox + 9, oy + 32, 14, 3, c.pants);
    px(ctx, ox + 20, oy + 32, 3, 3, c.pantsShade);

    /* 小背包两侧露出 */
    px(ctx, ox + 5, oy + 24, 3, 7, COLOR.pack);
    px(ctx, ox + 24, oy + 24, 3, 7, COLOR.pack);
    px(ctx, ox + 5, oy + 30, 3, 1, COLOR.packDark);
    px(ctx, ox + 24, oy + 30, 3, 1, COLOR.packDark);

    /* 上衣 */
    px(ctx, ox + 9, oy + 22, 14, 11, c.shirt);
    px(ctx, ox + 20, oy + 22, 3, 11, c.shirtShade);

    if (c.girl) {
      /* 米色背带裤：背带 + 胸兜 + 纽扣 */
      px(ctx, ox + 11, oy + 22, 2, 4, c.pants);
      px(ctx, ox + 19, oy + 22, 2, 4, c.pants);
      px(ctx, ox + 12, oy + 25, 8, 9, c.pants);
      px(ctx, ox + 18, oy + 25, 2, 9, c.pantsShade);
      px(ctx, ox + 12, oy + 25, 1, 1, COLOR.packDark);
      px(ctx, ox + 19, oy + 25, 1, 1, COLOR.packDark);
    } else {
      /* 浅绿色衬衫：奶油白衣领 */
      px(ctx, ox + 13, oy + 22, 3, 2, '#F4E9CA');
      px(ctx, ox + 16, oy + 22, 3, 2, '#F4E9CA');
      px(ctx, ox + 16, oy + 22, 1, 2, c.shirtShade);
    }

    /* 背包肩带 */
    px(ctx, ox + 10, oy + 22, 1, 6, COLOR.packDark);
    px(ctx, ox + 21, oy + 22, 1, 6, COLOR.packDark);

    /* 袖子与手臂摆动 */
    px(ctx, ox + 6, oy + 23, 4, 8, c.shirt);
    px(ctx, ox + 22, oy + 23, 4, 8, c.shirt);
    px(ctx, ox + 6, oy + 29, 4, 2, c.shirtShade);
    px(ctx, ox + 22, oy + 29, 4, 2, c.shirtShade);
    px(ctx, ox + 6, oy + 31 + swing, 4, 3, COLOR.skin);
    px(ctx, ox + 22, oy + 31 - swing, 4, 3, COLOR.skin);

    /* 脖子与头发底层 */
    px(ctx, ox + 14, oy + 20, 4, 2, COLOR.skinShade);
    px(ctx, ox + 9, oy + 13, 14, 5, COLOR.hairDark);
    if (c.girl) {
      /* 女孩长发 */
      px(ctx, ox + 7, oy + 15, 3, 10, COLOR.hair);
      px(ctx, ox + 22, oy + 15, 3, 10, COLOR.hair);
      px(ctx, ox + 7, oy + 23, 3, 2, COLOR.hairDark);
      px(ctx, ox + 22, oy + 23, 3, 2, COLOR.hairDark);
    } else {
      px(ctx, ox + 9, oy + 15, 2, 5, COLOR.hair);
      px(ctx, ox + 21, oy + 15, 2, 5, COLOR.hair);
    }

    /* 脸部 */
    px(ctx, ox + 11, oy + 14, 10, 7, COLOR.skin);
    px(ctx, ox + 12, oy + 16, 2, 2, COLOR.eye);
    px(ctx, ox + 18, oy + 16, 2, 2, COLOR.eye);
    px(ctx, ox + 11, oy + 19, 2, 1, COLOR.blush);
    px(ctx, ox + 19, oy + 19, 2, 1, COLOR.blush);
    px(ctx, ox + 15, oy + 20, 2, 1, COLOR.mouth);

    drawHatFront(ctx, ox, oy, c.girl);
  }

  /* 朝上（背面） */
  function drawBack(ctx, ox, oy, gender, frame) {
    const c = cloth(gender);
    const swing = frame === 1 ? 2 : (frame === 3 ? -2 : 0);
    drawShadow(ctx, ox, oy);

    drawLegsFront(ctx, ox, oy, c, frame);

    px(ctx, ox + 9, oy + 32, 14, 3, c.pants);
    px(ctx, ox + 20, oy + 32, 3, 3, c.pantsShade);

    /* 上衣背面与手臂 */
    px(ctx, ox + 9, oy + 22, 14, 11, c.shirt);
    px(ctx, ox + 20, oy + 22, 3, 11, c.shirtShade);
    px(ctx, ox + 6, oy + 23, 4, 8, c.shirt);
    px(ctx, ox + 22, oy + 23, 4, 8, c.shirt);
    px(ctx, ox + 6, oy + 29, 4, 2, c.shirtShade);
    px(ctx, ox + 22, oy + 29, 4, 2, c.shirtShade);
    px(ctx, ox + 6, oy + 31 + swing, 4, 3, COLOR.skin);
    px(ctx, ox + 22, oy + 31 - swing, 4, 3, COLOR.skin);

    /* 小背包（背面完整可见） */
    px(ctx, ox + 12, oy + 21, 2, 3, COLOR.packDark);
    px(ctx, ox + 18, oy + 21, 2, 3, COLOR.packDark);
    px(ctx, ox + 10, oy + 23, 12, 12, COLOR.pack);
    px(ctx, ox + 10, oy + 23, 12, 4, COLOR.packLight);
    px(ctx, ox + 10, oy + 27, 12, 1, COLOR.packDark);
    px(ctx, ox + 12, oy + 29, 8, 5, COLOR.packDark);
    px(ctx, ox + 12, oy + 29, 8, 4, COLOR.pack);
    px(ctx, ox + 15, oy + 29, 2, 3, '#F4E9CA');
    px(ctx, ox + 10, oy + 33, 12, 2, COLOR.packDark);

    /* 后脑头发 */
    px(ctx, ox + 9, oy + 13, 14, 10, COLOR.hairDark);
    if (c.girl) {
      px(ctx, ox + 8, oy + 14, 16, 12, COLOR.hairDark);
      px(ctx, ox + 10, oy + 16, 4, 7, COLOR.hair);
      px(ctx, ox + 18, oy + 16, 3, 7, COLOR.hair);
      px(ctx, ox + 9, oy + 25, 14, 2, COLOR.hair);
    } else {
      px(ctx, ox + 11, oy + 15, 4, 5, COLOR.hair);
      px(ctx, ox + 17, oy + 15, 4, 5, COLOR.hair);
    }

    drawHatFront(ctx, ox, oy, c.girl);
  }

  /* 朝左（侧面；朝右通过水平镜像复用） */
  function drawSide(ctx, ox, oy, gender, frame) {
    const c = cloth(gender);
    const armSwing = frame === 1 ? -2 : (frame === 3 ? 2 : 0);
    drawShadow(ctx, ox, oy);

    /* 双腿与鞋 */
    if (frame === 0 || frame === 2) {
      px(ctx, ox + 11, oy + 33, 9, 9, c.pants);
      px(ctx, ox + 17, oy + 33, 3, 9, c.pantsShade);
      px(ctx, ox + 8, oy + 42, 12, 4, COLOR.shoe);
      px(ctx, ox + 8, oy + 42, 5, 1, COLOR.shoeLight);
    } else if (frame === 1) {
      /* 后腿抬起 */
      px(ctx, ox + 15, oy + 33, 6, 8, c.pantsShade);
      px(ctx, ox + 15, oy + 41, 9, 4, COLOR.shoe);
      px(ctx, ox + 15, oy + 41, 4, 1, COLOR.shoeLight);
      /* 前腿迈出 */
      px(ctx, ox + 9, oy + 33, 6, 9, c.pants);
      px(ctx, ox + 4, oy + 42, 11, 4, COLOR.shoe);
      px(ctx, ox + 4, oy + 42, 5, 1, COLOR.shoeLight);
    } else {
      /* 换另一条腿前迈（步幅略有变化） */
      px(ctx, ox + 15, oy + 33, 6, 9, c.pants);
      px(ctx, ox + 16, oy + 40, 9, 4, COLOR.shoe);
      px(ctx, ox + 16, oy + 40, 4, 1, COLOR.shoeLight);
      px(ctx, ox + 10, oy + 33, 6, 9, c.pantsShade);
      px(ctx, ox + 6, oy + 42, 11, 4, COLOR.shoe);
      px(ctx, ox + 6, oy + 42, 5, 1, COLOR.shoeLight);
    }

    /* 腰部 */
    px(ctx, ox + 10, oy + 31, 11, 3, c.pants);
    px(ctx, ox + 18, oy + 31, 3, 3, c.pantsShade);

    /* 小背包在身后（右侧） */
    px(ctx, ox + 20, oy + 24, 6, 10, COLOR.pack);
    px(ctx, ox + 20, oy + 24, 6, 3, COLOR.packLight);
    px(ctx, ox + 24, oy + 26, 2, 8, COLOR.packDark);
    px(ctx, ox + 20, oy + 33, 6, 2, COLOR.packDark);
    px(ctx, ox + 18, oy + 23, 2, 8, COLOR.packDark);

    /* 侧面上衣 */
    px(ctx, ox + 10, oy + 22, 11, 11, c.shirt);
    px(ctx, ox + 18, oy + 22, 3, 11, c.shirtShade);
    if (c.girl) {
      px(ctx, ox + 10, oy + 25, 5, 8, c.pants);
      px(ctx, ox + 13, oy + 25, 2, 8, c.pantsShade);
      px(ctx, ox + 12, oy + 22, 2, 4, c.pants);
      px(ctx, ox + 11, oy + 25, 1, 1, COLOR.packDark);
    } else {
      px(ctx, ox + 10, oy + 22, 3, 2, '#F4E9CA');
    }

    /* 手臂 */
    px(ctx, ox + 12 + armSwing, oy + 24, 4, 8, c.shirt);
    px(ctx, ox + 12 + armSwing, oy + 30, 4, 2, c.shirtShade);
    px(ctx, ox + 12 + armSwing, oy + 32, 4, 3, COLOR.skin);

    /* 侧脸 */
    px(ctx, ox + 9, oy + 14, 8, 7, COLOR.skin);
    px(ctx, ox + 8, oy + 17, 1, 2, COLOR.skinShade);
    px(ctx, ox + 11, oy + 16, 2, 2, COLOR.eye);
    px(ctx, ox + 10, oy + 19, 2, 1, COLOR.blush);
    px(ctx, ox + 9, oy + 20, 2, 1, COLOR.mouth);

    /* 侧脸头发 */
    px(ctx, ox + 15, oy + 13, 7, c.girl ? 13 : 9, COLOR.hairDark);
    px(ctx, ox + 10, oy + 13, 9, 2, COLOR.hair);
    px(ctx, ox + 14, oy + 15, 3, 4, COLOR.hair);
    if (c.girl) {
      px(ctx, ox + 18, oy + 16, 3, 8, COLOR.hair);
      px(ctx, ox + 15, oy + 25, 6, 2, COLOR.hairDark);
    }

    /* 草帽（侧面） */
    px(ctx, ox + 10, oy + 4, 11, 5, COLOR.straw);
    px(ctx, ox + 11, oy + 4, 4, 2, COLOR.strawLight);
    px(ctx, ox + 18, oy + 4, 3, 5, COLOR.strawShade);
    px(ctx, ox + 9, oy + 8, 13, 2, COLOR.band);
    if (c.girl) px(ctx, ox + 21, oy + 7, 4, 3, COLOR.blush);
    px(ctx, ox + 4, oy + 10, 24, 3, COLOR.straw);
    px(ctx, ox + 4, oy + 13, 24, 1, COLOR.strawShade);
    px(ctx, ox + 6, oy + 10, 12, 1, COLOR.strawLight);
  }

  /* 绘制整张 128×192 占位角色表 */
  function drawSheet(ctx, gender) {
    ctx.imageSmoothingEnabled = false;
    for (let row = 0; row < SHEET_ROWS; row++) {
      const dir = DIRS[row];
      for (let col = 0; col < SHEET_COLS; col++) {
        const ox = col * FRAME_W;
        const oy = row * FRAME_H;
        if (dir === 'right') {
          /* 朝右 = 朝左水平镜像 */
          ctx.save();
          ctx.translate(ox + FRAME_W, oy);
          ctx.scale(-1, 1);
          drawSide(ctx, 0, 0, gender, col);
          ctx.restore();
        } else if (dir === 'left') {
          drawSide(ctx, ox, oy, gender, col);
        } else if (dir === 'down') {
          drawFront(ctx, ox, oy, gender, col);
        } else {
          drawBack(ctx, ox, oy, gender, col);
        }
      }
    }
  }

  class Player extends Phaser.GameObjects.Sprite {
    /**
     * @param {Phaser.Scene} scene 所在场景
     * @param {number} x 脚底中心 x
     * @param {number} y 脚底中心 y
     * @param {'female'|'male'} gender 角色性别
     * @param {Object} [options] { obstacles: [{x,y,w,h}], bounds: {x,y,w,h}, depth }
     */
    constructor(scene, x, y, gender, options) {
      const opts = options || {};
      const g = gender === 'male' ? 'male' : 'female';
      Player.ensureTextures(scene);
      Player.ensureAnims(scene);

      super(scene, x, y, TEX_KEYS[g], 'down-0');

      this.gender = g;
      this.textureKey = TEX_KEYS[g];
      this.facing = 'down';
      this.speed = MOVE_SPEED;
      this.obstacles = opts.obstacles || [];
      this.bounds = opts.bounds || null;
      this.overrideInput = null;
      this.isMoving = false;
      this.bodyWidth = 18;
      this.bodyHeight = 12;
      this.bodyOffsetY = 16; /* 碰撞盒底边位于脚底上方 4px */

      this.setOrigin(0.5, 1);
      this.setDepth(opts.depth === undefined ? 10 : opts.depth);

      /* 键盘：方向键 + WASD */
      this.cursors = scene.input && scene.input.keyboard ? scene.input.keyboard.createCursorKeys() : null;
      this.wasd = scene.input && scene.input.keyboard
        ? scene.input.keyboard.addKeys({ up: 'W', down: 'S', left: 'A', right: 'D' })
        : null;

      scene.add.existing(this);
    }

    /* 生成占位角色纹理（若正式素材已加载则只补充命名帧） */
    static ensureTextures(scene) {
      const genders = ['female', 'male'];
      for (let i = 0; i < genders.length; i++) {
        const gender = genders[i];
        const key = TEX_KEYS[gender];
        if (!scene.textures.exists(key)) {
          const canvasTex = scene.textures.createCanvas(key, SHEET_W, SHEET_H);
          drawSheet(canvasTex.getContext(), gender);
          canvasTex.refresh();
        }
        const tex = scene.textures.get(key);
        /* 按 4×4 网格建立统一命名帧：down-0..3 / left-0..3 / right-0..3 / up-0..3 */
        for (let row = 0; row < SHEET_ROWS; row++) {
          for (let col = 0; col < SHEET_COLS; col++) {
            const name = DIRS[row] + '-' + col;
            if (!tex.has(name)) {
              tex.add(name, 0, col * FRAME_W, row * FRAME_H, FRAME_W, FRAME_H);
            }
          }
        }
      }
    }

    /* 注册四方向行走动画（站立帧为 <dir>-0，不参与循环动画） */
    static ensureAnims(scene) {
      const genders = ['female', 'male'];
      for (let i = 0; i < genders.length; i++) {
        const gender = genders[i];
        const key = TEX_KEYS[gender];
        for (let d = 0; d < DIRS.length; d++) {
          const dir = DIRS[d];
          const animKey = 'pts-walk-' + gender + '-' + dir;
          if (scene.anims.exists(animKey)) continue;
          scene.anims.create({
            key: animKey,
            frames: [
              { key: key, frame: dir + '-1' },
              { key: key, frame: dir + '-2' },
              { key: key, frame: dir + '-3' },
              { key: key, frame: dir + '-2' }
            ],
            frameRate: WALK_FPS,
            repeat: -1
          });
        }
      }
    }

    /* 返回正式 Sprite Sheet 规格说明 */
    static getSheetSpec() {
      return {
        frameWidth: FRAME_W,
        frameHeight: FRAME_H,
        columns: SHEET_COLS,
        rows: SHEET_ROWS,
        sheetWidth: SHEET_W,
        sheetHeight: SHEET_H,
        columnOrder: ['stand', 'walk-1', 'walk-2', 'walk-3'],
        rowOrder: ['down', 'left', 'right', 'up'],
        textureKeys: { female: TEX_KEYS.female, male: TEX_KEYS.male }
      };
    }

    /* 当前碰撞盒（脚底矩形） */
    getBodyRect(x, y) {
      const px = x === undefined ? this.x : x;
      const py = y === undefined ? this.y : y;
      return {
        x: px - this.bodyWidth / 2,
        y: py - this.bodyOffsetY,
        w: this.bodyWidth,
        h: this.bodyHeight
      };
    }

    collidesAt(x, y) {
      const body = this.getBodyRect(x, y);

      /* 活动边界（可选） */
      if (this.bounds) {
        const b = this.bounds;
        if (body.x < b.x || body.y < b.y || body.x + body.w > b.x + b.w || body.y + body.h > b.y + b.h) {
          return true;
        }
      }

      /* 与障碍物（树木、房屋、栅栏等）矩形相交检测 */
      const list = this.obstacles;
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (body.x < o.x + o.w && body.x + body.w > o.x && body.y < o.y + o.h && body.y + body.h > o.y) {
          return true;
        }
      }
      return false;
    }

    /* 汇总输入：方向键 + WASD + 外部注入（测试/剧情） */
    getInputVector() {
      let left = false, right = false, up = false, down = false;
      if (this.cursors) {
        left = left || this.cursors.left.isDown;
        right = right || this.cursors.right.isDown;
        up = up || this.cursors.up.isDown;
        down = down || this.cursors.down.isDown;
      }
      if (this.wasd) {
        left = left || this.wasd.left.isDown;
        right = right || this.wasd.right.isDown;
        up = up || this.wasd.up.isDown;
        down = down || this.wasd.down.isDown;
      }
      if (this.overrideInput) {
        left = left || !!this.overrideInput.left;
        right = right || !!this.overrideInput.right;
        up = up || !!this.overrideInput.up;
        down = down || !!this.overrideInput.down;
      }
      return {
        x: (right ? 1 : 0) - (left ? 1 : 0),
        y: (down ? 1 : 0) - (up ? 1 : 0)
      };
    }

    /* 每帧更新：移动、分轴碰撞、四方向动画切换 */
    update(delta) {
      const dt = Math.min(delta, 50) / 1000;
      const input = this.getInputVector();
      const hasInput = input.x !== 0 || input.y !== 0;

      if (hasInput) {
        let dx = input.x;
        let dy = input.y;
        /* 斜向移动归一化，保证各方向速度一致 */
        if (dx !== 0 && dy !== 0) {
          dx *= Math.SQRT1_2;
          dy *= Math.SQRT1_2;
        }

        /* 四方向朝向：有左右输入优先水平朝向 */
        if (input.x < 0) this.facing = 'left';
        else if (input.x > 0) this.facing = 'right';
        else if (input.y < 0) this.facing = 'up';
        else if (input.y > 0) this.facing = 'down';

        /* 分轴移动：X 与 Y 独立检测，可沿障碍物边缘滑动 */
        const stepX = dx * this.speed * dt;
        const stepY = dy * this.speed * dt;
        if (stepX !== 0 && !this.collidesAt(this.x + stepX, this.y)) {
          this.x += stepX;
        }
        if (stepY !== 0 && !this.collidesAt(this.x, this.y + stepY)) {
          this.y += stepY;
        }

        this.isMoving = true;
        this.anims.play('pts-walk-' + this.gender + '-' + this.facing, true);
      } else if (this.isMoving) {
        /* 停止移动：切回当前方向的站立帧 */
        this.isMoving = false;
        this.anims.stop();
        this.setTexture(this.textureKey, this.facing + '-0');
      }
    }
  }

  Player.MOVE_SPEED = MOVE_SPEED;
  Player.FRAME_WIDTH = FRAME_W;
  Player.FRAME_HEIGHT = FRAME_H;
  Player.TEXTURE_KEYS = TEX_KEYS;

  PTS.Player = Player;
})();
