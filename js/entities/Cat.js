/* ==========================================================================
   Cat.js —— 橘猫「小橘」（跟随玩家 · 靠近互动 · 回到猫垫休息）
   功能：
   - 程序化占位像素橘猫纹理（4 方向 × 4 帧，24×24 像素），不引用外部图片
   - 默认跟随在玩家身后；玩家靠近猫垫或抚摸后会被唤醒并跟随
   - 小范围碰撞检测（只约束猫自身，不会阻挡玩家），被障碍挡住时自动绕行 / 回到玩家身边
   - 靠近时显示「E」互动提示；抚摸后播放爱心动画并记录到 save.cat
   - 位置、朝向、跟随状态与心情写入 save.cat，由 SaveSystem 统一存档
   - 睡觉时回到猫咪休息区（猫垫）休息，显示 Zzz（由 FarmScene 控制）
   ========================================================================== */

(function () {
  const FRAME_W = 24;
  const FRAME_H = 24;
  const SHEET_COLS = 4;
  const SHEET_ROWS = 4;
  const SHEET_W = FRAME_W * SHEET_COLS;
  const SHEET_H = FRAME_H * SHEET_ROWS;
  const DIRS = ['down', 'left', 'right', 'up'];
  const TEX_KEY = 'pts-cat';
  const WALK_FPS = 8;

  const ORANGE = '#E8A25C';
  const ORANGE_LIGHT = '#F0B06C';
  const STRIPE = '#C97F3F';
  const CREAM = '#FFF6E0';
  const PINK = '#E9A9A1';
  const EYE = '#4E3626';
  const SHADOW = 'rgba(78, 59, 42, 0.24)';

  function px(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  /* 正面（朝下） */
  function drawFront(ctx, ox, oy, frame) {
    const wag = frame === 1 ? 1 : (frame === 3 ? -1 : 0);
    const liftL = frame === 1 ? 1 : 0;
    const liftR = frame === 3 ? 1 : 0;

    px(ctx, ox + 4, oy + 20, 16, 3, SHADOW);

    /* 尾巴（在身体右后方摇摆） */
    px(ctx, ox + 18, oy + 13, 3, 8, ORANGE);
    px(ctx, ox + 19 + wag, oy + 10, 3, 5, ORANGE);
    px(ctx, ox + 20 + wag, oy + 10, 2, 2, STRIPE);
    px(ctx, ox + 18, oy + 17, 3, 2, STRIPE);

    /* 身体 */
    px(ctx, ox + 5, oy + 13, 14, 8, ORANGE);
    px(ctx, ox + 6, oy + 13, 12, 2, ORANGE_LIGHT);
    px(ctx, ox + 6, oy + 16, 3, 1, STRIPE);
    px(ctx, ox + 11, oy + 16, 3, 1, STRIPE);
    px(ctx, ox + 15, oy + 16, 2, 1, STRIPE);
    px(ctx, ox + 9, oy + 19, 6, 3, CREAM);

    /* 四肢与爪子 */
    px(ctx, ox + 7, oy + 20 - liftL, 2, 3, ORANGE);
    px(ctx, ox + 7, oy + 22 - liftL, 2, 1, CREAM);
    px(ctx, ox + 15, oy + 20 - liftR, 2, 3, ORANGE);
    px(ctx, ox + 15, oy + 22 - liftR, 2, 1, CREAM);

    /* 脑袋与耳朵 */
    px(ctx, ox + 7, oy + 7, 10, 8, ORANGE_LIGHT);
    px(ctx, ox + 6, oy + 8, 12, 6, ORANGE_LIGHT);
    px(ctx, ox + 6, oy + 4, 3, 4, ORANGE);
    px(ctx, ox + 15, oy + 4, 3, 4, ORANGE);
    px(ctx, ox + 7, oy + 5, 1, 2, PINK);
    px(ctx, ox + 16, oy + 5, 1, 2, PINK);

    /* 额头虎斑 */
    px(ctx, ox + 10, oy + 7, 4, 1, STRIPE);
    px(ctx, ox + 11, oy + 8, 2, 1, STRIPE);

    /* 眼睛（带一点高光）、鼻子、白嘴套 */
    px(ctx, ox + 8, oy + 11, 2, 2, EYE);
    px(ctx, ox + 14, oy + 11, 2, 2, EYE);
    px(ctx, ox + 8, oy + 11, 1, 1, '#FFF3D4');
    px(ctx, ox + 14, oy + 11, 1, 1, '#FFF3D4');
    px(ctx, ox + 10, oy + 13, 4, 3, CREAM);
    px(ctx, ox + 11, oy + 13, 2, 1, PINK);
    px(ctx, ox + 11, oy + 15, 2, 1, STRIPE);
  }

  /* 背面（朝上） */
  function drawBack(ctx, ox, oy, frame) {
    const wag = frame === 1 ? -1 : (frame === 3 ? 1 : 0);
    const liftL = frame === 1 ? 1 : 0;
    const liftR = frame === 3 ? 1 : 0;

    px(ctx, ox + 4, oy + 20, 16, 3, SHADOW);

    /* 尾巴 */
    px(ctx, ox + 18, oy + 12, 3, 8, ORANGE);
    px(ctx, ox + 18 + wag, oy + 8, 3, 5, ORANGE);
    px(ctx, ox + 18 + wag, oy + 8, 2, 2, STRIPE);
    px(ctx, ox + 19, oy + 16, 2, 2, STRIPE);

    /* 身体背影与虎斑 */
    px(ctx, ox + 5, oy + 13, 14, 8, ORANGE);
    px(ctx, ox + 6, oy + 13, 12, 2, ORANGE_LIGHT);
    px(ctx, ox + 7, oy + 15, 3, 1, STRIPE);
    px(ctx, ox + 11, oy + 15, 3, 1, STRIPE);
    px(ctx, ox + 15, oy + 15, 2, 1, STRIPE);
    px(ctx, ox + 8, oy + 18, 2, 2, STRIPE);
    px(ctx, ox + 14, oy + 18, 2, 2, STRIPE);

    /* 后腿 */
    px(ctx, ox + 7, oy + 20 - liftL, 2, 3, ORANGE);
    px(ctx, ox + 15, oy + 20 - liftR, 2, 3, ORANGE);
    px(ctx, ox + 7, oy + 22 - liftL, 2, 1, CREAM);
    px(ctx, ox + 15, oy + 22 - liftR, 2, 1, CREAM);

    /* 后脑勺与耳朵 */
    px(ctx, ox + 7, oy + 7, 10, 8, ORANGE_LIGHT);
    px(ctx, ox + 6, oy + 8, 12, 6, ORANGE_LIGHT);
    px(ctx, ox + 6, oy + 4, 3, 4, ORANGE);
    px(ctx, ox + 15, oy + 4, 3, 4, ORANGE);
    px(ctx, ox + 7, oy + 5, 1, 2, PINK);
    px(ctx, ox + 16, oy + 5, 1, 2, PINK);
    px(ctx, ox + 10, oy + 7, 4, 1, STRIPE);
    px(ctx, ox + 11, oy + 9, 2, 2, STRIPE);
    px(ctx, ox + 8, oy + 13, 3, 1, STRIPE);
    px(ctx, ox + 13, oy + 13, 3, 1, STRIPE);
  }

  /* 侧面（朝左；朝右用水平镜像复用） */
  function drawSide(ctx, ox, oy, frame) {
    const wag = frame === 1 ? -1 : (frame === 3 ? 1 : 0);
    const liftF = frame === 1 ? 1 : 0;
    const liftB = frame === 3 ? 1 : 0;

    px(ctx, ox + 4, oy + 20, 16, 3, SHADOW);

    /* 尾巴翘起摇摆 */
    px(ctx, ox + 18, oy + 13, 3, 7, ORANGE);
    px(ctx, ox + 19, oy + 9 + wag, 3, 5, ORANGE);
    px(ctx, ox + 20, oy + 9 + wag, 2, 2, STRIPE);
    px(ctx, ox + 19, oy + 15, 2, 2, STRIPE);

    /* 身体 */
    px(ctx, ox + 8, oy + 13, 12, 8, ORANGE);
    px(ctx, ox + 9, oy + 13, 10, 2, ORANGE_LIGHT);
    px(ctx, ox + 13, oy + 15, 2, 4, STRIPE);
    px(ctx, ox + 17, oy + 15, 2, 4, STRIPE);
    px(ctx, ox + 10, oy + 19, 7, 2, CREAM);

    /* 前后腿 */
    px(ctx, ox + 9, oy + 20 - liftF, 2, 3, ORANGE);
    px(ctx, ox + 9, oy + 22 - liftF, 2, 1, CREAM);
    px(ctx, ox + 16, oy + 20 - liftB, 2, 3, ORANGE);
    px(ctx, ox + 16, oy + 22 - liftB, 2, 1, CREAM);

    /* 侧面脑袋（朝左） */
    px(ctx, ox + 4, oy + 8, 8, 8, ORANGE_LIGHT);
    px(ctx, ox + 3, oy + 9, 10, 6, ORANGE_LIGHT);
    px(ctx, ox + 5, oy + 4, 3, 4, ORANGE);
    px(ctx, ox + 9, oy + 5, 3, 3, ORANGE);
    px(ctx, ox + 6, oy + 5, 1, 2, PINK);
    px(ctx, ox + 10, oy + 6, 1, 1, PINK);

    /* 额头条纹与脸 */
    px(ctx, ox + 7, oy + 8, 3, 1, STRIPE);
    px(ctx, ox + 6, oy + 11, 2, 2, EYE);
    px(ctx, ox + 6, oy + 11, 1, 1, '#FFF3D4');
    px(ctx, ox + 3, oy + 13, 5, 3, CREAM);
    px(ctx, ox + 2, oy + 12, 2, 2, PINK);
    px(ctx, ox + 3, oy + 15, 2, 1, STRIPE);
  }

  function drawSheet(ctx) {
    ctx.imageSmoothingEnabled = false;
    for (let row = 0; row < SHEET_ROWS; row++) {
      const dir = DIRS[row];
      for (let col = 0; col < SHEET_COLS; col++) {
        const ox = col * FRAME_W;
        const oy = row * FRAME_H;
        if (dir === 'down') drawFront(ctx, ox, oy, col);
        else if (dir === 'up') drawBack(ctx, ox, oy, col);
        else if (dir === 'left') drawSide(ctx, ox, oy, col);
        else {
          /* 朝右 = 朝左水平镜像 */
          ctx.save();
          ctx.translate(ox + FRAME_W, oy);
          ctx.scale(-1, 1);
          drawSide(ctx, 0, 0, col);
          ctx.restore();
        }
      }
    }
  }

  class Cat extends Phaser.GameObjects.Sprite {
    /**
     * @param {Phaser.Scene} scene 所在农场场景
     * @param {number} x 初始世界坐标 x（脚底中心）
     * @param {number} y 初始世界坐标 y（脚底中心）
     * @param {Object} [options] { obstaclesProvider, bounds, depth, speed, home }
     */
    constructor(scene, x, y, options) {
      const opts = options || {};
      Cat.ensureTextures(scene);
      Cat.ensureAnims(scene);

      super(scene, x, y, TEX_KEY, 'down-0');

      this.facing = 'down';
      this.mode = 'follow'; /* 'follow' 跟随玩家 | 'rest' 在猫垫休息 */
      this.isMoving = false;
      this.speed = opts.speed || 205;
      this.obstaclesProvider = opts.obstaclesProvider || null;
      this.bounds = opts.bounds || null;
      this.home = opts.home || Cat.DEFAULT_HOME;

      this.bodyWidth = 14;
      this.bodyHeight = 9;
      this.bodyOffsetY = 7;

      this.setOrigin(0.5, 1);
      this.setDepth(opts.depth === undefined ? 9 : opts.depth);

      /* 互动提示「E」气泡 */
      this.promptG = scene.add.graphics().setDepth(12).setVisible(false);
      this.promptText = scene.add.text(x, y - 34, 'E', {
        fontFamily: PTS.FONT_PIXEL,
        fontSize: '11px',
        color: '#6E4B36',
        padding: { top: 3, bottom: 3, left: 3, right: 3 }
      }).setOrigin(0.5).setDepth(13).setVisible(false);
      this.near = false;

      /* 抚摸爱心特效（可复用） */
      this.heartText = scene.add.text(x, y - 30, '♥', {
        fontFamily: PTS.FONT_CN,
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#E9A9A1',
        stroke: '#FFF7E2',
        strokeThickness: 4,
        padding: { top: 2, bottom: 2 }
      }).setOrigin(0.5).setDepth(14).setVisible(false);
      this._heartTween = null;

      scene.add.existing(this);
    }

    static ensureTextures(scene) {
      if (!scene.textures.exists(TEX_KEY)) {
        const canvasTex = scene.textures.createCanvas(TEX_KEY, SHEET_W, SHEET_H);
        drawSheet(canvasTex.getContext());
        canvasTex.refresh();
      }
      const tex = scene.textures.get(TEX_KEY);
      for (let row = 0; row < SHEET_ROWS; row++) {
        for (let col = 0; col < SHEET_COLS; col++) {
          const name = DIRS[row] + '-' + col;
          if (!tex.has(name)) {
            tex.add(name, 0, col * FRAME_W, row * FRAME_H, FRAME_W, FRAME_H);
          }
        }
      }
    }

    static ensureAnims(scene) {
      for (let d = 0; d < DIRS.length; d++) {
        const dir = DIRS[d];
        const animKey = 'pts-cat-walk-' + dir;
        if (scene.anims.exists(animKey)) continue;
        scene.anims.create({
          key: animKey,
          frames: [
            { key: TEX_KEY, frame: dir + '-1' },
            { key: TEX_KEY, frame: dir + '-2' },
            { key: TEX_KEY, frame: dir + '-3' },
            { key: TEX_KEY, frame: dir + '-2' }
          ],
          frameRate: WALK_FPS,
          repeat: -1
        });
      }
    }

    getRenderObjects() {
      return [this, this.promptG, this.promptText, this.heartText];
    }

    setHome(home) {
      if (home) this.home = { x: home.x, y: home.y };
    }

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

    /* 只用于猫自身避障，不加入玩家 / 装饰碰撞数据 */
    collidesAt(x, y) {
      const body = this.getBodyRect(x, y);
      if (this.bounds) {
        const b = this.bounds;
        if (body.x < b.x || body.y < b.y || body.x + body.w > b.x + b.w || body.y + body.h > b.y + b.h) {
          return true;
        }
      }
      const list = this.obstaclesProvider ? (this.obstaclesProvider() || []) : [];
      for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (body.x < o.x + o.w && body.x + body.w > o.x && body.y < o.y + o.h && body.y + body.h > o.y) {
          return true;
        }
      }
      return false;
    }

    /* 在目标附近寻找一个可站立的空位（用于初始放置 / 被卡住时追上玩家） */
    findFreeNear(x, y) {
      const offsets = [
        [0, 0], [10, 0], [-10, 0], [0, 8], [0, -8],
        [18, 6], [-18, 6], [18, -6], [-18, -6], [28, 0], [-28, 0], [0, 18], [0, -18]
      ];
      for (let i = 0; i < offsets.length; i++) {
        const nx = Math.round(x + offsets[i][0]);
        const ny = Math.round(y + offsets[i][1]);
        if (!this.collidesAt(nx, ny)) return { x: nx, y: ny };
      }
      return null;
    }

    faceToward(px, py) {
      const dx = px - this.x;
      const dy = py - this.y;
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
      if (Math.abs(dx) > Math.abs(dy)) this.facing = dx < 0 ? 'left' : 'right';
      else this.facing = dy < 0 ? 'up' : 'down';
      if (!this.isMoving) this.setFrame(this.facing + '-0');
    }

    stopMoving() {
      if (!this.isMoving) return;
      this.isMoving = false;
      this.anims.stop();
      this.setFrame(this.facing + '-0');
    }

    wake() {
      this.mode = 'follow';
    }

    /* 回到猫垫蜷缩休息 */
    goHome() {
      this.mode = 'rest';
      this.facing = 'down';
      this.isMoving = false;
      this.anims.stop();
      this.setPosition(this.home.x, this.home.y);
      this.setFrame('down-0');
      this.setNear(false);
    }

    /* 靠近互动气泡 */
    setNear(near) {
      const next = !!near;
      if (this.near === next) return;
      this.near = next;
      this.promptG.setVisible(next);
      this.promptText.setVisible(next);
      if (next) this.drawPrompt();
    }

    drawPrompt() {
      const g = this.promptG;
      const bx = Math.round(this.x);
      const by = Math.round(this.y);
      g.clear();
      PTS.PixelDrawing.pixelRect(g, bx - 10, by - 46, 20, 20, PTS.COLORS.woodShadow, 0.3, 5);
      PTS.PixelDrawing.pixelRect(g, bx - 10, by - 48, 20, 20, PTS.COLORS.woodDark, 1, 5);
      PTS.PixelDrawing.pixelRect(g, bx - 7, by - 45, 14, 14, PTS.COLORS.creamLight, 1, 3);
      this.promptText.setPosition(bx, by - 38);
    }

    showHeart() {
      if (!this.heartText) return;
      if (this._heartTween) {
        this._heartTween.stop();
        this._heartTween = null;
      }
      this.heartText.setPosition(Math.round(this.x), Math.round(this.y) - 30).setAlpha(1).setVisible(true);
      this._heartTween = this.scene.tweens.add({
        targets: this.heartText,
        y: Math.round(this.y) - 48,
        alpha: 0,
        duration: 760,
        ease: 'Sine.easeOut',
        onComplete: () => {
          this._heartTween = null;
          this.heartText.setVisible(false);
        }
      });
    }

    /* 每帧更新：休息状态 / 跟随移动 / 动画与互动提示 */
    update(delta, player) {
      if (!this.scene) return;
      const dt = Math.min(delta, 50) / 1000;

      if (!player) {
        this.stopMoving();
        return;
      }

      const pdx = player.x - this.x;
      const pdy = player.y - this.y;
      const playerDist = Math.hypot(pdx, pdy);

      /* 在猫垫休息时：玩家靠近就醒来跟随 */
      if (this.mode === 'rest') {
        if (playerDist <= 76) {
          this.mode = 'follow';
        } else {
          this.stopMoving();
          if (this.near) this.drawPrompt();
          return;
        }
      }

      /* 跟随目标：玩家身后一步的位置（按玩家朝向偏移） */
      const dir = player.facing || 'down';
      let ox = -28;
      let oy = -14;
      if (dir === 'left') { ox = 28; oy = 8; }
      else if (dir === 'right') { ox = -28; oy = 8; }
      else if (dir === 'up') { ox = 24; oy = 24; }
      else { ox = -28; oy = -14; }

      const tx = player.x + ox;
      const ty = player.y + oy;
      const dx = tx - this.x;
      const dy = ty - this.y;
      const targetDist = Math.hypot(dx, dy);

      if (targetDist > 7) {
        const step = Math.min(this.speed * dt, targetDist);
        const ux = dx / targetDist;
        const uy = dy / targetDist;
        const nx = this.x + ux * step;
        const ny = this.y + uy * step;

        let moved = false;
        if (!this.collidesAt(nx, this.y)) {
          this.x = nx;
          moved = true;
        }
        if (!this.collidesAt(this.x, ny)) {
          this.y = ny;
          moved = true;
        }

        /* 两个轴都被障碍挡住：沿玩家方向反向侧移一点，尝试绕开 */
        if (!moved) {
          const side = this._avoidSide || 1;
          const sx = this.x + (-uy) * side * this.speed * dt;
          const sy = this.y + ux * side * this.speed * dt;
          if (!this.collidesAt(sx, this.y)) {
            this.x = sx;
          } else if (!this.collidesAt(this.x, sy)) {
            this.y = sy;
          } else {
            this._avoidSide = side * -1;
          }
        }

        /* 距离玩家太远（被挡住或场景切换后）：直接出现在玩家身边空位 */
        if (playerDist > 150) {
          const spot = this.findFreeNear(tx, ty) || this.findFreeNear(player.x, player.y);
          if (spot) {
            this.x = spot.x;
            this.y = spot.y;
          }
        }

        if (Math.abs(dx) > Math.abs(dy)) this.facing = dx < 0 ? 'left' : 'right';
        else this.facing = dy < 0 ? 'up' : 'down';

        this.isMoving = true;
        this.anims.play('pts-cat-walk-' + this.facing, true);
      } else {
        this.stopMoving();
        this.faceToward(player.x, player.y);
      }

      if (this.near) this.drawPrompt();
    }
  }

  Cat.DEFAULT_HOME = { x: 358, y: 363 };
  Cat.SPEED = 205;
  Cat.TEXTURE_KEY = TEX_KEY;

  PTS.Cat = Cat;
})();
