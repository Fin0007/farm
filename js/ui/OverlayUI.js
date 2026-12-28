/* ==========================================================================
   DOM 覆盖层：游戏设置弹窗 + 全局轻提示
   与 Phaser 场景解耦，任何场景都可以通过 PTS.OverlayUI 调用
   ========================================================================== */

(function () {
  const els = {};
  let initialized = false;
  let modalOpen = false;
  let confirmState = null;
  let toastTimer = null;
  let toastHideTimer = null;
  let lastPreviewTime = 0;

  function $(id) {
    return document.getElementById(id);
  }

  /* 同步滑块已填充比例（用于轨道双色渐变） */
  function syncSlider(input) {
    const min = Number(input.min) || 0;
    const max = Number(input.max) || 100;
    const value = Number(input.value);
    const pct = max === min ? 0 : ((value - min) / (max - min)) * 100;
    input.style.setProperty('--fill', pct.toFixed(1) + '%');
  }

  /* 将设置渲染到弹窗控件 */
  function renderSettings(settings) {
    const bgmPct = Math.round(settings.bgmVolume * 100);
    const sfxPct = Math.round(settings.sfxVolume * 100);
    els.bgm.value = String(bgmPct);
    els.sfx.value = String(sfxPct);
    syncSlider(els.bgm);
    syncSlider(els.sfx);
    els.bgmValue.textContent = bgmPct + '%';
    els.sfxValue.textContent = sfxPct + '%';
  }

  function currentSettings() {
    return {
      bgmVolume: Number(els.bgm.value) / 100,
      sfxVolume: Number(els.sfx.value) / 100
    };
  }

  function persist() {
    PTS.SaveManager.saveSettings(currentSettings());
  }

  function onBgmInput() {
    syncSlider(els.bgm);
    const value = Number(els.bgm.value) / 100;
    els.bgmValue.textContent = Math.round(value * 100) + '%';
    PTS.AudioManager.setBgmVolume(value);
    persist();
  }

  function onSfxInput() {
    syncSlider(els.sfx);
    const value = Number(els.sfx.value) / 100;
    els.sfxValue.textContent = Math.round(value * 100) + '%';
    PTS.AudioManager.setSfxVolume(value);
    persist();

    /* 拖动时节流试听，帮助确认音效音量 */
    const now = Date.now();
    if (now - lastPreviewTime > 200) {
      lastPreviewTime = now;
      PTS.AudioManager.unlock();
      PTS.AudioManager.playSfx('hover');
    }
  }

  function openSettings() {
    if (!initialized) return;
    if (confirmState) closeConfirm(false);
    hideToast();
    const settings = PTS.SaveManager.getSettings();
    PTS.AudioManager.setVolumes(settings);
    renderSettings(settings);
    els.modal.classList.remove('hidden');
    modalOpen = true;
    window.setTimeout(function () {
      if (modalOpen) {
        try {
          els.bgm.focus({ preventScroll: true });
        } catch (err) {
          els.bgm.focus();
        }
      }
    }, 30);
  }

  function closeSettings(shouldPersist) {
    if (!initialized) return;
    if (shouldPersist !== false) persist();
    els.modal.classList.add('hidden');
    modalOpen = false;
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
  }

  function isOpen() {
    return modalOpen;
  }

  /* 通用确认弹窗（开始新游戏覆盖提示 / 删除存档确认） */
  function openConfirm(options) {
    if (!initialized || !els.confirmModal) return;
    const opts = options || {};
    if (els.modal && !els.modal.classList.contains('hidden')) closeSettings(true);
    hideToast();
    els.confirmTitle.textContent = opts.title || '确认';
    els.confirmSubtitle.textContent = opts.subtitle || 'CONFIRM';
    els.confirmMessage.textContent = opts.message || '';
    els.confirmCancel.textContent = opts.cancelText || '取消';
    els.confirmOk.textContent = opts.confirmText || '确定';
    els.confirmOk.classList.toggle('pixel-dom-btn--danger', !!opts.danger);
    els.confirmModal.classList.remove('hidden');
    modalOpen = true;
    confirmState = opts;
    window.setTimeout(function () {
      if (confirmState) {
        try {
          els.confirmCancel.focus({ preventScroll: true });
        } catch (err) {
          els.confirmCancel.focus();
        }
      }
    }, 30);
  }

  function closeConfirm(confirmed) {
    if (!confirmState) return;
    const state = confirmState;
    confirmState = null;
    if (els.confirmModal) els.confirmModal.classList.add('hidden');
    modalOpen = !!els.modal && !els.modal.classList.contains('hidden');
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    if (confirmed && typeof state.onConfirm === 'function') {
      state.onConfirm();
    } else if (!confirmed && typeof state.onCancel === 'function') {
      state.onCancel();
    }
  }

  /* 顶部轻提示 */
  function showToast(message, duration) {
    if (!initialized || !els.toast) return;
    window.clearTimeout(toastTimer);
    window.clearTimeout(toastHideTimer);
    els.toast.textContent = message;
    els.toast.classList.remove('hidden');
    /* 强制重排，保证连续调用时过渡重新触发 */
    void els.toast.offsetWidth;
    els.toast.classList.add('show');
    toastTimer = window.setTimeout(hideToast, duration || 2400);
  }

  function hideToast() {
    if (!initialized || !els.toast) return;
    els.toast.classList.remove('show');
    toastHideTimer = window.setTimeout(function () {
      if (!els.toast.classList.contains('show')) {
        els.toast.classList.add('hidden');
      }
    }, 220);
  }

  function init() {
    if (initialized) return;
    els.modal = $('settings-modal');
    els.bgm = $('bgm-volume');
    els.bgmValue = $('bgm-volume-value');
    els.sfx = $('sfx-volume');
    els.sfxValue = $('sfx-volume-value');
    els.test = $('sfx-test');
    els.close = $('settings-close');
    els.toast = $('toast');
    els.confirmModal = $('confirm-modal');
    els.confirmTitle = $('confirm-title');
    els.confirmSubtitle = $('confirm-subtitle');
    els.confirmMessage = $('confirm-message');
    els.confirmCancel = $('confirm-cancel');
    els.confirmOk = $('confirm-ok');

    if (!els.modal || !els.bgm || !els.sfx || !els.bgmValue || !els.sfxValue || !els.toast ||
        !els.confirmModal || !els.confirmTitle || !els.confirmSubtitle || !els.confirmMessage ||
        !els.confirmCancel || !els.confirmOk) {
      console.warn('[OverlayUI] 缺少必要的 DOM 节点，覆盖层初始化跳过');
      return;
    }

    renderSettings(PTS.SaveManager.getSettings());

    els.bgm.addEventListener('input', onBgmInput);
    els.sfx.addEventListener('input', onSfxInput);

    els.test.addEventListener('click', function () {
      PTS.AudioManager.unlock();
      PTS.AudioManager.playSfx('test');
    });

    els.close.addEventListener('click', function () {
      PTS.AudioManager.unlock();
      PTS.AudioManager.playSfx('click');
      closeSettings(true);
    });

    /* 点击遮罩空白处关闭（点击弹窗面板内部不关闭） */
    els.modal.addEventListener('mousedown', function (event) {
      if (event.target === els.modal) closeSettings(true);
    });

    els.confirmModal.addEventListener('mousedown', function (event) {
      if (event.target === els.confirmModal) closeConfirm(false);
    });

    els.confirmCancel.addEventListener('click', function () {
      PTS.AudioManager.unlock();
      PTS.AudioManager.playSfx('hover');
      closeConfirm(false);
    });

    els.confirmOk.addEventListener('click', function () {
      PTS.AudioManager.unlock();
      closeConfirm(true);
    });

    document.addEventListener('keydown', function (event) {
      if (!modalOpen) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (confirmState) closeConfirm(false);
        else closeSettings(true);
      } else if (confirmState && event.key === 'Enter') {
        event.preventDefault();
        closeConfirm(true);
      }
    });

    initialized = true;
  }

  PTS.OverlayUI = {
    init: init,
    openSettings: openSettings,
    closeSettings: closeSettings,
    openConfirm: openConfirm,
    closeConfirm: closeConfirm,
    isOpen: isOpen,
    showToast: showToast,
    hideToast: hideToast
  };
})();
