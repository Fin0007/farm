/* ==========================================================================
   CropSystem.js —— 农作物种植系统（逻辑 + 逐块土地渲染 + 独立存档）
   负责：
   1. 管理可耕作土地（FarmPlot）集合，每块地独立保存作物与生长状态；
   2. 锄头开垦 / 选择背包种子播种 / 水壶浇水 / 睡觉推进一天 / 成熟收获；
   3. 读取 CropData.js 的独立作物数据推导生长阶段并绘制占位像素生长表现；
   4. 序列化到存档 save.farm.plots（键为 "col,row"），兼容旧存档。
   ========================================================================== */

(function () {
  const TILE = PTS.FarmMap.TILE;
  /* 允许开垦 / 种植的区域：农舍旁农田 + 中央草地（可扩展点） */
  const ARABLE_REGIONS = ['farmland', 'central-meadow'];

  class CropSystem {
    constructor(scene, map, save, inventory) {
      this.scene = scene;
      this.map = map;
      this.save = PTS.ensureSaveData(save);
      this.inventory = inventory || new PTS.InventorySystem(this.save);
      this.plots = new Map();
      this.hoverKey = null;
      this.graphics = scene.add.graphics().setDepth(2);
      this.loadPlots();
      this.render();
    }

    getRenderObjects() {
      return [this.graphics];
    }

    /* ---------------------------- 土地与区域工具 ---------------------------- */

    keyOf(col, row) {
      return col + ',' + row;
    }

    isInRegion(region, col, row) {
      return !!region && col >= region.col && col < region.col + region.cols &&
        row >= region.row && row < region.row + region.rows;
    }

    isArableTile(col, row) {
      if (!this.map.inBounds(col, row)) return false;
      if (this.map.isSolid(col, row)) return false;
      const terrain = this.map.getGround(col, row);
      if (terrain !== 'farm' && terrain !== 'grass') return false;
      for (let i = 0; i < ARABLE_REGIONS.length; i++) {
        if (this.isInRegion(this.map.getRegion(ARABLE_REGIONS[i]), col, row)) return true;
      }
      return false;
    }

    getPlot(col, row) {
      return this.plots.get(this.keyOf(col, row)) || null;
    }

    getPlots() {
      const list = [];
      this.plots.forEach(function (plot) { list.push(plot); });
      return list;
    }

    /* 读取存档恢复每块土地；地图自带农田格默认为已开垦地块 */
    loadPlots() {
      const self = this;
      ARABLE_REGIONS.forEach(function (regionName) {
        const region = self.map.getRegion(regionName);
        if (!region) return;
        for (let r = region.row; r < region.row + region.rows; r++) {
          for (let c = region.col; c < region.col + region.cols; c++) {
            if (self.map.getGround(c, r) === 'farm' && !self.map.isSolid(c, r)) {
              const plot = new PTS.FarmPlot(c, r);
              plot.till();
              self.plots.set(plot.key, plot);
            }
          }
        }
      });

      const savedPlots = this.save.farm.plots || {};
      Object.keys(savedPlots).forEach(function (key) {
        const parts = key.split(',');
        const col = parseInt(parts[0], 10);
        const row = parseInt(parts[1], 10);
        if (!self.isArableTile(col, row)) return;
        const plot = new PTS.FarmPlot(col, row);
        plot.hydrate(savedPlots[key]);
        if (plot.tilled || plot.cropId) self.plots.set(plot.key, plot);
      });
    }

    serialize() {
      const data = {};
      this.plots.forEach(function (plot) {
        data[plot.key] = plot.serialize();
      });
      return data;
    }

    syncSave() {
      this.save.farm.plots = this.serialize();
    }

    /* ---------------------------- 玩家操作接口 ---------------------------- */

    useHoe(col, row) {
      if (!this.isArableTile(col, row)) return { ok: false, message: '这里不能开垦' };
      const key = this.keyOf(col, row);
      if (this.plots.has(key)) return { ok: false, message: '这块地已经开垦过了' };
      const plot = new PTS.FarmPlot(col, row);
      plot.till();
      this.map.setGround(col, row, 'farm');
      this.plots.set(key, plot);
      this.render();
      this.syncSave();
      return { ok: true, message: '开垦了一块农地' };
    }

    useWater(col, row) {
      const plot = this.getPlot(col, row);
      if (!plot || !plot.tilled) return { ok: false, message: '先用锄头开垦土地吧' };
      if (plot.cropId && plot.isMature()) {
        return { ok: false, message: plot.getCrop().name + '已经成熟了，快收获吧' };
      }
      if (!plot.water()) return { ok: false, message: '这块地已经浇过水了' };
      this.render();
      this.syncSave();
      return {
        ok: true,
        message: plot.cropId ? '浇水成功，今晚' + plot.getCrop().name + '会生长 1 天' : '给农地浇了水'
      };
    }

    useSeed(col, row, cropId) {
      const crop = PTS.CROP_DATA[cropId];
      if (!crop) return { ok: false, message: '请先在背包中选择种子' };
      const plot = this.getPlot(col, row);
      if (!plot || !plot.tilled) return { ok: false, message: '需要先用锄头开垦土地' };
      if (plot.cropId) return { ok: false, message: '这块地已经种了' + plot.getCrop().name };
      /* 种子数量来自背包系统；数量为 0 时禁止使用 */
      const left = this.inventory.countOf(PTS.seedItemId(cropId));
      if (left <= 0) return { ok: false, message: '背包里的' + crop.seedName + '数量为0，无法使用' };
      if (!plot.plant(cropId, this.save.day || 1)) return { ok: false, message: '这里无法播种' };
      const used = this.inventory.useSeed(cropId);
      if (!used.ok) {
        plot.cropId = null;
        plot.growthDays = 0;
        plot.plantedDay = null;
        return { ok: false, message: used.message };
      }
      this.render();
      this.syncSave();
      return { ok: true, message: '种下了' + crop.name + '，浇水后 ' + crop.growDays + ' 天成熟' };
    }

    harvest(col, row) {
      const plot = this.getPlot(col, row);
      if (!plot || !plot.cropId) return { ok: false, message: '这里没有可收获的作物' };
      const crop = plot.getCrop();
      if (!plot.isMature()) {
        return {
          ok: false,
          message: crop.name + '还没成熟（' + plot.growthDays + '/' + crop.growDays + ' 天）'
        };
      }
      /* 收获物放入 20 格背包系统（先校验背包是否有空间） */
      if (!this.inventory.canAdd(plot.cropId, 1)) {
        return { ok: false, message: '背包已满（' + this.inventory.capacity + ' 格），无法放入收获物' };
      }
      const harvested = plot.harvest();
      this.inventory.addItem(harvested, 1);
      this.render();
      this.syncSave();
      return { ok: true, cropId: harvested, message: '收获' + crop.name + ' ×1，已放入背包' };
    }

    /* 点击土地的统一入口：成熟作物优先收获，否则按当前工具执行 */
    handleTileClick(tool, seedId, col, row) {
      if (!this.map.inBounds(col, row)) return { ok: false, message: '' };
      const plot = this.getPlot(col, row);
      if (plot && plot.cropId && plot.isMature()) return this.harvest(col, row);
      if (tool === 'hoe') return this.useHoe(col, row);
      if (tool === 'water') return this.useWater(col, row);
      if (tool === 'seed') return this.useSeed(col, row, seedId);
      return { ok: false, message: '' };
    }

    /*
     * 睡觉：推进所有地块的作物生长并重置浇水状态。
     * 日期 / 季节 / 星期 / 天气的推进统一由 TimeSystem.advanceDay() 负责，
     * FarmScene 在调用本方法前先推进日期，再调用本方法。
     */
    sleep() {
      let grew = 0;
      let matured = 0;
      this.plots.forEach(function (plot) {
        const result = plot.advanceDay();
        if (result.grew) grew++;
        if (result.matured) matured++;
      });
      this.render();
      this.syncSave();
      return { ok: true, day: this.save.day, grew: grew, matured: matured };
    }

    /* ---------------------------- 悬停与状态描述 ---------------------------- */

    setHover(col, row) {
      const key = col === null || row === null ? null : this.keyOf(col, row);
      if (key === this.hoverKey) return;
      this.hoverKey = key;
      this.render();
    }

    describeTile(col, row) {
      if (!this.isArableTile(col, row)) {
        return col === null ? '' : '这里不是可耕种的土地';
      }
      const plot = this.getPlot(col, row);
      if (!plot) return '草地：用锄头开垦后可种植';
      if (!plot.cropId) return '农地：' + (plot.watered ? '已浇水 · ' : '') + '选择背包种子点击播种';
      const crop = plot.getCrop();
      const stageName = plot.getStageName();
      let text = crop.name + ' · ' + stageName + '（' + plot.growthDays + '/' + crop.growDays + ' 天）';
      if (plot.isMature()) text += ' · 已成熟，点击收获';
      else text += plot.watered ? ' · 已浇水' : ' · 未浇水';
      return text;
    }

    /* ---------------------------- 渲染 ---------------------------- */

    render() {
      const g = this.graphics;
      g.clear();
      const self = this;
      this.plots.forEach(function (plot) { self.drawPlot(g, plot); });
      if (this.hoverKey) {
        const parts = this.hoverKey.split(',');
        const col = parseInt(parts[0], 10);
        const row = parseInt(parts[1], 10);
        if (this.isArableTile(col, row)) this.drawHover(g, col * TILE, row * TILE);
      }
    }

    hex(color) {
      return parseInt(String(color).replace('#', ''), 16);
    }

    drawPlot(g, plot) {
      if (plot.tilled) this.drawSoil(g, plot);
      if (plot.cropId) {
        this.drawCrop(g, plot);
        if (plot.isMature()) this.drawMatureMarker(g, plot);
      }
    }

    /* 农地土壤：整格铺满的田土 + 贯通土垄；已浇水的深色湿土 + 水光点
       相邻田块之间不画边框，与地图默认农田无缝衔接 */
    drawSoil(g, plot) {
      const x = plot.x;
      const y = plot.y;
      const wet = plot.watered;
      const base = wet ? 0x6B4E3A : 0x8F6440;
      const light = wet ? 0x77573F : 0x9C7049;
      const dark = wet ? 0x5A4132 : 0x7A5236;
      const furrow = wet ? 0x4E3626 : 0x6E4A32;
      const ridge = wet ? 0x8A6850 : 0xA87A52;

      g.fillStyle(base, 1);
      g.fillRect(x, y, 32, 32);

      /* 与 FarmMap.drawFarmTile 相同的土块颗粒规律，跨格不重样、连片不突兀 */
      const seed = ((plot.col * 73856093) ^ (plot.row * 19349663)) >>> 0;
      const h1 = (seed % 97) / 97;
      const h2 = ((seed >> 3) % 89) / 89;
      const h3 = ((seed >> 7) % 83) / 83;
      g.fillStyle(light, 0.55);
      g.fillRect(x + 3 + Math.floor(h1 * 7), y + 3 + Math.floor(h2 * 4), 7, 4);
      g.fillRect(x + 17 + Math.floor(h2 * 6), y + 12 + Math.floor(h1 * 5), 6, 3);
      g.fillStyle(dark, 0.38);
      g.fillRect(x + 12 + Math.floor(h3 * 8), y + 19, 8, 4);
      g.fillRect(x + 4, y + 26 + Math.floor(h1 * 4), 6, 3);

      /* 三条断续短垄：与地图农田一致，短划 + 空隙，避免木板横纹 */
      for (let i = 0; i < 3; i++) {
        const ly = y + 7 + i * 7;
        for (let sx = 0; sx < 32; sx += 11) {
          const off = Math.floor((((seed >> (i + 1)) + sx * 37) % 3));
          const dashes = 5 + Math.floor((((seed >> (i + 3)) + sx * 17) % 3));
          g.fillStyle(furrow, 0.32);
          g.fillRect(x + sx + off, ly + 2, dashes, 2);
          g.fillStyle(ridge, 0.4);
          g.fillRect(x + sx + off, ly + 1, Math.max(3, dashes - 2), 1);
        }
      }

      /* 零星小石粒与土屑 */
      g.fillStyle(wet ? 0x8F7460 : 0xB08860, 0.55);
      g.fillRect(x + 6 + Math.floor(h2 * 9), y + 16, 1, 1);
      g.fillRect(x + 22 + Math.floor(h1 * 6), y + 25, 1, 1);
      g.fillStyle(furrow, 0.3);
      g.fillRect(x + 14 + Math.floor(h3 * 10), y + 10, 2, 1);

      /* 仅在整片田地的外缘做 1px 柔和压暗 */
      const self = this;
      const tilled = function (c, r) {
        const p = self.getPlot(c, r);
        return !!(p && p.tilled);
      };
      g.fillStyle(furrow, 0.4);
      if (!tilled(plot.col, plot.row - 1)) g.fillRect(x, y, 32, 1);
      if (!tilled(plot.col, plot.row + 1)) g.fillRect(x, y + 31, 32, 1);
      if (!tilled(plot.col - 1, plot.row)) g.fillRect(x, y, 1, 32);
      if (!tilled(plot.col + 1, plot.row)) g.fillRect(x + 31, y, 1, 32);

      /* 湿润土壤的蓝调水光点，与池塘/水壶的蓝色呼应 */
      if (wet) {
        g.fillStyle(0x83B9D2, 0.6);
        [[x + 5, y + 5], [x + 25, y + 11], [x + 7, y + 17], [x + 23, y + 23], [x + 14, y + 26]].forEach(function (p) {
          g.fillRect(p[0], p[1], 2, 1);
        });
        g.fillStyle(0xA8D1E0, 0.5);
        g.fillRect(x + 12, y + 10, 3, 1);
        g.fillRect(x + 18, y + 18, 2, 1);
      }
    }

    /* 作物绘制：阶段完全由 plot.getStage()（growthDays / growDays 数据）决定 */
    drawCrop(g, plot) {
      const crop = plot.getCrop();
      if (!crop) return;
      const stage = plot.getStage();
      const cx = plot.x + 16;
      const baseY = plot.y + 25;
      const c = {
        leaf: this.hex(crop.colors.leaf),
        leafDark: this.hex(crop.colors.leafDark),
        produce: this.hex(crop.colors.produce),
        accent: this.hex(crop.colors.accent)
      };
      if (stage === 0) this.drawStage0(g, cx, baseY, c);
      else if (stage === 1) this.drawStage1(g, cx, baseY, crop, c);
      else if (stage === 2) this.drawStage2(g, cx, baseY, crop, c);
      else if (stage === 3) {
        if (crop.id === 'radish') this.drawMatureRadish(g, cx, baseY, c);
        else if (crop.id === 'strawberry') this.drawMatureStrawberry(g, cx, baseY, c);
        else if (crop.id === 'corn') this.drawMatureCorn(g, cx, baseY, c);
        else this.drawMatureFlower(g, cx, baseY, c);
      }
    }

    /* 阶段 0：播种（小土堆 + 种子） */
    drawStage0(g, cx, baseY, c) {
      g.fillStyle(0x6E4A32, 1);
      g.fillRect(cx - 5, baseY - 1, 10, 2);
      g.fillStyle(c.accent, 1);
      g.fillRect(cx - 4, baseY - 3, 2, 2);
      g.fillRect(cx + 2, baseY - 2, 2, 2);
      g.fillStyle(c.leaf, 1);
      g.fillRect(cx - 1, baseY - 4, 2, 2);
    }

    /* 阶段 1：幼苗（细茎 + 两片小叶） */
    drawStage1(g, cx, baseY, crop, c) {
      const h = crop.id === 'corn' ? 8 : 6;
      g.fillStyle(c.leafDark, 1);
      g.fillRect(cx - 1, baseY - h, 2, h);
      g.fillStyle(c.leaf, 1);
      g.fillRect(cx - 5, baseY - h + 1, 4, 3);
      g.fillRect(cx + 1, baseY - h + 1, 4, 3);
      g.fillStyle(c.leafDark, 1);
      g.fillRect(cx - 5, baseY - h + 3, 4, 1);
      g.fillRect(cx + 1, baseY - h + 3, 4, 1);
      g.fillStyle(c.leaf, 1);
      g.fillRect(cx - 1, baseY - h - 2, 2, 2);
    }

    /* 阶段 2：成长（高茎 + 四片叶 + 花蕾 / 幼果） */
    drawStage2(g, cx, baseY, crop, c) {
      const h = crop.id === 'corn' ? 15 : (crop.id === 'flower' ? 10 : 9);
      g.fillStyle(c.leafDark, 1);
      g.fillRect(cx - 1, baseY - h, 2, h);
      g.fillStyle(c.leaf, 1);
      g.fillRect(cx - 7, baseY - h + 2, 5, 3);
      g.fillRect(cx + 2, baseY - h + 2, 5, 3);
      g.fillRect(cx - 6, baseY - 5, 5, 3);
      g.fillRect(cx + 1, baseY - 5, 5, 3);
      g.fillStyle(c.leafDark, 1);
      g.fillRect(cx - 7, baseY - h + 4, 5, 1);
      g.fillRect(cx + 2, baseY - h + 4, 5, 1);
      if (crop.id === 'flower') {
        g.fillStyle(c.accent, 1);
        g.fillRect(cx - 2, baseY - h - 2, 4, 3);
        g.fillStyle(c.produce, 1);
        g.fillRect(cx - 1, baseY - h - 4, 2, 2);
      } else if (crop.id === 'strawberry') {
        g.fillStyle(c.produce, 1);
        g.fillRect(cx - 2, baseY - 7, 3, 3);
      } else if (crop.id === 'corn') {
        g.fillStyle(c.accent, 1);
        g.fillRect(cx + 1, baseY - h + 3, 2, 5);
      } else {
        g.fillStyle(c.accent, 1);
        g.fillRect(cx - 3, baseY - 2, 6, 2);
      }
    }

    /* 阶段 3 成熟：萝卜（白胖根 + 粉头 + 绿叶） */
    drawMatureRadish(g, cx, baseY, c) {
      g.fillStyle(c.leafDark, 1);
      g.fillRect(cx - 6, baseY - 15, 5, 7);
      g.fillRect(cx + 1, baseY - 15, 5, 7);
      g.fillRect(cx - 2, baseY - 19, 4, 9);
      g.fillStyle(c.leaf, 1);
      g.fillRect(cx - 5, baseY - 17, 4, 5);
      g.fillRect(cx + 1, baseY - 17, 4, 5);
      g.fillRect(cx - 2, baseY - 21, 4, 8);
      g.fillStyle(c.produce, 1);
      g.fillRect(cx - 5, baseY - 8, 10, 8);
      g.fillRect(cx - 4, baseY - 10, 8, 2);
      g.fillRect(cx - 3, baseY, 6, 2);
      g.fillStyle(c.accent, 1);
      g.fillRect(cx - 4, baseY - 10, 8, 2);
      g.fillRect(cx - 5, baseY - 8, 2, 2);
      g.fillRect(cx + 3, baseY - 8, 2, 2);
      g.fillStyle(0xD98E86, 1);
      g.fillRect(cx - 2, baseY - 4, 2, 2);
      g.fillRect(cx + 1, baseY - 6, 2, 2);
    }

    /* 阶段 3 成熟：草莓（叶丛 + 三颗红果） */
    drawMatureStrawberry(g, cx, baseY, c) {
      g.fillStyle(0x6FA35C, 1);
      g.fillRect(cx - 8, baseY - 12, 16, 10);
      g.fillRect(cx - 6, baseY - 14, 12, 14);
      g.fillRect(cx - 4, baseY - 10, 8, 10);
      g.fillStyle(c.leaf, 1);
      g.fillRect(cx - 7, baseY - 13, 6, 4);
      g.fillRect(cx + 1, baseY - 13, 6, 4);
      g.fillRect(cx - 4, baseY - 8, 8, 4);
      g.fillStyle(c.leafDark, 1);
      g.fillRect(cx - 2, baseY - 12, 2, 8);
      const berries = [[cx - 6, baseY - 4], [cx + 2, baseY - 5], [cx - 2, baseY - 1]];
      berries.forEach(function (b) {
        g.fillStyle(c.produce, 1);
        g.fillRect(b[0], b[1], 4, 4);
        g.fillStyle(c.accent, 1);
        g.fillRect(b[0], b[1], 1, 1);
        g.fillRect(b[0] + 3, b[1] + 2, 1, 1);
        g.fillStyle(0x5E8F52, 1);
        g.fillRect(b[0] + 1, b[1] - 1, 2, 1);
      });
    }

    /* 阶段 3 成熟：玉米（高秆 + 两根金黄玉米棒 + 顶穗） */
    drawMatureCorn(g, cx, baseY, c) {
      g.fillStyle(c.leafDark, 1);
      g.fillRect(cx - 1, baseY - 22, 3, 22);
      g.fillStyle(c.leaf, 1);
      g.fillRect(cx - 8, baseY - 16, 7, 3);
      g.fillRect(cx + 2, baseY - 13, 7, 3);
      g.fillRect(cx - 7, baseY - 7, 6, 3);
      g.fillRect(cx + 2, baseY - 3, 6, 3);
      g.fillStyle(c.leafDark, 1);
      g.fillRect(cx - 8, baseY - 14, 7, 1);
      g.fillRect(cx + 2, baseY - 11, 7, 1);
      g.fillStyle(c.produce, 1);
      g.fillRect(cx + 2, baseY - 18, 5, 9);
      g.fillRect(cx - 6, baseY - 11, 5, 8);
      g.fillStyle(c.accent, 1);
      g.fillRect(cx + 3, baseY - 17, 1, 2);
      g.fillRect(cx + 5, baseY - 15, 1, 2);
      g.fillRect(cx + 4, baseY - 12, 1, 2);
      g.fillRect(cx - 5, baseY - 10, 1, 2);
      g.fillRect(cx - 3, baseY - 8, 1, 2);
      g.fillRect(cx - 1, baseY - 25, 2, 3);
    }

    /* 阶段 3 成熟：鲜花（三朵花簇 + 茎叶） */
    drawMatureFlower(g, cx, baseY, c) {
      g.fillStyle(c.leafDark, 1);
      g.fillRect(cx - 1, baseY - 14, 2, 14);
      g.fillRect(cx - 6, baseY - 10, 2, 10);
      g.fillRect(cx + 4, baseY - 9, 2, 9);
      g.fillStyle(c.leaf, 1);
      g.fillRect(cx - 6, baseY - 6, 4, 2);
      g.fillRect(cx + 2, baseY - 4, 4, 2);
      g.fillRect(cx - 4, baseY - 2, 3, 2);
      g.fillRect(cx + 1, baseY - 11, 4, 2);
      const blossom = function (bx, by, petal, center) {
        g.fillStyle(petal, 1);
        g.fillRect(bx - 3, by - 1, 7, 3);
        g.fillRect(bx - 1, by - 3, 3, 7);
        g.fillStyle(center, 1);
        g.fillRect(bx - 1, by - 1, 3, 2);
      };
      blossom(cx, baseY - 17, c.produce, c.accent);
      blossom(cx - 7, baseY - 12, 0xF7CCC5, c.accent);
      blossom(cx + 6, baseY - 11, c.produce, c.accent);
    }

    /* 成熟提示：右上角奶油色「!」气泡 + 闪光像素 */
    drawMatureMarker(g, plot) {
      const mx = plot.x + 20;
      const my = plot.y + 2;
      g.fillStyle(0xF4E9CA, 1);
      g.fillRect(mx + 1, my, 8, 10);
      g.fillRect(mx, my + 1, 10, 8);
      g.fillStyle(0xB88962, 1);
      g.fillRect(mx + 2, my - 1, 6, 1);
      g.fillRect(mx + 2, my + 10, 6, 1);
      g.fillRect(mx - 1, my + 2, 1, 6);
      g.fillRect(mx + 10, my + 2, 1, 6);
      g.fillStyle(0xC97F3F, 1);
      g.fillRect(mx + 4, my + 2, 2, 4);
      g.fillRect(mx + 4, my + 7, 2, 2);
      g.fillStyle(0xFFF7E2, 0.95);
      g.fillRect(plot.x + 3, plot.y + 3, 2, 2);
      g.fillStyle(0xE9A9A1, 0.9);
      g.fillRect(plot.x + 2, plot.y + 10, 2, 2);
      g.fillRect(plot.x + 27, plot.y + 16, 2, 2);
    }

    /* 鼠标悬停的可耕种地块高亮 */
    drawHover(g, x, y) {
      g.fillStyle(0xF4E9CA, 0.22);
      g.fillRect(x + 1, y + 1, 30, 30);
      g.fillStyle(0xFFF7E2, 0.95);
      const corners = [[x, y], [x + 26, y], [x, y + 26], [x + 26, y + 26]];
      corners.forEach(function (p) {
        g.fillRect(p[0], p[1], 6, 3);
        g.fillRect(p[0], p[1], 3, 6);
      });
    }
  }

  CropSystem.ARABLE_REGIONS = ARABLE_REGIONS;
  CropSystem.TILE = TILE;
  PTS.CropSystem = CropSystem;
})();
