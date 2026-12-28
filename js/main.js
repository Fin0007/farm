/* ==========================================================================
   《像素小镇物语》启动入口
   只负责：依赖检查、初始化 DOM 覆盖层与音频、创建 Phaser 3 游戏实例
   场景逻辑分布在 js/scenes/ 下各自的文件中
   ========================================================================== */

(function () {
  function showBootError(message) {
    const root = document.getElementById('game-root');
    if (!root) return;
    const box = document.createElement('div');
    box.className = 'boot-error';
    box.innerHTML = message;
    root.appendChild(box);
  }

  if (!window.Phaser || !window.PTS) {
    showBootError('游戏引擎加载失败：未找到 Phaser 3 或配置模块。<br>请确认 lib/phaser.min.js 与 js/config.js 存在后刷新页面。');
    return;
  }

  let booted = false;

  function startGame() {
    if (booted) return;
    if (!document.getElementById('game-root')) return;
    booted = true;

    /* 初始化 DOM 覆盖层（设置弹窗 / 轻提示）并应用已保存的音量设置 */
    PTS.OverlayUI.init();
    PTS.AudioManager.setVolumes(PTS.SaveManager.getSettings());

    /* 浏览器自动播放策略：首次用户手势后解锁音频并启动背景音乐 */
    function unlockAudio() {
      PTS.AudioManager.unlock();
    }
    document.addEventListener('pointerdown', unlockAudio);
    document.addEventListener('keydown', unlockAudio);

    const config = {
      type: Phaser.AUTO,
      parent: 'game-root',
      width: PTS.GAME_WIDTH,
      height: PTS.GAME_HEIGHT,
      backgroundColor: '#83b9d2',
      pixelArt: true,
      roundPixels: true,
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: PTS.GAME_WIDTH,
        height: PTS.GAME_HEIGHT
      },
      scene: [PTS.MenuScene, PTS.CharacterSelectScene, PTS.FarmScene, PTS.ShopScene, PTS.DecorationShopScene]
    };

    PTS.game = new Phaser.Game(config);
  }

  /* 等待本地像素字体（Press Start 2P）加载后再创建画布文字，最多等待 1200ms */
  let started = false;
  function safeStart() {
    if (started) return;
    started = true;
    startGame();
  }

  if (document.fonts && typeof document.fonts.load === 'function') {
    document.fonts.load('20px "Press Start 2P"').then(safeStart).catch(safeStart);
  } else {
    window.setTimeout(safeStart, 0);
  }
  window.setTimeout(safeStart, 1200);
})();
