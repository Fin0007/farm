/* ==========================================================================
   存档与设置管理（LocalStorage）
   - 存档：读 / 写 / 删除 / 是否存在（后续自动存档模块直接复用）
   - 设置：背景音乐音量、音效音量
   ========================================================================== */

(function () {
  const KEYS = PTS.STORAGE;
  const DEFAULTS = PTS.DEFAULT_SETTINGS;

  function clampVolume(value, fallback) {
    const num = Number(value);
    if (!isFinite(num)) return fallback;
    if (num < 0) return 0;
    if (num > 1) return 1;
    return num;
  }

  PTS.SaveManager = {
    /* 是否存在存档 */
    hasSave: function () {
      try {
        const raw = window.localStorage.getItem(KEYS.save);
        if (!raw) return false;
        const data = JSON.parse(raw);
        return !!(data && typeof data === 'object');
      } catch (err) {
        console.warn('[SaveManager] 检查存档失败：', err);
        return false;
      }
    },

    /* 读取存档，不存在或损坏时返回 null */
    load: function () {
      try {
        const raw = window.localStorage.getItem(KEYS.save);
        if (!raw) return null;
        const data = JSON.parse(raw);
        if (!data || typeof data !== 'object') return null;
        return data;
      } catch (err) {
        console.warn('[SaveManager] 读取存档失败：', err);
        return null;
      }
    },

    /* 写入存档 */
    save: function (data) {
      try {
        const payload = Object.assign({}, data || {});
        payload.savedAt = new Date().toISOString();
        window.localStorage.setItem(KEYS.save, JSON.stringify(payload));
        return true;
      } catch (err) {
        console.warn('[SaveManager] 写入存档失败：', err);
        return false;
      }
    },

    /* 删除存档 */
    clear: function () {
      try {
        window.localStorage.removeItem(KEYS.save);
        return true;
      } catch (err) {
        console.warn('[SaveManager] 清除存档失败：', err);
        return false;
      }
    },

    /* 读取音量设置（带默认值与范围修正） */
    getSettings: function () {
      const result = {
        bgmVolume: DEFAULTS.bgmVolume,
        sfxVolume: DEFAULTS.sfxVolume
      };
      try {
        const raw = window.localStorage.getItem(KEYS.settings);
        if (!raw) return result;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          result.bgmVolume = clampVolume(parsed.bgmVolume, DEFAULTS.bgmVolume);
          result.sfxVolume = clampVolume(parsed.sfxVolume, DEFAULTS.sfxVolume);
        }
      } catch (err) {
        console.warn('[SaveManager] 读取设置失败：', err);
      }
      return result;
    },

    /* 保存音量设置 */
    saveSettings: function (settings) {
      try {
        const payload = {
          bgmVolume: clampVolume(settings && settings.bgmVolume, DEFAULTS.bgmVolume),
          sfxVolume: clampVolume(settings && settings.sfxVolume, DEFAULTS.sfxVolume)
        };
        window.localStorage.setItem(KEYS.settings, JSON.stringify(payload));
        return true;
      } catch (err) {
        console.warn('[SaveManager] 保存设置失败：', err);
        return false;
      }
    }
  };
})();
