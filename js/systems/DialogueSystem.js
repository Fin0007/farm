/* ==========================================================================
   DialogueSystem.js —— NPC 对话框系统（UI 相机层）
   - 显示 NPC 头像、姓名、身份、对话文本与进度
   - 多条预设对话逐句展示：点击对话框或按空格继续，最后一句结束后触发对应动作
   - Esc 可取消对话（不触发后续动作）
   - 第一版完全使用本地预设文本，不接入大语言模型
   ========================================================================== */

(function () {
  const W = PTS.GAME_WIDTH;
  const H = PTS.GAME_HEIGHT;

  /* 对话框布局（UI 坐标，960×640） */
  const BOX = { x: 56, y: 448, w: 848, h: 176 };
  const PORTRAIT = { x: 76, y: 468, w: 112, h: 112 };

  class DialogueSystem {
    constructor(scene, options) {
      this.scene = scene;
      this.isVisible = false;
      this.lines = [];
      this.index = 0;
      this.npc = null;
      this.onEnd = null;
      this.onOpen = options && typeof options.onOpen === 'function' ? options.onOpen : null;
      this.onClose = options && typeof options.onClose === 'function' ? options.onClose : null;
      this.objects = [];

      const self = this;

      /* 半透明底部压暗，突出对话框 */
      this.gDim = scene.add.graphics().setDepth(59).setVisible(false);
      this.gDim.fillStyle(0x14100C, 1);
      this.gDim.fillRect(0, 420, W, H - 420);
      this.gDim.setAlpha(0.28);

      /* 对话框底板 + 头像框 */
      this.gPanel = scene.add.graphics().setDepth(60).setVisible(false);
      PTS.PixelDrawing.pixelRect(this.gPanel, BOX.x + 4, BOX.y + 6, BOX.w, BOX.h, 0x14100C, 0.35, 12);
      PTS.PixelDrawing.pixelRect(this.gPanel, BOX.x, BOX.y, BOX.w, BOX.h, PTS.COLORS.woodDeep, 1, 12);
      PTS.PixelDrawing.pixelRect(this.gPanel, BOX.x + 6, BOX.y + 6, BOX.w - 12, BOX.h - 12, 0xFFF7E2, 1, 10);
      this.gPanel.fillStyle(PTS.COLORS.wood, 0.35);
      this.gPanel.fillRect(BOX.x + 22, BOX.y + 16, BOX.w - 44, 2);
      this.gPanel.fillRect(BOX.x + 22, BOX.y + BOX.h - 18, BOX.w - 44, 2);
      /* 头像框外底 */
      PTS.PixelDrawing.pixelRect(this.gPanel, PORTRAIT.x - 4, PORTRAIT.y - 4, PORTRAIT.w + 8, PORTRAIT.h + 8, PTS.COLORS.woodDark, 1, 8);
      PTS.PixelDrawing.pixelRect(this.gPanel, PORTRAIT.x, PORTRAIT.y, PORTRAIT.w, PORTRAIT.h, 0xFFF7E2, 1, 6);

      /* 头像层（每次换行按 NPC 重绘） */
      this.gPortrait = scene.add.graphics().setDepth(61).setVisible(false);

      /* 姓名牌 */
      this.gName = scene.add.graphics().setDepth(61).setVisible(false);

      const mk = function (x, y, text, fontSize, color, ox, oy, extra) {
        const style = Object.assign({
          fontFamily: PTS.FONT_CN, fontSize: fontSize, fontStyle: 'bold',
          color: color, padding: { top: 2, bottom: 2, left: 2, right: 2 }
        }, extra || {});
        return scene.add.text(x, y, text, style).setOrigin(ox, oy).setDepth(62).setVisible(false);
      };

      this.nameText = mk(212, 478, '', '23px', '#6E4B36', 0, 0.5);
      this.roleText = mk(0, 502, '', '14px', '#8A6B4E', 0, 0.5);
      this.textText = mk(212, 522, '', '18px', '#5A3D2B', 0, 0, {
        wordWrap: { width: 662, useAdvancedWrap: true }, lineSpacing: 7
      });
      this.progressText = mk(PORTRAIT.x + PORTRAIT.w / 2, 602, '', '13px', '#8A6B4E', 0.5, 0.5, {
        fontFamily: PTS.FONT_CN
      });
      this.hintText = mk(BOX.x + BOX.w - 28, 602, '', '14px', '#8A6B4E', 1, 0.5);

      this.objects = [
        this.gDim, this.gPanel, this.gPortrait, this.gName,
        this.nameText, this.roleText, this.textText, this.progressText, this.hintText
      ];

      /* 对话层由主相机忽略（仅 UI 相机可见），并加入场景 HUD 对象统一管理 */
      if (scene.cameras && scene.cameras.main) scene.cameras.main.ignore(this.objects);
      if (scene.hudObjects) {
        for (let i = 0; i < this.objects.length; i++) scene.hudObjects.push(this.objects[i]);
      }
      this._hidden = true;
      this.setObjectsVisible(false);
    }

    getObjects() {
      return this.objects;
    }

    isOpen() {
      return this.isVisible;
    }

    setObjectsVisible(v) {
      for (let i = 0; i < this.objects.length; i++) this.objects[i].setVisible(v);
    }

    /* 开始一段对话：npc 提供 name / role / id；lines 为预设台词数组；onEnd 为最后一句后触发的动作 */
    start(npc, lines, onEnd) {
      if (!npc || !lines || !lines.length) return;
      this.npc = npc;
      this.lines = lines.slice();
      this.index = 0;
      this.onEnd = typeof onEnd === 'function' ? onEnd : null;
      this.isVisible = true;
      this.setObjectsVisible(true);
      this.renderLine();
      if (this.onOpen) this.onOpen();
    }

    renderLine() {
      const npc = this.npc;
      if (!npc) return;
      const line = this.lines[this.index] || '';
      const total = this.lines.length;

      this.nameText.setText(npc.name || '');
      this.roleText.setText(npc.role || '');
      /* 姓名牌背景随姓名长度自适应 */
      const nameW = Math.max(96, Math.ceil(this.nameText.width) + 26);
      this.roleText.setX(212 + nameW + 2);
      this.gName.clear();
      PTS.PixelDrawing.pixelRect(this.gName, 208, 466, nameW, 25, PTS.COLORS.sakuraLight, 1, 4);
      this.gName.fillStyle(PTS.COLORS.sakura, 0.85);
      this.gName.fillRect(212, 487, nameW - 8, 2);

      this.textText.setText(line);
      this.progressText.setText((this.index + 1) + ' / ' + total);
      this.hintText.setText(this.index >= total - 1 ? '点击 / 空格 结束对话 ▸' : '点击 / 空格 继续 ▸');

      /* 头像：底色 + NPC 像素头像（96×96） */
      this.gPortrait.clear();
      PTS.PixelDrawing.pixelRect(this.gPortrait, PORTRAIT.x - 4, PORTRAIT.y - 4, PORTRAIT.w + 8, PORTRAIT.h + 8, PTS.COLORS.woodDark, 1, 8);
      PTS.PixelDrawing.pixelRect(this.gPortrait, PORTRAIT.x, PORTRAIT.y, PORTRAIT.w, PORTRAIT.h, 0xFFF7E2, 1, 6);
      PTS.NPC_DRAW.portrait(this.gPortrait, npc.id, PORTRAIT.x + 8, PORTRAIT.y + 8);
    }

    /* 推进到下一句；最后一句后关闭并执行 onEnd 动作 */
    advance() {
      if (!this.isVisible) return false;
      if (this.index < this.lines.length - 1) {
        this.index++;
        this.renderLine();
        if (PTS.AudioManager) PTS.AudioManager.playSfx('hover');
        return true;
      }
      const cb = this.onEnd;
      this.close();
      if (cb) cb();
      return true;
    }

    /* 关闭对话框（清除回调） */
    close() {
      const wasVisible = this.isVisible;
      this.isVisible = false;
      this.lines = [];
      this.index = 0;
      this.npc = null;
      this.onEnd = null;
      this.setObjectsVisible(false);
      if (wasVisible && this.onClose) this.onClose();
    }

    /* Esc 取消：不触发后续动作 */
    cancel() {
      if (!this.isVisible) return;
      this.close();
    }
  }

  DialogueSystem.BOX = BOX;
  DialogueSystem.PORTRAIT = PORTRAIT;
  PTS.DialogueSystem = DialogueSystem;
})();
