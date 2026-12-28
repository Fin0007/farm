/* ==========================================================================
   音频管理（Web Audio API 合成）
   目前没有正式音频素材，因此使用 Web Audio 实时合成轻量 8-bit 旋律与音效，
   保证「设置」中的背景音乐 / 音效音量滑块真实生效。
   后续接入正式音频素材时，只需替换内部实现，保持对外 API 不变。
   ========================================================================== */

(function () {
  const DEFAULTS = PTS.DEFAULT_SETTINGS;

  let ctx = null;
  let bgmGain = null;
  let sfxGain = null;

  let bgmVolume = DEFAULTS.bgmVolume;
  let sfxVolume = DEFAULTS.sfxVolume;

  let unlocked = false;
  let bgmScheduled = false;
  let bgmTimer = null;

  /* 八分音符步长（秒），约 94 BPM 的舒缓节奏 */
  const STEP_SECONDS = 0.32;

  /* 主旋律：C 大调五声音阶，32 步循环（'-' 表示延音/休止） */
  const BGM_MELODY = [
    'E5', '-', 'G5', '-', 'A5', '-', 'G5', '-',
    'E5', '-', 'D5', '-', 'C5', '-', '-', '-',
    'D5', '-', 'E5', '-', 'G5', '-', 'E5', '-',
    'D5', '-', 'C5', '-', 'A4', '-', '-', '-'
  ];

  /* 低音根音：C - A - G - F 走向，每个音持续 8 步 */
  const BGM_BASS = [
    'C3', '-', '-', '-', '-', '-', '-', '-',
    'A2', '-', '-', '-', '-', '-', '-', '-',
    'G2', '-', '-', '-', '-', '-', '-', '-',
    'F2', '-', '-', '-', '-', '-', '-', '-'
  ];

  const SEMITONES = {
    C: -9, 'C#': -8, D: -7, 'D#': -6, E: -5, F: -4,
    'F#': -3, G: -2, 'G#': -1, A: 0, 'A#': 1, B: 2
  };

  function noteToFreq(name) {
    const matched = /^([A-G]#?)(\d)$/.exec(name);
    if (!matched) return 0;
    const midi = (parseInt(matched[2], 10) + 1) * 12 + SEMITONES[matched[1]];
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function clampVolume(value) {
    const num = Number(value);
    if (!isFinite(num)) return 0;
    return Math.max(0, Math.min(1, num));
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      ctx = new AudioCtor();
      bgmGain = ctx.createGain();
      bgmGain.gain.value = bgmVolume;
      bgmGain.connect(ctx.destination);

      sfxGain = ctx.createGain();
      sfxGain.gain.value = sfxVolume;
      sfxGain.connect(ctx.destination);
    } catch (err) {
      console.warn('[AudioManager] Web Audio 初始化失败：', err);
      ctx = null;
      bgmGain = null;
      sfxGain = null;
    }
    return ctx;
  }

  /* 播放单个合成音符 */
  function playNote(destination, freq, startTime, duration, type, level) {
    if (!ctx || !destination || !freq) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startTime);

      const attack = Math.min(0.02, duration * 0.2);
      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(Math.max(level, 0.0002), startTime + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(gain);
      gain.connect(destination);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.03);
      osc.onended = function () {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch (err) {
          /* 忽略断开时的异常 */
        }
      };
    } catch (err) {
      console.warn('[AudioManager] 音符播放失败：', err);
    }
  }

  /* 循环调度背景音乐（每轮提前排好下一轮，避免定时器抖动） */
  function scheduleBgmLoop(startTime) {
    if (!ctx || !bgmScheduled) return;
    const loopLength = BGM_MELODY.length * STEP_SECONDS;

    for (let i = 0; i < BGM_MELODY.length; i++) {
      const melody = BGM_MELODY[i];
      if (melody !== '-') {
        playNote(bgmGain, noteToFreq(melody), startTime + i * STEP_SECONDS, STEP_SECONDS * 1.7, 'square', 0.085);
      }
      const bass = BGM_BASS[i];
      if (bass && bass !== '-') {
        playNote(bgmGain, noteToFreq(bass), startTime + i * STEP_SECONDS, STEP_SECONDS * 7.6, 'triangle', 0.16);
      }
    }

    bgmTimer = window.setTimeout(function () {
      if (ctx && bgmScheduled) scheduleBgmLoop(startTime + loopLength);
    }, Math.max(200, (loopLength - 0.25) * 1000));
  }

  function startBgm() {
    if (!ctx || bgmScheduled) return;
    bgmScheduled = true;
    scheduleBgmLoop(ctx.currentTime + 0.08);
  }

  /* 浏览器自动播放策略：首次用户手势后才能启动音频 */
  function unlock() {
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended') {
      c.resume().catch(function () {});
    }
    if (!unlocked) {
      unlocked = true;
      startBgm();
    }
  }

  /* 触发一个短音效 */
  function sfxTone(freq, offset, duration, type, level) {
    if (!ctx || !sfxGain) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    const start = ctx.currentTime + offset;
    playNote(sfxGain, freq, start, duration, type, level);
  }

  function playSfx(name) {
    const c = ensureContext();
    if (!c) return;
    switch (name) {
      case 'hover':
        sfxTone(880, 0, 0.045, 'triangle', 0.12);
        break;
      case 'click':
        sfxTone(660, 0, 0.06, 'square', 0.2);
        sfxTone(880, 0.065, 0.09, 'square', 0.18);
        break;
      case 'error':
        sfxTone(220, 0, 0.14, 'square', 0.16);
        sfxTone(174, 0.15, 0.2, 'square', 0.14);
        break;
      case 'till':
        sfxTone(196, 0, 0.08, 'triangle', 0.22);
        sfxTone(130.81, 0.05, 0.1, 'square', 0.14);
        break;
      case 'plant':
        sfxTone(440, 0, 0.06, 'triangle', 0.18);
        sfxTone(587.33, 0.06, 0.08, 'square', 0.14);
        break;
      case 'water':
        sfxTone(987.77, 0, 0.06, 'triangle', 0.14);
        sfxTone(1174.66, 0.06, 0.08, 'triangle', 0.12);
        sfxTone(1318.51, 0.13, 0.1, 'triangle', 0.1);
        break;
      case 'harvest':
        sfxTone(659.25, 0, 0.08, 'square', 0.16);
        sfxTone(783.99, 0.08, 0.1, 'square', 0.16);
        sfxTone(1046.5, 0.17, 0.16, 'triangle', 0.2);
        break;
      case 'sleep':
        sfxTone(392, 0, 0.18, 'triangle', 0.16);
        sfxTone(523.25, 0.16, 0.22, 'triangle', 0.16);
        break;
      case 'test':
        sfxTone(523.25, 0, 0.12, 'square', 0.16);
        sfxTone(659.25, 0.11, 0.12, 'square', 0.16);
        sfxTone(783.99, 0.22, 0.12, 'square', 0.16);
        sfxTone(1046.5, 0.33, 0.22, 'triangle', 0.22);
        break;
      default:
        break;
    }
  }

  PTS.AudioManager = {
    unlock: unlock,

    playSfx: playSfx,

    setBgmVolume: function (value) {
      bgmVolume = clampVolume(value);
      if (ctx && bgmGain) {
        bgmGain.gain.setTargetAtTime(bgmVolume, ctx.currentTime, 0.03);
      }
    },

    setSfxVolume: function (value) {
      sfxVolume = clampVolume(value);
      if (ctx && sfxGain) {
        sfxGain.gain.setTargetAtTime(sfxVolume, ctx.currentTime, 0.03);
      }
    },

    setVolumes: function (settings) {
      if (!settings) return;
      this.setBgmVolume(settings.bgmVolume);
      this.setSfxVolume(settings.sfxVolume);
    },

    getVolumes: function () {
      return { bgmVolume: bgmVolume, sfxVolume: sfxVolume };
    }
  };
})();
