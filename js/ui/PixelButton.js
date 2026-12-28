/* ==========================================================================
   像素风按钮组件（奶油白面 + 木质棕边框）
   特性：悬停 / 键盘选中高亮、按下位移、像素投影、点击与悬停音效
   ========================================================================== */

(function () {
  const C = PTS.COLORS;
  const PD = PTS.PixelDrawing;

  class PixelButton extends Phaser.GameObjects.Container {
    /**
     * @param {Phaser.Scene} scene 所在场景
     * @param {number} x 中心 x
     * @param {number} y 中心 y
     * @param {number} width 宽度
     * @param {number} height 高度
     * @param {string} label 按钮文字
     * @param {Function} onClick 点击回调
     * @param {Object} [options] { fontSize, depth }
     */
    constructor(scene, x, y, width, height, label, onClick, options) {
      super(scene, x, y);
      const opts = options || {};

      this.buttonWidth = width;
      this.buttonHeight = height;
      this.baseX = x;
      this.baseY = y;
      this.onClick = typeof onClick === 'function' ? onClick : function () {};
      this.enabled = true;
      this.isHovered = false;
      this.isFocused = false;
      this.isPressed = false;

      /* 背景层：全部像素矩形在 draw() 中重绘 */
      this.bg = scene.add.graphics();

      /* 文字层 */
      this.label = scene.add.text(0, -1, label, {
        fontFamily: PTS.FONT_CN,
        fontSize: (opts.fontSize || 26) + 'px',
        fontStyle: 'bold',
        color: '#6E4B36',
        letterSpacing: 3,
        padding: { top: 4, bottom: 4, left: 4, right: 4 }
      }).setOrigin(0.5);

      /* 交互热区：使用居中原点的 Zone，保证触控 / 鼠标命中的范围准确 */
      this.zone = scene.add.zone(0, 0, width, height).setOrigin(0.5);
      this.zone.setInteractive({ useHandCursor: true });

      this.add([this.bg, this.label, this.zone]);
      this.setDepth(opts.depth || 20);
      this.draw();

      this.zone.on('pointerover', () => {
        if (!this.enabled) return;
        this.isHovered = true;
        this.refresh(true);
      });

      this.zone.on('pointerout', () => {
        this.isHovered = false;
        this.isPressed = false;
        this.refresh(false);
      });

      this.zone.on('pointerdown', () => {
        if (!this.enabled) return;
        /* DOM 弹窗（设置 / 确认框）打开时拦截画布点击，避免点击穿透到下层按钮 */
        if (PTS.OverlayUI && PTS.OverlayUI.isOpen()) return;
        this.isPressed = true;
        PTS.AudioManager.unlock();
        this.refresh(false);
      });

      this.zone.on('pointerup', () => {
        if (!this.enabled) return;
        if (PTS.OverlayUI && PTS.OverlayUI.isOpen()) {
          this.isPressed = false;
          this.refresh(false);
          return;
        }
        const wasPressed = this.isPressed;
        this.isPressed = false;
        this.refresh(false);
        if (wasPressed) this.activate();
      });

      scene.add.existing(this);
    }

    /* 是否处于高亮状态（鼠标悬停或键盘选中） */
    isActive() {
      return this.isHovered || this.isFocused;
    }

    /* 刷新外观：重绘像素底图、更新文字颜色与缩放补间 */
    refresh(playHoverSound) {
      const active = this.isActive();
      this.draw();
      this.label.setColor(active ? '#5A3E2E' : '#6E4B36');
      this.label.y = this.isPressed ? 2 : (active ? -2 : -1);

      const targetScale = this.isPressed ? 0.97 : (active ? 1.04 : 1);
      if (this.scene && this.scene.tweens) {
        this.scene.tweens.add({
          targets: this,
          scaleX: targetScale,
          scaleY: targetScale,
          duration: 110,
          ease: 'Quad.easeOut'
        });
      }

      if (playHoverSound && this.enabled) {
        PTS.AudioManager.unlock();
        PTS.AudioManager.playSfx('hover');
      }
    }

    /* 绘制像素按钮底板 */
    draw() {
      const g = this.bg;
      const w = this.buttonWidth;
      const h = this.buttonHeight;
      const active = this.isActive();
      const pressed = this.isPressed;
      const offsetY = pressed ? 3 : 0;

      g.clear();

      /* 轻量落影与细木框：保留像素轮廓，减少厚重按钮感 */
      PD.pixelRect(g, -w / 2, -h / 2 + 5, w, h, C.woodShadow, 0.2, 8);

      /* 外框：默认浅木棕，高亮时略加深 */
      PD.pixelRect(g, -w / 2, -h / 2 + offsetY, w, h, active ? C.woodDark : C.wood, 1, 8);

      /* 内面：奶油白，四角做更柔和的像素切角 */
      PD.pixelRect(g, -w / 2 + 4, -h / 2 + 4 + offsetY, w - 8, h - 8, active ? C.creamLight : C.cream, 1, 6);

      /* 顶部细高光 */
      g.fillStyle(0xffffff, active ? 0.72 : 0.55);
      g.fillRect(-w / 2 + 16, -h / 2 + 8 + offsetY, w - 32, 2);

      /* 底部装饰条：高亮时转为樱花粉 */
      g.fillStyle(active ? C.sakura : C.creamShade, 1);
      g.fillRect(-w / 2 + 14, h / 2 - 13 + offsetY, w - 28, 3);

      /* 高亮时左侧出现樱花粉像素菱形指示 */
      if (active) {
        const ix = -w / 2 + 28;
        const iy = offsetY;
        g.fillStyle(C.sakura, 1);
        g.fillRect(ix - 2, iy - 6, 4, 12);
        g.fillRect(ix - 6, iy - 2, 12, 4);
        g.fillRect(ix - 4, iy - 4, 8, 8);
        g.fillStyle(C.creamLight, 1);
        g.fillRect(ix - 2, iy - 2, 4, 4);
      }
    }

    /* 键盘选中状态 */
    setFocused(focused) {
      if (this.isFocused === focused) return;
      this.isFocused = focused;
      this.refresh(false);
    }

    /* 触发点击（鼠标 / 触控 / 键盘共用） */
    activate() {
      if (!this.enabled) return;
      PTS.AudioManager.unlock();
      PTS.AudioManager.playSfx('click');
      this.onClick();
    }

    /* 复位交互状态（场景切换或重新进入时使用） */
    resetState() {
      this.isHovered = false;
      this.isFocused = false;
      this.isPressed = false;
      this.setScale(1);
      this.refresh(false);
    }
  }

  PTS.PixelButton = PixelButton;
})();
