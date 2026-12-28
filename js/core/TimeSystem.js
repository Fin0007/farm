/* ==========================================================================
   TimeSystem.js —— 日期、季节、星期与天气系统
   功能：
   - 初始日期：第 1 年 春季 第 1 天（周一 · 晴）
   - 每次睡觉推进 1 天；每 7 天为一个星期循环（周一 → 周日）
   - 第一版仅启用春季，夏季 / 秋季 / 冬季已在配置中预留（enabled: false）
   - 春季默认 28 天（4 周）；当后续季节启用时按季节顺序自动轮换
   - 天气按当前季节权重 + 日期确定性生成，并写入存档，读档后保持一致
   - 日期权威数据保存在 save.time，同时把绝对天数同步到 save.day（兼容旧模块）
   --------------------------------------------------------------------------
   存档结构：
   save.time = {
     season: 'spring',       // 季节 id（spring / summer / autumn / winter）
     year: 1,                // 第几年
     day: 1,                 // 当前季节内的第几天（1 ~ 季节天数）
     weekday: 0,             // 星期索引（0 = 周一 ... 6 = 周日）
     weather: 'sunny',       // 天气 id（sunny / cloudy / rain）
     totalDays: 0            // 从游戏开始累计经过的天数（初始为 0）
   }
   save.day = save.time.totalDays + 1  // 绝对天数（第 X 天），供作物播种日期等兼容使用
   ========================================================================== */

