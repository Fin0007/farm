/* ==========================================================================
   FarmPlot.js —— 单块农地（每块土地独立保存：是否开垦 / 是否浇水 / 作物 / 生长天数）
   生长阶段由 growthDays 与 CropData.growDays 数据推导，不依赖图片切换。
   ========================================================================== */

(function () {
  const TILE = PTS.FarmMap ? PTS.FarmMap.TILE : 32;

  class FarmPlot {
    constructor(col, row) {
      this.col = col;
      this.row = row;
      this.tileSize = TILE;
      this.x = col * TILE;
      this.y = row * TILE;

      /* 地块状态（独立持久化） */
      this.tilled = false; /* 是否已用锄头开垦 */
      this.watered = false; /* 当天是否已浇水（睡觉后重置） */
      this.cropId = null; /* 当前作物 id */
      this.growthDays = 0; /* 已生长天数（0 ~ growDays） */
      this.plantedDay = null; /* 播种当天日期 */
    }

    get key() {
      return this.col + ',' + this.row;
    }

    getCrop() {
      return this.cropId ? PTS.CROP_DATA[this.cropId] || null : null;
    }

    /* 开垦 */
    till() {
      if (this.tilled) return false;
      this.tilled = true;
      return true;
    }

    /* 播种：必须已开垦且未种植 */
    plant(cropId, day) {
      const crop = PTS.CROP_DATA[cropId];
      if (!this.tilled || this.cropId || !crop) return false;
      this.cropId = cropId;
      this.growthDays = 0;
      this.plantedDay = day || 1;
      this.watered = false;
      return true;
    }

    /* 浇水：已成熟或当天已浇过返回 false */
    water() {
      if (!this.tilled) return false;
      if (this.cropId && this.isMature()) return false;
      if (this.watered) return false;
      this.watered = true;
      return true;
    }

    isMature() {
      const crop = this.getCrop();
      return !!crop && this.growthDays >= crop.growDays;
    }

    /* 生长阶段：0 播种 / 1 幼苗 / 2 成长 / 3 成熟（-1 表示无作物） */
    getStage() {
      const crop = this.getCrop();
      if (!crop) return -1;
      if (this.growthDays <= 0) return 0;
      if (this.growthDays >= crop.growDays) return 3;
      return this.growthDays / crop.growDays < 0.5 ? 1 : 2;
    }

    getStageName() {
      const stage = this.getStage();
      return stage < 0 ? '' : PTS.STAGE_NAMES[stage];
    }

    /*
     * 睡觉推进一天：
     * - 已浇水且未成熟的作物成长 1 天；
     * - 未浇水的作物当天不生长；
     * - 睡觉后重置浇水状态（第二天需要重新浇水）。
     * 返回 { grew, matured } 供 CropSystem 汇总提示
     */
    advanceDay() {
      let grew = false;
      let matured = false;
      const crop = this.getCrop();
      if (crop && !this.isMature()) {
        if (this.watered) {
          this.growthDays = Math.min(crop.growDays, this.growthDays + 1);
          grew = true;
          matured = this.growthDays >= crop.growDays;
        }
      }
      this.watered = false;
      return { grew: grew, matured: matured };
    }

    /* 收获：仅成熟时可收获；收获后保留开垦状态，可继续播种 */
    harvest() {
      if (!this.isMature()) return null;
      const cropId = this.cropId;
      this.cropId = null;
      this.growthDays = 0;
      this.plantedDay = null;
      this.watered = false;
      return cropId;
    }

    /* 单独导出本块土地的状态（用于 LocalStorage 存档） */
    serialize() {
      return {
        tilled: this.tilled,
        watered: this.watered,
        cropId: this.cropId,
        growthDays: this.growthDays,
        plantedDay: this.plantedDay
      };
    }

    /* 读档恢复本块土地状态（带数据校验） */
    hydrate(data) {
      if (!data || typeof data !== 'object') return this;
      this.tilled = !!data.tilled;
      this.watered = !!data.watered;

      const validCrop = data.cropId && PTS.CROP_DATA[data.cropId] ? PTS.CROP_DATA[data.cropId] : null;
      if (validCrop) {
        this.cropId = validCrop.id;
        this.tilled = true;
        const growDays = Math.max(0, Math.min(validCrop.growDays, parseInt(data.growthDays, 10) || 0));
        this.growthDays = growDays;
        this.plantedDay = typeof data.plantedDay === 'number' ? data.plantedDay : null;
      } else {
        this.cropId = null;
        this.growthDays = 0;
        this.plantedDay = null;
        if (!this.tilled) this.watered = false;
      }
      return this;
    }
  }

  PTS.FarmPlot = FarmPlot;
})();
