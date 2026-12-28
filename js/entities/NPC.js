/* ==========================================================================
   NPC.js —— 小镇 NPC（固定地图位置 · 本地预设对话 · 像素形象 / 头像）
   NPC 列表：
   - 森野婆婆（种子店老板，action: 'shop'）→ 对话结束打开种子商店
   - 小林（发布农作物订单，action: 'quest'）→ 对话结束打开收购订单面板
   - 阿澈（木匠，负责农场装饰，action: 'decor'）→ 对话结束打开装饰商店
   ========================================================================== */

(function () {
  const TILE = 32;

  /* 本地预设对话（每个 NPC 多组对话，每次交谈按顺序循环；每组多条，点击 / 空格继续） */
  PTS.NPC_DEFS = [
    {
      id: 'grandma',
      name: '森野婆婆',
      role: '种子店老板',
      tileCol: 5,
      tileRow: 6,
      action: 'shop',
      dialogues: [
        [
          '哎呀，是刚搬来的小农场主吧？',
          '我是森野婆婆，在镇上卖种子已经好多年啦。',
          '萝卜、草莓、玉米和鲜花的种子我这儿都有，要来看看吗？'
        ],
        [
          '今天的种子都很新鲜哦，粒粒饱满。',
          '种下去记得每天浇水，别让它们渴着。',
          '要补货的话，就看看我的种子摊吧！'
        ],
        [
          '你种出来的农作物，小林那孩子可喜欢收啦。',
          '攒够了金币，也可以去阿澈那里挑几件农场装饰。',
          '来吧，看看今天要添些什么种子？'
        ]
      ]
    },
    {
      id: 'xiaolin',
      name: '小林',
      role: '农作物订单',
      tileCol: 9,
      tileRow: 12,
      action: 'quest',
      dialogues: [
        [
          '你好呀！我是小林，负责帮镇上的食堂收集新鲜农作物。',
          '我这儿挂着几张收购订单，完成后会付你金币。',
          '来看看有没有你能交的订单吧！'
        ],
        [
          '农作物的品质真不错，镇上的大家都夸呢。',
          '手头有成熟的萝卜、草莓、玉米或鲜花的话，就交给我吧。'
        ],
        [
          '订单都是现结的，交齐材料立刻发金币。',
          '先看看今天的订单清单吧。'
        ]
      ]
    },
    {
      id: 'ache',
      name: '阿澈',
      role: '农场木匠',
      tileCol: 18,
      tileRow: 10,
      action: 'decor',
      dialogues: [
        [
          '嘿，我是木匠阿澈。',
          '农舍要是想添点装饰，尽管来找我。',
          '木栅栏、花盆、小木椅、路灯、花圃和小水井，我都能做，来看看吧！'
        ],
        [
          '好木头要慢慢刨，好装饰要细细摆。',
          '我刚做了一批新样式的农场装饰，要不要挑几件？'
        ],
        [
          '把农场打扮得漂漂亮亮的，住着也舒心。',
          '来我的装饰铺子看看吧。'
        ]
      ]
    }
  ];

  const SKIN = 0xF2D3B3;
  const SKIN_SHADE = 0xE8C6A4;
  const EYE = 0x4E3324;
  const BLUSH = 0xE9A9A1;
  const MOUTH = 0xC97F6E;
  const SHOE = 0x6E4B36;

  /* 地图上的 NPC 小像素人（28×44，脚底在 baseY） */
  function drawSprite(g, id, x, baseY) {
    const u = 2;
    const gx = x - 14;
    const gy = baseY - 44;
    const r = function (px, py, pw, ph, color, alpha) {
      g.fillStyle(color, alpha === undefined ? 1 : alpha);
      g.fillRect(gx + px * u, gy + py * u, pw * u, ph * u);
    };

    /* 脚下阴影（与玩家/橘猫一致的暖棕软阴影，比例略小于玩家） */
    g.fillStyle(0x4E3B2A, 0.24);
    g.fillRect(x - 10, baseY - 2, 20, 3);
    g.fillStyle(0x4E3B2A, 0.16);
    g.fillRect(x - 8, baseY + 1, 16, 1);

    if (id === 'grandma') {
      /* 银灰发髻 + 头发 */
      r(5, 0, 4, 3, 0xD8D4CE); r(4, 1, 1, 2, 0xB8B4AE); r(9, 1, 1, 2, 0xB8B4AE); r(6, 0, 2, 1, 0xF0ECE6);
      r(4, 3, 6, 3, 0xD8D4CE); r(4, 3, 1, 6, 0xC4C0BA); r(9, 3, 1, 6, 0xC4C0BA);
      /* 脸 */
      r(5, 5, 4, 5, SKIN);
      r(6, 7, 1, 1, EYE); r(8, 7, 1, 1, EYE);
      r(5, 8, 1, 1, BLUSH, 0.8); r(8, 8, 1, 1, BLUSH, 0.8);
      r(6, 9, 2, 1, MOUTH);
      /* 和服 + 绿围裙 */
      r(3, 10, 8, 8, 0xE4D2B0);
      r(5, 11, 4, 7, 0x8FBF78);
      r(4, 10, 6, 1, 0xFFF7E2);
      r(5, 13, 4, 1, 0x6FA35C);
      r(2, 11, 2, 6, 0xE4D2B0); r(10, 11, 2, 6, 0xE4D2B0);
      r(2, 17, 2, 1, SKIN); r(10, 17, 2, 1, SKIN);
      /* 拐杖 */
      r(11, 10, 1, 11, 0x8A5F42); r(10, 9, 3, 1, 0x8A5F42); r(10, 10, 1, 1, 0x8A5F42);
      /* 裙摆与鞋 */
      r(4, 18, 6, 2, 0xD4BE9A);
      r(4, 20, 2, 2, SHOE); r(8, 20, 2, 2, SHOE);
    } else if (id === 'xiaolin') {
      /* 棕发 + 嫩芽绿头巾 */
      r(4, 2, 6, 3, 0x6E4B36); r(3, 4, 1, 4, 0x6E4B36); r(10, 4, 1, 4, 0x6E4B36);
      r(4, 4, 6, 1, 0x8FBF78); r(10, 3, 2, 2, 0x8FBF78);
      /* 脸 */
      r(5, 5, 4, 5, SKIN);
      r(6, 7, 1, 1, EYE); r(8, 7, 1, 1, EYE);
      r(5, 8, 1, 1, BLUSH, 0.7); r(8, 8, 1, 1, BLUSH, 0.7);
      r(6, 9, 2, 1, MOUTH);
      /* 白衬衫 + 棕马甲 */
      r(3, 10, 8, 7, 0xF4E9CA);
      r(3, 10, 2, 7, 0x9A6B45); r(9, 10, 2, 7, 0x9A6B45);
      r(5, 10, 4, 1, 0xFFF7E2);
      r(2, 11, 2, 5, 0xF4E9CA); r(10, 11, 2, 5, 0xF4E9CA);
      r(2, 16, 2, 1, SKIN); r(10, 16, 2, 1, SKIN);
      /* 订单本 */
      r(10, 13, 3, 4, 0x6E4B36); r(11, 14, 2, 3, 0xFFF7E2); r(11, 15, 2, 1, BLUSH);
      /* 裤子与鞋 */
      r(4, 17, 6, 3, 0x8A6B4E); r(6, 18, 1, 2, 0x6E4B36);
      r(4, 20, 2, 2, SHOE); r(8, 20, 2, 2, SHOE);
    } else {
      /* 阿澈：天蓝头巾 + 棕发 */
      r(4, 2, 6, 2, 0x5E97B2); r(10, 2, 2, 2, 0x83B9D2);
      r(4, 4, 6, 1, 0x83B9D2); r(3, 4, 1, 4, 0x6E4B36); r(10, 4, 1, 4, 0x6E4B36);
      /* 脸 */
      r(5, 5, 4, 5, SKIN);
      r(6, 7, 1, 1, EYE); r(8, 7, 1, 1, EYE);
      r(5, 8, 1, 1, BLUSH, 0.7); r(8, 8, 1, 1, BLUSH, 0.7);
      r(6, 9, 2, 1, MOUTH);
      /* 蓝色工作衬衫 + 木匠围裙 */
      r(3, 10, 8, 4, 0x83B9D2); r(5, 10, 4, 1, 0xFFF7E2);
      r(2, 11, 2, 4, 0x83B9D2); r(10, 11, 2, 4, 0x83B9D2);
      r(2, 15, 2, 1, SKIN); r(10, 15, 2, 1, SKIN);
      r(4, 12, 6, 7, 0xB88962); r(4, 14, 6, 1, 0xF2C94C);
      /* 锤子 */
      r(11, 10, 1, 5, 0x8A5F42); r(10, 9, 3, 2, 0xB9C4CC);
      /* 裤子与鞋 */
      r(4, 19, 6, 2, 0x6E5A4A); r(6, 20, 1, 1, 0x54443A);
      r(4, 20, 2, 2, 0x4E3A2C); r(8, 20, 2, 2, 0x4E3A2C);
    }
  }

  /* 对话框头像（96×96 = 24×24 像素格，scale 4） */
  function drawPortrait(g, id, x, y) {
    const u = 4;
    const r = function (px, py, pw, ph, color, alpha) {
      g.fillStyle(color, alpha === undefined ? 1 : alpha);
      g.fillRect(x + px * u, y + py * u, pw * u, ph * u);
    };

    if (id === 'grandma') {
      r(0, 0, 24, 24, 0xE8F0DA);
      /* 发髻与银发 */
      r(9, 2, 6, 3, 0xD8D4CE); r(8, 3, 2, 2, 0xB8B4AE); r(14, 3, 2, 2, 0xB8B4AE); r(10, 1, 4, 2, 0xF0ECE6);
      r(5, 6, 14, 3, 0xD8D4CE); r(5, 6, 2, 9, 0xC4C0BA); r(17, 6, 2, 9, 0xC4C0BA); r(6, 5, 12, 2, 0xE8E4DF);
      /* 脸 */
      r(8, 7, 8, 8, SKIN); r(9, 6, 6, 1, SKIN); r(9, 15, 6, 1, SKIN_SHADE);
      r(9, 10, 2, 2, EYE); r(14, 10, 2, 2, EYE);
      r(10, 11, 1, 1, 0xFFF7E2); r(15, 11, 1, 1, 0xFFF7E2);
      r(8, 12, 2, 1, BLUSH); r(15, 12, 2, 1, BLUSH);
      r(11, 13, 2, 1, MOUTH);
      /* 和服 + 围裙 + 衣领 */
      r(3, 18, 18, 6, 0xE4D2B0); r(4, 17, 4, 2, 0xE4D2B0); r(16, 17, 4, 2, 0xE4D2B0);
      r(9, 18, 6, 6, 0x8FBF78); r(10, 20, 4, 1, 0x6FA35C); r(11, 22, 2, 1, 0x6FA35C);
      r(8, 17, 2, 1, 0xFFF7E2); r(14, 17, 2, 1, 0xFFF7E2); r(11, 18, 2, 1, 0xFFF7E2);
      /* 拐杖头 */
      r(19, 18, 2, 6, 0x8A5F42); r(18, 17, 3, 1, 0x8A5F42);
    } else if (id === 'xiaolin') {
      r(0, 0, 24, 24, 0xFBF0D8);
      /* 棕发 */
      r(5, 5, 14, 3, 0x6E4B36); r(5, 8, 2, 7, 0x6E4B36); r(17, 8, 2, 7, 0x6E4B36); r(7, 4, 10, 2, 0x7E5A42);
      /* 绿头巾 */
      r(6, 7, 12, 2, 0x8FBF78); r(17, 6, 3, 3, 0x8FBF78); r(18, 9, 2, 2, 0x6FA35C);
      /* 脸 */
      r(8, 8, 8, 8, SKIN); r(9, 16, 6, 1, SKIN_SHADE);
      r(9, 11, 2, 2, EYE); r(14, 11, 2, 2, EYE);
      r(10, 12, 1, 1, 0xFFF7E2); r(15, 12, 1, 1, 0xFFF7E2);
      r(8, 13, 2, 1, BLUSH); r(15, 13, 2, 1, BLUSH);
      r(11, 14, 2, 1, MOUTH);
      /* 白衬衫 + 棕马甲 */
      r(3, 18, 18, 6, 0xF4E9CA); r(4, 17, 4, 2, 0xF4E9CA); r(16, 17, 4, 2, 0xF4E9CA);
      r(4, 18, 5, 6, 0x9A6B45); r(15, 18, 5, 6, 0x9A6B45);
      r(9, 18, 6, 2, 0xFFF7E2); r(10, 20, 4, 1, 0xE4D2B0);
      /* 订单本 */
      r(18, 19, 4, 5, 0x6E4B36); r(19, 20, 2, 3, 0xFFF7E2); r(19, 21, 2, 1, BLUSH);
    } else {
      r(0, 0, 24, 24, 0xD9EAF2);
      /* 天蓝头巾 + 棕发 */
      r(5, 4, 14, 3, 0x5E97B2); r(7, 3, 10, 2, 0x83B9D2); r(17, 4, 3, 2, 0x83B9D2); r(19, 6, 2, 4, 0x5E97B2);
      r(5, 7, 2, 6, 0x6E4B36); r(17, 7, 2, 6, 0x6E4B36);
      /* 脸 */
      r(8, 8, 8, 8, SKIN); r(9, 16, 6, 1, SKIN_SHADE);
      r(9, 11, 2, 2, EYE); r(14, 11, 2, 2, EYE);
      r(10, 12, 1, 1, 0xFFF7E2); r(15, 12, 1, 1, 0xFFF7E2);
      r(8, 13, 2, 1, BLUSH); r(15, 13, 2, 1, BLUSH);
      r(11, 14, 2, 1, MOUTH);
      /* 蓝衬衫 + 木匠围裙 */
      r(3, 18, 18, 6, 0x83B9D2); r(4, 17, 4, 2, 0x83B9D2); r(16, 17, 4, 2, 0x83B9D2);
      r(8, 18, 8, 6, 0xB88962); r(9, 19, 2, 4, 0x9A6B45); r(13, 19, 2, 4, 0x9A6B45);
      r(8, 18, 8, 1, 0xF2C94C);
      /* 小锤子 */
      r(19, 18, 2, 6, 0x8A5F42); r(18, 17, 4, 2, 0xB9C4CC);
    }
  }

  PTS.NPC_DRAW = {
    sprite: function (g, id, x, baseY) { drawSprite(g, id, x, baseY); },
    portrait: function (g, id, x, y) { drawPortrait(g, id, x, y); }
  };

  class NPC {
    constructor(scene, def, save) {
      this.scene = scene;
      this.id = def.id;
      this.name = def.name;
      this.role = def.role || '';
      this.action = def.action || '';
      this.dialogues = def.dialogues || [];
      this.tileCol = def.tileCol;
      this.tileRow = def.tileRow;
      this.x = def.tileCol * TILE + TILE / 2;
      this.y = def.tileRow * TILE + 24;
      this.save = save || null;
      /* 交谈次数记入存档（save.npcs.talkCounts），下次再聊会换下一组预设对话 */
      const counts = this.save && this.save.npcs && this.save.npcs.talkCounts;
      this.talkCount = (counts && typeof counts[this.id] === 'number') ? counts[this.id] : 0;
      this.near = false;

      /* 地图像素形象（depth 9，玩家 depth 10） */
      this.g = scene.add.graphics().setDepth(9);
      drawSprite(this.g, this.id, this.x, this.y);

      /* 靠近提示气泡（按 E 对话） */
      this.indicatorG = scene.add.graphics().setDepth(12).setVisible(false);
      const g = this.indicatorG;
      const bx = Math.round(this.x) - 20;
      const by = Math.round(this.y) - 78;
      PTS.PixelDrawing.pixelRect(g, bx + 2, by + 3, 40, 26, PTS.COLORS.woodShadow, 0.3, 6);
      PTS.PixelDrawing.pixelRect(g, bx, by, 40, 26, PTS.COLORS.woodDeep, 1, 6);
      PTS.PixelDrawing.pixelRect(g, bx + 3, by + 3, 34, 20, 0xFFF7E2, 1, 4);
      g.fillStyle(PTS.COLORS.woodDeep, 1);
      g.fillRect(bx + 16, by + 26, 3, 3);
      g.fillRect(bx + 19, by + 29, 3, 3);
      this.indicatorText = scene.add.text(Math.round(this.x), by + 13, 'E', {
        fontFamily: PTS.FONT_PIXEL,
        fontSize: '9px',
        color: '#6E4B36',
        padding: { top: 2, bottom: 2, left: 2, right: 2 }
      }).setOrigin(0.5).setDepth(13).setVisible(false);
    }

    getRenderObjects() {
      return [this.g, this.indicatorG, this.indicatorText];
    }

    /* 脚底碰撞矩形（交给 Player 的 obstacles 列表） */
    getSolidRect() {
      return { x: this.x - 11, y: this.y - 14, w: 22, h: 16 };
    }

    /* 取下一组预设对话（多组循环，交谈次数写入存档） */
    pickDialogue() {
      const sets = this.dialogues;
      if (!sets || !sets.length) return [];
      const idx = this.talkCount % sets.length;
      this.talkCount++;
      if (this.save) {
        if (!this.save.npcs || typeof this.save.npcs !== 'object') this.save.npcs = { talkCounts: {} };
        if (!this.save.npcs.talkCounts || typeof this.save.npcs.talkCounts !== 'object') this.save.npcs.talkCounts = {};
        this.save.npcs.talkCounts[this.id] = this.talkCount;
      }
      return sets[idx].slice();
    }

    setNear(value) {
      const near = !!value;
      if (this.near === near) return;
      this.near = near;
      this.indicatorG.setVisible(near);
      this.indicatorText.setVisible(near);
    }
  }

  PTS.NPC = NPC;
})();