(function () {
  /* ------------------------------ 季节配置（预留扩展） ------------------------------ */
  const SEASONS = {
    spring: {
      id: 'spring',
      name: '春季',
      order: 1,
      enabled: true,
      days: 28,
      weatherWeights: { sunny: 58, cloudy: 27, rain: 15 },
      palette: { grass: 0x8fbf78, leaf: 0xc5dda0, accent: 0xe9a9a1 }
    },
    summer: {
      id: 'summer',
      name: '夏季',
      order: 2,
      enabled: false,
      days: 28,
      weatherWeights: { sunny: 66, cloudy: 20, rain: 14 },
      palette: { grass: 0x7cb069, leaf: 0x9ed184, accent: 0xf2c94c }
    },
    autumn: {
      id: 'autumn',
      name: '秋季',
      order: 3,
      enabled: false,
      days: 28,
      weatherWeights: { sunny: 54, cloudy: 31, rain: 15 },
      palette: { grass: 0xb8b56a, leaf: 0xd9a85a, accent: 0xc97f3f }
    },
    winter: {
      id: 'winter',
      name: '冬季',
      order: 4,
      enabled: false,
      days: 28,
      weatherWeights: { sunny: 46, cloudy: 38, rain: 16 },
      palette: { grass: 0xcfe0dd, leaf: 0xe8f1ee, accent: 0x83b9d2 }
    }
  };

  const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'];
  const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  const WEATHERS = {
    sunny: { id: 'sunny', name: '晴' },
    cloudy: { id: 'cloudy', name: '多云' },
    rain: { id: 'rain', name: '小雨' }
  };

  const WEATHER_ORDER = ['sunny', 'cloudy', 'rain'];

  function getEnabledSeasons() {
    const list = [];
    for (let i = 0; i < SEASON_ORDER.length; i++) {
      const def = SEASONS[SEASON_ORDER[i]];
      if (def && def.enabled) list.push(def);
    }
    if (!list.length) list.push(SEASONS.spring);
    return list;
  }

  function dateFromTotalDays(totalDays) {
    const enabled = getEnabledSeasons();
    let yearLen = 0;
    for (let i = 0; i < enabled.length; i++) yearLen += enabled[i].days;
    if (yearLen <= 0) yearLen = 28;

    const safeDays = Math.max(0, Math.floor(totalDays));
    const year = Math.floor(safeDays / yearLen) + 1;
    let remaining = safeDays % yearLen;
    let season = enabled[0];
    for (let i = 0; i < enabled.length; i++) {
      const def = enabled[i];
      if (remaining < def.days) {
        season = def;
        break;
      }
      remaining -= def.days;
    }
    return { season: season.id, year: year, day: remaining + 1 };
  }

  /* 确定性天气：同一季节 / 年份 / 日期始终得到同一天气，方便读档一致 */
  function pickWeather(seasonId, year, dayOfSeason) {
    if (seasonId === 'spring' && year === 1 && dayOfSeason === 1) return 'sunny';
    const def = SEASONS[seasonId] || SEASONS.spring;
    const weights = def.weatherWeights || { sunny: 60, cloudy: 25, rain: 15 };
    let h = (year * 374761393 + dayOfSeason * 668265263 + def.order * 2246822519) >>> 0;
    h = ((h ^ (h >>> 13)) * 1274126177) >>> 0;
    const r = ((h ^ (h >>> 16)) >>> 0) / 4294967296;

    let total = 0;
    for (let i = 0; i < WEATHER_ORDER.length; i++) {
      total += weights[WEATHER_ORDER[i]] || 0;
    }
    if (total <= 0) return 'sunny';

    let acc = 0;
    const roll = r * total;
    for (let i = 0; i < WEATHER_ORDER.length; i++) {
      const id = WEATHER_ORDER[i];
      acc += weights[id] || 0;
      if (roll < acc) return id;
    }
    return 'sunny';
  }

  class TimeSystem {
    constructor(save) {
      this.save = TimeSystem.ensureSave(save || PTS.createDefaultSave());
      this.time = this.save.time;
    }

    /* 初始时间：第 1 年 春季 第 1 天（周一 · 晴） */
    static createInitialTime() {
      return {
        season: 'spring',
        year: 1,
        day: 1,
        weekday: 0,
        weather: 'sunny',
        totalDays: 0
      };
    }

    /*
     * 补齐 / 迁移存档时间数据：
     * - 旧存档没有 save.time 时，从旧 save.day 推导季节、年份、年月日与星期
     * - 已有 save.time 时做合法性校验，并把日期与 save.day 同步
     * - 天气缺失或非法时按日期确定性补算
     */
    static ensureSave(save) {
      if (!save || typeof save !== 'object') return null;
      const raw = save.time;
      let totalDays;

      if (raw && typeof raw === 'object' && typeof raw.totalDays === 'number' && isFinite(raw.totalDays) && raw.totalDays >= 0) {
        totalDays = Math.floor(raw.totalDays);
      } else {
        const legacyDay = (typeof save.day === 'number' && isFinite(save.day) && save.day >= 1)
          ? Math.floor(save.day)
          : 1;
        totalDays = legacyDay - 1;
      }

      const date = dateFromTotalDays(totalDays);
      let weather = raw && typeof raw.weather === 'string' && WEATHERS[raw.weather]
        ? raw.weather
        : pickWeather(date.season, date.year, date.day);

      /* 新游戏第一天固定为晴天 */
      if (totalDays === 0 && date.season === 'spring') weather = 'sunny';

      save.time = {
        season: date.season,
        year: date.year,
        day: date.day,
        weekday: totalDays % 7,
        weather: weather,
        totalDays: totalDays
      };
      save.day = totalDays + 1;
      return save;
    }

    /* 当前日期信息（显示文本 / HUD / 菜单摘要统一读取） */
    getInfo() {
      if (!this.save.time) TimeSystem.ensureSave(this.save);
      this.time = this.save.time;
      const t = this.time;
      const seasonDef = SEASONS[t.season] || SEASONS.spring;
      const weatherDef = WEATHERS[t.weather] || WEATHERS.sunny;
      const weekdayName = WEEKDAYS[t.weekday] || WEEKDAYS[0];
      const shortDate = seasonDef.name + ' 第' + t.day + '天';
      const fullDate = '第' + t.year + '年 ' + shortDate;

      return {
        season: t.season,
        seasonName: seasonDef.name,
        seasonDays: seasonDef.days,
        year: t.year,
        day: t.day,
        weekdayIndex: t.weekday,
        weekdayName: weekdayName,
        weather: t.weather,
        weatherName: weatherDef.name,
        totalDay: this.save.day,
        totalDays: t.totalDays,
        shortDate: shortDate,
        dateLabel: fullDate,
        shortLabel: shortDate + ' · ' + weekdayName + ' · ' + weatherDef.name,
        fullLabel: fullDate + ' · ' + weekdayName + ' · ' + weatherDef.name
      };
    }

    /* 推进 1 天：更新季节 / 年份 / 星期 / 天气，并同步 save.day */
    advanceDay() {
      const previous = this.getInfo();
      const totalDays = this.time.totalDays + 1;
      const date = dateFromTotalDays(totalDays);
      const weather = pickWeather(date.season, date.year, date.day);

      this.save.time = {
        season: date.season,
        year: date.year,
        day: date.day,
        weekday: totalDays % 7,
        weather: weather,
        totalDays: totalDays
      };
      this.save.day = totalDays + 1;
      this.time = this.save.time;

      const current = this.getInfo();
      return {
        ok: true,
        previous: previous,
        current: current,
        weekdayChanged: previous.weekdayIndex !== current.weekdayIndex,
        weatherChanged: previous.weather !== current.weather,
        seasonChanged: previous.season !== current.season || previous.year !== current.year,
        day: current.totalDay
      };
    }

    /* 字段快捷读取 */
    getWeatherId() {
      return this.getInfo().weather;
    }

    getLabel() {
      return this.getInfo().shortLabel;
    }

    /* 像素天气图标（16×16 基准，cx/cy 为中心点），绘制在 HUD 图形层 */
    static drawWeatherIcon(g, weatherId, cx, cy) {
      if (!g) return;
      const id = WEATHERS[weatherId] ? weatherId : 'sunny';

      if (id === 'sunny') {
        const gold = 0xf2c94c;
        const light = 0xfff3c4;
        const edge = 0xe0a83c;
        /* 四向与斜向光芒 */
        g.fillStyle(gold, 1);
        g.fillRect(cx - 1, cy - 9, 2, 3);
        g.fillRect(cx - 1, cy + 6, 2, 3);
        g.fillRect(cx - 9, cy - 1, 3, 2);
        g.fillRect(cx + 6, cy - 1, 3, 2);
        g.fillRect(cx - 7, cy - 7, 2, 2);
        g.fillRect(cx + 5, cy - 7, 2, 2);
        g.fillRect(cx - 7, cy + 5, 2, 2);
        g.fillRect(cx + 5, cy + 5, 2, 2);
        /* 太阳本体 */
        g.fillStyle(edge, 1);
        g.fillRect(cx - 4, cy - 5, 8, 10);
        g.fillRect(cx - 5, cy - 4, 10, 8);
        g.fillStyle(gold, 1);
        g.fillRect(cx - 4, cy - 4, 8, 8);
        g.fillStyle(light, 1);
        g.fillRect(cx - 2, cy - 3, 3, 3);
        return;
      }

      /* 云朵（多云 / 小雨共用） */
      const cloud = 0xfff7e2;
      const cloudShade = 0xd6e5ea;
      const cloudLine = 0xb9d2dc;
      g.fillStyle(cloudLine, 1);
      g.fillRect(cx - 8, cy - 1, 16, 6);
      g.fillRect(cx - 6, cy - 4, 10, 4);
      g.fillRect(cx - 3, cy - 6, 7, 3);
      g.fillStyle(cloud, 1);
      g.fillRect(cx - 7, cy - 2, 14, 5);
      g.fillRect(cx - 5, cy - 4, 10, 3);
      g.fillRect(cx - 2, cy - 5, 6, 2);
      g.fillStyle(cloudShade, 1);
      g.fillRect(cx - 6, cy + 2, 12, 2);

      if (id === 'cloudy') {
        /* 云后露出一点太阳 */
        g.fillStyle(0xf2c94c, 1);
        g.fillRect(cx + 4, cy - 8, 3, 3);
        g.fillRect(cx + 6, cy - 6, 2, 2);
        return;
      }

      /* 小雨：三滴蓝色雨点 */
      g.fillStyle(0x83b9d2, 1);
      g.fillRect(cx - 5, cy + 5, 2, 3);
      g.fillRect(cx - 1, cy + 6, 2, 3);
      g.fillRect(cx + 3, cy + 5, 2, 3);
    }
  }

  TimeSystem.SEASONS = SEASONS;
  TimeSystem.SEASON_ORDER = SEASON_ORDER;
  TimeSystem.WEEKDAYS = WEEKDAYS;
  TimeSystem.WEATHERS = WEATHERS;

  PTS.TIME_CONFIG = {
    seasons: SEASONS,
    seasonOrder: SEASON_ORDER,
    weekdays: WEEKDAYS,
    weathers: WEATHERS,
    weatherOrder: WEATHER_ORDER
  };
  PTS.TimeSystem = TimeSystem;
})();
