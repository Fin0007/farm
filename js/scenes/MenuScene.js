/* ==========================================================================
   开始菜单场景 MenuScene
   - 背景：程序化绘制的日系乡村 16-bit 像素场景（占位美术，无外部图片依赖）
     包含木屋、草地、树木、花朵、蓝天、云朵、飘落花瓣与炊烟
   - 标题：《像素小镇物语》 / PIXEL TOWN STORIES
   - 按钮：开始新游戏 / 继续游戏 / 游戏设置（奶油白 + 木质棕像素风格）
   ========================================================================== */

(function () {
  const C = PTS.COLORS;
  const PD = PTS.PixelDrawing;

  const W = PTS.GAME_WIDTH;
  const H = PTS.GAME_HEIGHT;
  const HORIZON = 344;

  class MenuScene extends Phaser.Scene {
    constructor() {
      super({ key: 'MenuScene' });
      this.clouds = [];
      this.petals = [];
      this.buttons = [];
      this.focusIndex = -1;
      this.reducedMotion = false;
      this.transitioning = false;
    }

    create() {
      /* 场景可被重复进入，先复位实例状态 */
      this.clouds = [];
      this.petals = [];
      this.buttons = [];
      this.focusIndex = -1;
      this.transitioning = false;
      this.reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

      this.cameras.main.setBackgroundColor('#83b9d2');
      this.cameras.main.fadeIn(320, 244, 233, 202);

      this.drawBackdrop();
      this.createAnimatedBackdrop();
      this.createTitle();
      this.createMenu();
      this.setupKeyboard();

      this.events.once('shutdown', this.onShutdown, this);
    }

    /* ----------------------------------------------------------------------
       静态背景（全部使用像素矩形绘制，作为正式背景图到位前的占位美术）
       ---------------------------------------------------------------------- */
    drawBackdrop() {
      const g = this.add.graphics().setDepth(0);

      this.drawSky(g);
      this.drawHills(g);
      this.drawGround(g);
      this.drawPath(g);

      /* 左侧边缘树（在木屋后方，形成层次） */
      PD.drawTree(g, 10, 486, 16, 70, 48, 4);

      this.drawHouse(g);

      /* 木屋右侧灌木与中景树 */
      PD.drawBush(g, 316, 486, 22, 4);
      PD.drawTree(g, 730, 566, 18, 92, 48, 4);

      /* 右侧大树（位于围栏后方） */
      PD.drawTree(g, 892, 572, 26, 150, 86, 4);

      /* 木围栏 */
      this.drawFence(g, 620, 960, 560);

      /* 前景灌木与花朵 */
      PD.drawBush(g, 50, 634, 16, 4);
      PD.drawBush(g, 334, 630, 18, 4);
      this.drawFlowers(g);
    }

    drawSky(g) {
      /* 分段色带天空：顶部偏深、近地平线偏亮 */
      g.fillStyle(C.skyDark, 1);
      g.fillRect(0, 0, W, 76);
      g.fillStyle(C.sky, 1);
      g.fillRect(0, 76, W, 90);
      g.fillStyle(0xa5d2e2, 1);
      g.fillRect(0, 166, W, 80);
      g.fillStyle(C.skyLight, 1);
      g.fillRect(0, 246, W, HORIZON - 246);

      /* 像素太阳（右上角，三层光晕） */
      PD.pixelCircle(g, 822, 96, 46, 4, 0xfff3cf, 0.22);
      PD.pixelCircle(g, 822, 96, 34, 4, 0xfbf0cc, 0.5);
      PD.pixelCircle(g, 822, 96, 24, 4, 0xfdf3d2, 1);
    }

    drawHills(g) {
      /* 远山（嫩芽绿） */
      PD.hillBand(g, W, HORIZON, H, 54, 0.0068, 0.6, C.sprout, 8);
      /* 近处缓坡（同色系偏深） */
      PD.hillBand(g, W, HORIZON, H, 34, 0.0105, 3.1, 0xa9d196, 8);

      /* 远山上的小树（轮廓由 hillCrest 精确贴合山脊） */
      const tinyTrees = [
        { x: 478, r: 12 },
        { x: 524, r: 9 },
        { x: 916, r: 12 }
      ];
      for (let i = 0; i < tinyTrees.length; i++) {
        const t = tinyTrees[i];
        const y = PD.hillCrest(HORIZON, 54, 0.0068, 0.6, t.x);
        g.fillStyle(C.woodDark, 1);
        g.fillRect(t.x - 2, y - 8, 4, 14);
        PD.pixelCircle(g, t.x, y - 12, t.r, 4, C.grassDark);
        PD.pixelCircle(g, t.x - 2, y - 14, Math.max(4, Math.round(t.r * 0.6)), 4, C.grass);
      }
    }

    drawGround(g) {
      /* 草地底色（草木绿） */
      g.fillStyle(C.grass, 1);
      g.fillRect(0, HORIZON, W, H - HORIZON);

      /* 远处浅色渐层（嫩芽绿） */
      g.fillStyle(C.grassPale, 1);
      g.fillRect(0, HORIZON, W, 10);
      g.fillStyle(C.sprout, 0.35);
      g.fillRect(0, HORIZON + 10, W, 8);

      /* 大块柔和亮草斑 */
      PD.pixelRect(g, 300, 520, 560, 96, C.sprout, 0.16, 16);
      PD.pixelRect(g, 540, 404, 360, 64, C.sprout, 0.12, 12);
      PD.pixelRect(g, 20, 470, 240, 64, C.sprout, 0.1, 12);

      /* 小草簇（固定种子，布局稳定） */
      const randDark = PD.mulberry32(20261223);
      g.fillStyle(C.grassDark, 0.9);
      for (let i = 0; i < 70; i++) {
        const x = Math.round(randDark() * (W - 10)) + 2;
        const y = Math.round(356 + randDark() * (H - 372));
        g.fillRect(x, y, 2, 5);
        g.fillRect(x + 4, y + 2, 2, 4);
        g.fillRect(x - 3, y + 3, 2, 3);
      }

      const randLight = PD.mulberry32(77123);
      g.fillStyle(C.sprout, 0.85);
      for (let i = 0; i < 44; i++) {
        const x = Math.round(randLight() * (W - 6)) + 2;
        const y = Math.round(360 + randLight() * (H - 376));
        g.fillRect(x, y, 2, 4);
        g.fillRect(x + 3, y + 2, 2, 3);
      }
    }

    drawPath(g) {
      /* 从木屋门口延伸向画面左下方的小路（8px 阶梯形成像素斜线） */
      for (let y = 470; y < H; y += 8) {
        const t = (y - 470) / (H - 470);
        const cx = Math.round(160 - 44 * t);
        const half = Math.round(28 + 8 * t);
        g.fillStyle(0xd8c69a, 1);
        g.fillRect(cx - half, y, half * 2, 8);
      }
      for (let y = 470; y < H; y += 8) {
        const t = (y - 470) / (H - 470);
        const cx = Math.round(160 - 44 * t);
        const half = Math.round(24 + 8 * t);
        g.fillStyle(0xeadab3, 1);
        g.fillRect(cx - half, y, half * 2, 8);
      }

      /* 碎石点缀 */
      const pebbles = [
        [152, 494], [138, 532], [146, 560], [122, 590], [132, 618],
        [112, 632], [144, 508], [118, 574]
      ];
      g.fillStyle(0xcdbb90, 1);
      for (let i = 0; i < pebbles.length; i++) {
        g.fillRect(pebbles[i][0], pebbles[i][1], 4, 3);
      }
    }

    drawHouse(g) {
      const cx = 160;

      /* 烟囱（先画，屋顶会遮住下半部分，柱体向下延伸确保与屋面衔接） */
      g.fillStyle(C.creamShade, 1);
      g.fillRect(222, 208, 28, 110);
      g.fillStyle(C.wood, 1);
      g.fillRect(222, 208, 28, 6);
      g.fillRect(222, 228, 28, 4);
      g.fillRect(222, 248, 28, 4);
      g.fillRect(222, 268, 28, 4);
      g.fillRect(222, 288, 28, 4);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(220, 208, 2, 110);
      g.fillRect(248, 208, 2, 110);
      g.fillStyle(C.woodDeep, 1);
      g.fillRect(218, 198, 36, 10);

      /* 屋顶：阶梯三角 + 瓦片短划 */
      for (let y = 250; y < 332; y += 6) {
        const t = Math.min(1, (y - 250) / (332 - 250));
        const half = Math.round((8 + (136 - 8) * t) / 4) * 4;
        const x = cx - half;
        const w = half * 2;
        g.fillStyle(y % 12 === 0 ? 0x8a5f42 : 0x946a4b, 1);
        g.fillRect(x, y, w, 6);
        /* 瓦片高光短划，交错排布 */
        g.fillStyle(0xa87b57, 1);
        const startOffset = (y / 6) % 2 === 0 ? 10 : 26;
        for (let sx = x + startOffset; sx < x + w - 14; sx += 32) {
          g.fillRect(sx, y + 2, 12, 2);
        }
      }

      /* 屋脊 */
      g.fillStyle(C.woodDeep, 1);
      g.fillRect(cx - 12, 244, 24, 8);
      g.fillStyle(C.wood, 1);
      g.fillRect(cx - 8, 244, 16, 3);

      /* 檐口横梁 */
      g.fillStyle(C.woodDeep, 1);
      g.fillRect(20, 330, 280, 8);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(20, 336, 280, 2);

      /* 墙体（奶油白） */
      g.fillStyle(C.cream, 1);
      g.fillRect(44, 338, 232, 132);
      /* 檐下阴影 */
      g.fillStyle(C.creamShade, 1);
      g.fillRect(44, 338, 232, 10);
      /* 木板横纹 */
      g.fillStyle(0xe7d9b5, 1);
      for (let y = 366; y < 456; y += 24) {
        g.fillRect(56, y, 208, 2);
      }

      /* 木框立柱 */
      g.fillStyle(C.woodDark, 1);
      g.fillRect(44, 338, 12, 132);
      g.fillRect(264, 338, 12, 132);
      g.fillStyle(C.wood, 1);
      g.fillRect(46, 338, 6, 132);
      g.fillRect(266, 338, 6, 132);

      /* 底部木梁 */
      g.fillStyle(C.wood, 1);
      g.fillRect(44, 458, 232, 6);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(44, 464, 232, 6);

      /* 木门 */
      g.fillStyle(C.woodDark, 1);
      g.fillRect(132, 390, 56, 80);
      g.fillStyle(C.wood, 1);
      g.fillRect(137, 395, 46, 75);
      g.fillStyle(0x9e704c, 1);
      g.fillRect(152, 395, 2, 75);
      g.fillRect(168, 395, 2, 75);
      /* 门上的小窗 */
      g.fillStyle(C.woodDark, 1);
      g.fillRect(146, 404, 28, 22);
      g.fillStyle(C.sky, 1);
      g.fillRect(150, 408, 20, 14);
      g.fillStyle(0xbfe0ec, 1);
      g.fillRect(152, 410, 6, 3);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(159, 408, 2, 14);
      /* 门把手 */
      g.fillStyle(C.cream, 1);
      g.fillRect(174, 444, 5, 5);
      g.fillStyle(C.woodDeep, 1);
      g.fillRect(175, 446, 2, 2);

      /* 门前石阶 */
      g.fillStyle(0xdccba4, 1);
      g.fillRect(124, 470, 72, 8);
      g.fillStyle(0xc7b48a, 1);
      g.fillRect(124, 478, 72, 4);

      /* 左右窗户 + 花箱 */
      this.drawWindow(g, 70, 362, 50, 42, [C.sakura, C.cream, C.sky, C.sakura]);
      this.drawWindow(g, 200, 362, 50, 42, [C.sky, C.sakura, C.cream, C.sakura]);
    }

    drawWindow(g, x, y, w, h, petalColors) {
      /* 外框 */
      g.fillStyle(C.woodDark, 1);
      g.fillRect(x, y, w, h);
      /* 玻璃 */
      g.fillStyle(C.sky, 1);
      g.fillRect(x + 4, y + 4, w - 8, h - 8);
      /* 玻璃高光 */
      g.fillStyle(0xbfe0ec, 1);
      g.fillRect(x + 7, y + 7, 10, 3);
      g.fillRect(x + 7, y + 12, 4, 3);
      /* 窗棂 */
      g.fillStyle(C.cream, 1);
      g.fillRect(x + Math.floor(w / 2) - 2, y + 4, 4, h - 8);
      g.fillRect(x + 4, y + Math.floor(h / 2) - 2, w - 8, 4);

      /* 花箱 */
      const boxY = y + h + 6;
      g.fillStyle(C.wood, 1);
      g.fillRect(x + 2, boxY, w - 4, 12);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(x + 2, boxY + 9, w - 4, 3);
      g.fillStyle(C.woodDeep, 1);
      g.fillRect(x, boxY, 3, 12);
      g.fillRect(x + w - 3, boxY, 3, 12);
      /* 花箱上的小花 */
      for (let i = 0; i < 4; i++) {
        const fx = x + 8 + i * 10;
        g.fillStyle(C.grassDeep, 1);
        g.fillRect(fx + 2, boxY - 5, 2, 7);
        g.fillStyle(petalColors[i] || C.sakura, 1);
        g.fillRect(fx, boxY - 9, 6, 5);
        g.fillRect(fx + 1, boxY - 11, 4, 2);
        g.fillStyle(i % 2 === 0 ? 0xfff3c4 : C.woodDark, 1);
        g.fillRect(fx + 2, boxY - 8, 2, 2);
      }

      /* 窗台 */
      g.fillStyle(C.wood, 1);
      g.fillRect(x - 4, y + h, w + 8, 6);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(x - 4, y + h + 4, w + 8, 2);
    }

    drawFence(g, x1, x2, baseY) {
      const topY = baseY - 52;
      /* 两道横栏 */
      g.fillStyle(C.wood, 1);
      g.fillRect(x1, baseY - 40, x2 - x1, 9);
      g.fillRect(x1, baseY - 22, x2 - x1, 9);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(x1, baseY - 31, x2 - x1, 2);
      g.fillRect(x1, baseY - 13, x2 - x1, 2);
      g.fillStyle(C.woodLight, 1);
      g.fillRect(x1, baseY - 40, x2 - x1, 2);

      /* 立柱（覆盖在横栏上） */
      for (let px = x1; px <= x2 - 14; px += 46) {
        g.fillStyle(C.woodDark, 1);
        g.fillRect(px, topY, 14, 52);
        g.fillStyle(C.wood, 1);
        g.fillRect(px + 2, topY + 2, 9, 48);
        g.fillStyle(C.woodLight, 1);
        g.fillRect(px + 2, topY + 2, 3, 46);
        g.fillStyle(C.woodDeep, 1);
        g.fillRect(px, topY, 14, 3);
      }
    }

    drawFlowers(g) {
      const flowers = [
        [40, 606, C.sakura], [66, 582, C.cream], [28, 572, C.sky],
        [82, 494, C.sakura], [104, 500, C.cream],
        [210, 590, C.sakura], [236, 612, C.cream], [264, 586, C.sky],
        [292, 614, C.sakura], [316, 592, C.cream],
        [238, 492, C.sky], [262, 498, C.sakura],
        [626, 612, C.sakura], [654, 626, C.cream], [686, 608, C.sky],
        [878, 632, C.sky], [922, 614, C.sakura], [946, 630, C.cream]
      ];
      for (let i = 0; i < flowers.length; i++) {
        const f = flowers[i];
        const center = f[2] === C.cream ? C.wood : C.creamLight;
        PD.drawFlower(g, f[0], f[1], f[2], center);
      }
    }

    /* ----------------------------------------------------------------------
       动态背景元素：云朵、炊烟、飘落花瓣
       ---------------------------------------------------------------------- */
    createBackdropTextures() {
      if (this.textures.exists('pts-cloud-a')) return;

      const body = 0xfbf5e6;
      const shade = C.cloudShade;
      const deep = C.cloudDeep;

      /* 云 A（136×52） */
      let g = this.add.graphics();
      g.fillStyle(body, 1);
      g.fillRect(44, 4, 40, 12);
      g.fillRect(30, 12, 66, 12);
      g.fillRect(96, 16, 20, 10);
      g.fillRect(18, 20, 96, 12);
      g.fillRect(8, 28, 116, 12);
      g.fillRect(0, 36, 132, 10);
      g.fillRect(12, 26, 14, 6);
      g.fillStyle(shade, 1);
      g.fillRect(6, 42, 124, 6);
      g.fillStyle(deep, 1);
      g.fillRect(22, 46, 92, 4);
      g.generateTexture('pts-cloud-a', 136, 52);
      g.destroy();

      /* 云 B（96×44） */
      g = this.add.graphics();
      g.fillStyle(body, 1);
      g.fillRect(28, 2, 32, 10);
      g.fillRect(18, 10, 56, 10);
      g.fillRect(8, 18, 80, 10);
      g.fillRect(0, 26, 92, 10);
      g.fillStyle(shade, 1);
      g.fillRect(6, 34, 82, 6);
      g.fillStyle(deep, 1);
      g.fillRect(18, 38, 58, 4);
      g.generateTexture('pts-cloud-b', 96, 44);
      g.destroy();

      /* 樱花花瓣（6×6） */
      g = this.add.graphics();
      g.fillStyle(C.sakura, 1);
      g.fillRect(1, 0, 3, 5);
      g.fillRect(0, 1, 5, 3);
      g.fillStyle(C.sakuraLight, 1);
      g.fillRect(1, 1, 3, 2);
      g.generateTexture('pts-petal', 6, 6);
      g.destroy();

      /* 炊烟小团（10×10） */
      g = this.add.graphics();
      g.fillStyle(C.creamLight, 1);
      g.fillRect(2, 0, 6, 10);
      g.fillRect(0, 2, 10, 6);
      g.fillStyle(C.creamShade, 1);
      g.fillRect(2, 7, 6, 3);
      g.generateTexture('pts-puff', 10, 10);
      g.destroy();
    }

    createAnimatedBackdrop() {
      this.createBackdropTextures();

      /* 云朵 */
      const cloudDefs = [
        { key: 'pts-cloud-a', x: 176, y: 96, speed: 7, alpha: 0.96 },
        { key: 'pts-cloud-b', x: 452, y: 148, speed: 10, alpha: 0.86 },
        { key: 'pts-cloud-a', x: 694, y: 70, speed: 5, alpha: 0.92 },
        { key: 'pts-cloud-b', x: 64, y: 190, speed: 8, alpha: 0.72 }
      ];
      for (let i = 0; i < cloudDefs.length; i++) {
        const def = cloudDefs[i];
        const img = this.add.image(def.x, def.y, def.key).setDepth(2).setAlpha(def.alpha);
        this.clouds.push({ img: img, speed: def.speed });
      }

      /* 减少动态效果模式下保持静态背景 */
      if (this.reducedMotion) return;

      /* 飘落的花瓣 */
      const rand = PD.mulberry32(88421);
      for (let i = 0; i < 9; i++) {
        const img = this.add
          .image(40 + rand() * (W - 80), 270 + rand() * 330, 'pts-petal')
          .setDepth(3)
          .setAlpha(0.7 + rand() * 0.25)
          .setScale(rand() > 0.6 ? 1.5 : 1);
        this.petals.push({
          img: img,
          vx: 12 + rand() * 16,
          vy: 8 + rand() * 12,
          phase: rand() * Math.PI * 2
        });
      }

      /* 烟囱炊烟 */
      const puffX = 236;
      const puffY = 194;
      for (let i = 0; i < 3; i++) {
        const puff = this.add.image(puffX, puffY, 'pts-puff').setDepth(3).setAlpha(0.75).setScale(0.7);
        this.tweens.add({
          targets: puff,
          x: puffX + 8,
          y: puffY - 24,
          alpha: 0,
          scale: 1.15,
          duration: 3200,
          delay: i * 1050,
          repeat: -1,
          ease: 'Sine.easeOut'
        });
      }
    }

    /* ----------------------------------------------------------------------
       标题
       ---------------------------------------------------------------------- */
    createTitle() {
      const title = this.add.text(480, 138, '像素小镇物语', {
        fontFamily: PTS.FONT_CN,
        fontSize: '64px',
        fontStyle: 'bold',
        color: '#FFF8E8',
        stroke: '#806048',
        strokeThickness: 8,
        letterSpacing: 6,
        padding: { left: 16, right: 16, top: 14, bottom: 14 }
      }).setOrigin(0.5).setDepth(10);
      title.setShadow(0, 4, '#654A38', 0, true, true);

      const subtitle = this.add.text(480, 204, 'PIXEL TOWN STORIES', {
        fontFamily: PTS.FONT_PIXEL,
        fontSize: '16px',
        color: '#FFF9EA',
        stroke: '#806048',
        strokeThickness: 4,
        letterSpacing: 4,
        padding: { left: 10, right: 10, top: 8, bottom: 8 }
      }).setOrigin(0.5).setDepth(10);

      /* 轻盈的分隔线、星点与原创生活标语 */
      const accent = this.add.graphics().setDepth(9);
      accent.fillStyle(C.creamLight, 0.95);
      accent.fillRect(480 - 120, 240, 56, 3);
      accent.fillRect(480 + 64, 240, 56, 3);
      accent.fillStyle(C.sakura, 1);
      accent.fillRect(477, 234, 6, 12);
      accent.fillRect(474, 236, 12, 8);
      accent.fillRect(471, 238, 18, 4);
      accent.fillStyle(C.creamLight, 1);
      accent.fillRect(478, 238, 4, 4);

      PD.pixelRect(accent, 348, 256, 264, 30, C.creamLight, 0.9, 10);
      const star = function (x, y, color) {
        accent.fillStyle(color, 1);
        accent.fillRect(x - 1, y - 5, 3, 11);
        accent.fillRect(x - 5, y - 1, 11, 3);
        accent.fillStyle(C.creamLight, 1);
        accent.fillRect(x, y, 1, 1);
      };
      star(330, 271, C.sky);
      star(630, 271, C.sakura);

      const tagline = this.add.text(480, 271, '在自己的小天地里，慢慢生活', {
        fontFamily: PTS.FONT_CN,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#806048',
        letterSpacing: 1,
        padding: { top: 2, bottom: 2 }
      }).setOrigin(0.5).setDepth(10);

      if (!this.reducedMotion) {
        this.tweens.add({
          targets: title,
          y: 143,
          duration: 2600,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut'
        });
      }
      this.titleText = title;
      this.subtitleText = subtitle;
      this.taglineText = tagline;
    }

    /* ----------------------------------------------------------------------
       菜单按钮
       ---------------------------------------------------------------------- */
    createMenu() {
      const items = [
        { label: '开始新游戏', y: 350, onClick: () => this.handleStartNewGame() },
        { label: '继续游戏', y: 420, onClick: () => this.handleContinueGame() },
        { label: '删除存档', y: 490, onClick: () => this.handleDeleteSave() },
        { label: '游戏设置', y: 560, onClick: () => this.handleOpenSettings() }
      ];

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const button = new PTS.PixelButton(this, 480, item.y, 264, 56, item.label, item.onClick, {
          fontSize: 24,
          depth: 20
        });
        button.menuIndex = i;
        this.buttons.push(button);
      }
    }

    /* ----------------------------------------------------------------------
       键盘导航（↑ ↓ 切换，Enter / 空格 触发）
       ---------------------------------------------------------------------- */
    setupKeyboard() {
      if (!this.input.keyboard) return;
      this.input.keyboard.on('keydown-UP', () => this.moveFocus(-1));
      this.input.keyboard.on('keydown-DOWN', () => this.moveFocus(1));
      this.input.keyboard.on('keydown-ENTER', () => this.activateFocus());
      this.input.keyboard.on('keydown-SPACE', () => this.activateFocus());
    }

    moveFocus(dir) {
      if (this.transitioning || PTS.OverlayUI.isOpen()) return;
      if (!this.buttons.length) return;
      let next = this.focusIndex + dir;
      if (next < 0) next = this.buttons.length - 1;
      if (next >= this.buttons.length) next = 0;
      if (this.focusIndex >= 0 && this.buttons[this.focusIndex]) {
        this.buttons[this.focusIndex].setFocused(false);
      }
      this.focusIndex = next;
      this.buttons[next].setFocused(true);
      PTS.AudioManager.unlock();
      PTS.AudioManager.playSfx('hover');
    }

    activateFocus() {
      if (this.transitioning || PTS.OverlayUI.isOpen()) return;
      if (this.focusIndex >= 0 && this.buttons[this.focusIndex]) {
        this.buttons[this.focusIndex].activate();
      }
    }

    /* ----------------------------------------------------------------------
       按钮行为
       ---------------------------------------------------------------------- */
    handleStartNewGame() {
      if (this.transitioning) return;
      PTS.AudioManager.unlock();

      /* 已有存档时二次确认：新游戏在确认角色后会覆盖旧存档 */
      const existing = PTS.SaveSystem.hasSave() ? PTS.SaveSystem.load() : null;
      if (existing) {
        const summary = PTS.SaveSystem.getSummary(existing);
        PTS.OverlayUI.openConfirm({
          title: '开始新游戏',
          subtitle: 'NEW GAME',
          message: '已有一份存档：\n' + summary.fullLabel + '\n金币 ' + summary.gold + 'G · 角色：' + summary.characterName +
            '\n开始新游戏后，确认角色时旧存档会被覆盖。',
          confirmText: '开始新游戏',
          cancelText: '取消',
          onConfirm: () => {
            if (this.transitioning) return;
            PTS.AudioManager.playSfx('click');
            this.fadeToScene('CharacterSelectScene', { fresh: true });
          }
        });
        return;
      }

      PTS.AudioManager.playSfx('click');
      this.fadeToScene('CharacterSelectScene', { fresh: true });
    }

    handleContinueGame() {
      if (this.transitioning) return;
      PTS.AudioManager.unlock();

      const save = PTS.SaveSystem.load();
      if (!save) {
        PTS.AudioManager.playSfx('error');
        PTS.OverlayUI.showToast('没有找到存档，请先开始新游戏', 2600);
        return;
      }

      /* 读取成功并规范化旧存档：暂存到全局，供农场场景加载使用 */
      PTS.loadedSave = save;
      const summary = PTS.SaveSystem.getSummary(save);
      const sceneKeys = this.scene.manager && this.scene.manager.keys ? this.scene.manager.keys : {};
      const farmReady = !!sceneKeys.FarmScene;

      if (farmReady) {
        if (save.selectedCharacter === 'female' || save.selectedCharacter === 'male') {
          /* 存档已有角色：直接进入农场并恢复日期、天气、位置与各类进度 */
          this.fadeToScene('FarmScene', save);
        } else {
          /* 旧存档未记录角色：先进入角色选择，确认后沿用原存档数据 */
          PTS.OverlayUI.showToast('已读取存档（' + summary.fullLabel + ' · 金币 ' + summary.gold + 'G），请选择你的角色', 2400);
          this.fadeToScene('CharacterSelectScene', { resumedSave: save });
        }
        return;
      }

      if (sceneKeys.PlayScene) {
        this.fadeToScene('PlayScene', save);
      } else {
        PTS.OverlayUI.showToast('已读取存档：' + summary.fullLabel + ' · 金币 ' + summary.gold + 'G', 3200);
      }
    }

    handleDeleteSave() {
      if (this.transitioning) return;
      PTS.AudioManager.unlock();

      const existing = PTS.SaveSystem.hasSave() ? PTS.SaveSystem.load() : null;
      if (!existing) {
        PTS.AudioManager.playSfx('error');
        PTS.OverlayUI.showToast('没有可以删除的存档', 2200);
        return;
      }
      const summary = PTS.SaveSystem.getSummary(existing);
      PTS.OverlayUI.openConfirm({
        title: '删除存档',
        subtitle: 'DELETE SAVE',
        message: '确定要删除以下存档吗？\n' + summary.fullLabel + '\n金币 ' + summary.gold + 'G · 角色：' + summary.characterName +
          (summary.savedAtText ? '\n最后保存：' + summary.savedAtText : '') + '\n删除后无法恢复。',
        confirmText: '删除存档',
        cancelText: '取消',
        danger: true,
        onConfirm: () => {
          PTS.AudioManager.unlock();
          const ok = PTS.SaveSystem.deleteSave();
          PTS.AudioManager.playSfx(ok ? 'click' : 'error');
          PTS.OverlayUI.showToast(ok ? '存档已删除，可以重新开始新游戏' : '删除存档失败，请检查浏览器存储权限', 2400);
        }
      });
    }

    handleOpenSettings() {
      if (this.transitioning) return;
      PTS.AudioManager.unlock();
      PTS.OverlayUI.openSettings();
    }

    fadeToScene(key, data) {
      if (this.transitioning) return;
      this.transitioning = true;
      this.cameras.main.fadeOut(240, 244, 233, 202);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start(key, data);
      });
    }

    /* ----------------------------------------------------------------------
       每帧更新：云朵漂移 + 花瓣飘落
       ---------------------------------------------------------------------- */
    update(time, delta) {
      if (this.reducedMotion) return;
      const dt = delta / 1000;

      for (let i = 0; i < this.clouds.length; i++) {
        const cloud = this.clouds[i];
        const img = cloud.img;
        img.x += cloud.speed * dt;
        const half = img.displayWidth / 2;
        if (img.x - half > W + 16) {
          img.x = -half - 16;
        }
      }

      for (let i = 0; i < this.petals.length; i++) {
        const petal = this.petals[i];
        petal.img.x += (petal.vx + Math.sin(time * 0.0012 + petal.phase) * 10) * dt;
        petal.img.y += (petal.vy + Math.cos(time * 0.0009 + petal.phase) * 4) * dt;
        if (petal.img.x > W + 12) {
          petal.img.x = -12;
          petal.img.y = 280 + ((i * 53) % 240);
        }
        if (petal.img.y > H + 12) {
          petal.img.y = 270;
        }
      }
    }

    onShutdown() {
      this.clouds = [];
      this.petals = [];
      this.buttons = [];
      this.focusIndex = -1;
      /* 离开菜单时收起设置弹窗，避免遮挡其它场景 */
      if (PTS.OverlayUI && PTS.OverlayUI.isOpen()) {
        PTS.OverlayUI.closeSettings(true);
      }
    }
  }

  PTS.MenuScene = MenuScene;
})();
