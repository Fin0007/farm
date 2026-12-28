/* ==========================================================================
   FarmMap.js —— 原创日系乡村农场地图（网格系统）
   规格：20×16 格 × 32px = 逻辑尺寸 640×512；2D 正交俯视角
   --------------------------------------------------------------------------
   分层管理：
   - layers.ground    地形层（grass / path / water / farm / tree / house / fence）
   - layers.collision 碰撞层（0 可通行 / 1 阻挡：树木、房屋、池塘、栅栏）
   - regions          命名区域（农舍、农田、池塘、石板路、猫休憩区、中央草地…）
   - decor            装饰对象列表，可通过 addDecor 追加
   本类只负责地图数据与占位像素美术渲染，不含玩家逻辑；
   后续「农田 / 农场装饰 / 小镇扩展」可直接复用 setTerrainRect / addRegion / addDecor。
   ========================================================================== */

(function () {
  const TILE = 32;
  const COLS = 20;
  const ROWS = 16;
  const MAP_W = COLS * TILE;
  const MAP_H = ROWS * TILE;

  const C = PTS.COLORS;
  const PD = PTS.PixelDrawing;

  const TERRAIN = {
    GRASS: 'grass',
    PATH: 'path',
    WATER: 'water',
    FARM: 'farm',
    TREE: 'tree',
    HOUSE: 'house',
    FENCE: 'fence'
  };

  /* 可通行地形（写 collision 层时的语义辅助） */
  const SOLID_TERRAIN = {
    tree: true,
    house: true,
    fence: true,
    water: true
  };

  function makeGrid(rows, cols, value) {
    const grid = [];
    for (let r = 0; r < rows; r++) {
      const line = [];
      for (let c = 0; c < cols; c++) line.push(value);
      grid.push(line);
    }
    return grid;
  }

  /* 确定性哈希（0~1）：用于草丛 / 花朵 / 树木抖动，保证地图每次一致 */
  function hash2(c, r, salt) {
    let n = Math.imul(c + 11, 374761393) + Math.imul(r + 17, 668265263) + Math.imul(salt || 0, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  class FarmMap {
    constructor() {
      this.cols = COLS;
      this.rows = ROWS;
      this.tileSize = TILE;
      this.width = MAP_W;
      this.height = MAP_H;

      /* 地图两层独立管理：地形层 + 碰撞层 */
      this.layers = {
        ground: makeGrid(ROWS, COLS, TERRAIN.GRASS),
        collision: makeGrid(ROWS, COLS, 0)
      };

      this.regions = {};
      this.decor = [];
      this.renderObjects = [];

      this.buildDefaultLayout();
    }

    /* ------------------------------ 默认布局 ------------------------------ */
    buildDefaultLayout() {
      /* 1. 四周树木边界（外圈 1 格树墙，碰撞层为 1） */
      for (let c = 0; c < COLS; c++) {
        this.setTile(c, 0, TERRAIN.TREE, 1);
        this.setTile(c, ROWS - 1, TERRAIN.TREE, 1);
      }
      for (let r = 1; r < ROWS - 1; r++) {
        this.setTile(0, r, TERRAIN.TREE, 1);
        this.setTile(COLS - 1, r, TERRAIN.TREE, 1);
      }

      /* 2. 左上角木制农舍：cols 2..5, rows 1..3（128×96 px） */
      this.addRegion('farmhouse', 2, 1, 4, 3);
      this.setTerrainRect(2, 1, 4, 3, TERRAIN.HOUSE, 1);

      /* 3. 农舍旁农田：cols 7..9, rows 1..3（3×3 格，可通行，后续可种作物） */
      this.addRegion('farmland', 7, 1, 3, 3);
      this.setTerrainRect(7, 1, 3, 3, TERRAIN.FARM, 0);

      /* 4. 右侧池塘（圆角形状，碰撞层为 1） */
      const pondTiles = [
        [15, 4], [16, 4],
        [14, 5], [15, 5], [16, 5], [17, 5],
        [14, 6], [15, 6], [16, 6], [17, 6],
        [15, 7], [16, 7]
      ];
      for (let i = 0; i < pondTiles.length; i++) {
        this.setTile(pondTiles[i][0], pondTiles[i][1], TERRAIN.WATER, 1);
      }
      this.addRegion('pond', 14, 4, 4, 4);

      /* 5. 底部石板路：rows 13..14, cols 1..18（可通行） */
      this.addRegion('stone-road', 1, 13, 18, 2);
      this.setTerrainRect(1, 13, 18, 2, TERRAIN.PATH, 0);

      /* 6. 农舍门前小路：col 3, rows 4..12，连接农舍与底部石板路 */
      this.addRegion('front-path', 3, 4, 1, 9);
      this.setTerrainRect(3, 4, 1, 9, TERRAIN.PATH, 0);

      /* 7. 农田前的木栅栏：row 4, cols 7..9（碰撞层为 1） */
      this.addRegion('fence', 7, 4, 3, 1);
      this.setTerrainRect(7, 4, 3, 1, TERRAIN.FENCE, 1);

      /* 8. 猫咪休息区：cols 10..12, rows 10..11（可通行） */
      this.addRegion('cat-rest', 10, 10, 3, 2);

      /* 9. 中央草地（预留：后续农田 / 装饰 / 小镇场景扩展） */
      this.addRegion('central-meadow', 8, 6, 5, 4);

      /* 10. 场景内点缀树（有碰撞，丰富「四周树木」层次） */
      this.setTile(11, 4, TERRAIN.TREE, 1);
      this.setTile(17, 11, TERRAIN.TREE, 1);
      this.setTile(6, 11, TERRAIN.TREE, 1);

      /* 11. 装饰对象（草丛中的花与灌木为程序化渲染，这里登记可扩展装饰） */
      this.addDecor({ type: 'catmat', region: 'cat-rest' });
    }

    /* ------------------------------ 网格基础操作 ------------------------------ */
    inBounds(col, row) {
      return col >= 0 && col < COLS && row >= 0 && row < ROWS;
    }

    getGround(col, row) {
      if (!this.inBounds(col, row)) return null;
      return this.layers.ground[row][col];
    }

    setGround(col, row, type) {
      if (!this.inBounds(col, row)) return;
      this.layers.ground[row][col] = type;
    }

    getCollision(col, row) {
      if (!this.inBounds(col, row)) return 1;
      return this.layers.collision[row][col];
    }

    setCollision(col, row, solid) {
      if (!this.inBounds(col, row)) return;
      this.layers.collision[row][col] = solid ? 1 : 0;
    }

    /* 同时写入地形层与碰撞层 */
    setTile(col, row, type, solid) {
      this.setGround(col, row, type);
      this.setCollision(col, row, solid);
    }

    /* 矩形区域批量设置（后续扩展农田 / 装饰 / 小镇地块的核心 API） */
    setTerrainRect(col, row, cols, rows, type, solid) {
      for (let r = row; r < row + rows; r++) {
        for (let c = col; c < col + cols; c++) {
          this.setTile(c, r, type, solid);
        }
      }
    }

    isSolid(col, row) {
      if (!this.inBounds(col, row)) return true;
      return this.layers.collision[row][col] === 1;
    }

    /* 区域登记（像素矩形，便于其它模块按名称定位） */
    addRegion(name, col, row, cols, rows) {
      const region = {
        name: name,
        col: col,
        row: row,
        cols: cols,
        rows: rows,
        x: col * TILE,
        y: row * TILE,
        w: cols * TILE,
        h: rows * TILE,
        centerX: col * TILE + (cols * TILE) / 2,
        centerY: row * TILE + (rows * TILE) / 2
      };
      this.regions[name] = region;
      return region;
    }

    getRegion(name) {
      return this.regions[name] || null;
    }

    addDecor(item) {
      this.decor.push(item);
      return item;
    }

    /* 坐标换算 */
    tileToWorld(col, row) {
      return { x: col * TILE, y: row * TILE };
    }

    tileCenter(col, row) {
      return { x: col * TILE + TILE / 2, y: row * TILE + TILE / 2 };
    }

    worldToTile(x, y) {
      return { col: Math.floor(x / TILE), row: Math.floor(y / TILE) };
    }

    /* 把碰撞层按行合并为矩形列表，交给 Player 做分轴碰撞检测 */
    getSolidRects() {
      const rects = [];
      for (let r = 0; r < ROWS; r++) {
        let runStart = -1;
        for (let c = 0; c <= COLS; c++) {
          const solid = c < COLS && this.layers.collision[r][c] === 1;
          if (solid && runStart === -1) {
            runStart = c;
          } else if (!solid && runStart !== -1) {
            rects.push({
              x: runStart * TILE,
              y: r * TILE,
              w: (c - runStart) * TILE,
              h: TILE
            });
            runStart = -1;
          }
        }
      }
      return rects;
    }

    /* 玩家活动边界（避开外圈树墙） */
    getPlayBounds() {
      return {
        x: TILE,
        y: TILE,
        w: MAP_W - TILE * 2,
        h: MAP_H - TILE * 2
      };
    }

    getRenderObjects() {
      return this.renderObjects;
    }

    /* 查询某区域内的空格子（后续种植 / 摆放装饰用） */
    getEmptyTilesInRegion(regionName, allowedTerrain) {
      const region = this.getRegion(regionName);
      if (!region) return [];
      const allowed = allowedTerrain || [TERRAIN.GRASS, TERRAIN.FARM];
      const tiles = [];
      for (let r = region.row; r < region.row + region.rows; r++) {
        for (let c = region.col; c < region.col + region.cols; c++) {
          if (!this.isSolid(c, r) && allowed.indexOf(this.getGround(c, r)) !== -1) {
            tiles.push({ col: c, row: r });
          }
        }
      }
      return tiles;
    }

    /* ============================ 渲染部分 ============================ */

    render(scene) {
      const groundG = scene.add.graphics().setDepth(0);
      const decorG = scene.add.graphics().setDepth(1);
      this.renderObjects = [groundG, decorG];
      this.drawTerrain(groundG);
      this.drawDecor(decorG);
      return this.renderObjects;
    }

    /* 地形层：草地基础 + 石板路 / 池塘 / 农田 + 花草点缀 */
    drawTerrain(g) {
      g.fillStyle(C.grass, 1);
      g.fillRect(0, 0, MAP_W, MAP_H);

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const x = c * TILE;
          const y = r * TILE;
          const type = this.layers.ground[r][c];
          if (type === TERRAIN.PATH) this.drawPathTile(g, x, y);
          else if (type === TERRAIN.WATER) this.drawWaterTile(g, c, r, x, y);
          else if (type === TERRAIN.FARM) this.drawFarmTile(g, c, r, x, y);
          else this.drawGrassTile(g, c, r, x, y);
        }
      }
      this.drawTerrainEdges(g);
      this.drawFlowers(g);
    }

    drawGrassTile(g, c, r, x, y) {
      const h = hash2(c, r, 3);
      const h2 = hash2(c, r, 5);

      /* 极淡的色相变化：用阶梯小色块代替整块矩形，避免草地出现拼贴方格 */
      if (h > 0.68) {
        const px = x + 4 + Math.floor(h2 * 14);
        const py = y + 5 + Math.floor(hash2(c, r, 9) * 14);
        g.fillStyle(C.grassPale, 0.22);
        g.fillRect(px, py + 2, 8, 4);
        g.fillRect(px + 2, py, 6, 6);
      } else if (h < 0.3) {
        const px = x + 6 + Math.floor(h2 * 12);
        const py = y + 6 + Math.floor(hash2(c, r, 9) * 14);
        g.fillStyle(C.sprout, 0.16);
        g.fillRect(px, py + 2, 10, 4);
        g.fillRect(px + 2, py, 6, 8);
      }

      /* 主草簇（深色），底部加一小段压暗让草丛更贴地 */
      if (hash2(c, r, 7) > 0.34) {
        const tx = x + 5 + Math.floor(hash2(c, r, 11) * 18);
        const ty = y + 9 + Math.floor(hash2(c, r, 13) * 16);
        g.fillStyle(C.grassDark, 0.9);
        g.fillRect(tx, ty, 2, 5);
        g.fillRect(tx + 4, ty + 2, 2, 4);
        g.fillRect(tx - 3, ty + 3, 2, 3);
        g.fillStyle(C.grassDeep, 0.5);
        g.fillRect(tx - 2, ty + 6, 9, 1);
      }

      /* 亮色草尖 */
      if (hash2(c, r, 17) > 0.5) {
        const lx = x + 6 + Math.floor(hash2(c, r, 19) * 18);
        const ly = y + 10 + Math.floor(hash2(c, r, 23) * 14);
        g.fillStyle(C.sprout, 0.85);
        g.fillRect(lx, ly, 2, 4);
        g.fillRect(lx + 3, ly + 2, 2, 3);
      }

      /* 偶发小石子 / 三叶草，填补大片空草地的单调 */
      const d = hash2(c, r, 29);
      if (d > 0.86) {
        const sx = x + 8 + Math.floor(hash2(c, r, 31) * 14);
        const sy = y + 12 + Math.floor(hash2(c, r, 37) * 12);
        g.fillStyle(C.grassDeep, 0.4);
        g.fillRect(sx - 1, sy + 3, 7, 2);
        g.fillStyle(C.creamShade, 1);
        g.fillRect(sx + 1, sy + 1, 4, 2);
        g.fillStyle(C.creamLight, 1);
        g.fillRect(sx + 1, sy, 3, 1);
      } else if (d < 0.1) {
        const kx = x + 9 + Math.floor(hash2(c, r, 31) * 12);
        const ky = y + 12 + Math.floor(hash2(c, r, 37) * 12);
        g.fillStyle(C.grassDark, 0.9);
        g.fillRect(kx, ky, 2, 4);
        g.fillStyle(C.sprout, 0.95);
        g.fillRect(kx - 2, ky - 2, 3, 3);
        g.fillRect(kx + 2, ky - 2, 3, 3);
        g.fillRect(kx, ky - 3, 2, 3);
      }
    }

    /* 地形交界的草地毛边与阴影过渡，消除道路/农田/水岸的生硬直线 */
    drawTerrainEdges(g) {
      const rim = function (type) {
        return type === TERRAIN.PATH || type === TERRAIN.FARM || type === TERRAIN.WATER;
      };
      for (let r = 1; r < ROWS - 1; r++) {
        for (let c = 1; c < COLS - 1; c++) {
          const x = c * TILE;
          const y = r * TILE;
          const type = this.layers.ground[r][c];
          const up = this.layers.ground[r - 1][c];
          const down = this.layers.ground[r + 1][c];
          const left = this.layers.ground[r][c - 1];
          const right = this.layers.ground[r][c + 1];

          if (type === TERRAIN.GRASS) {
            if (rim(up)) {
              g.fillStyle(C.grassDark, 0.3);
              g.fillRect(x, y, TILE, 3);
              g.fillStyle(C.grassDeep, 0.34);
              g.fillRect(x + 4, y, 3, 4);
              g.fillRect(x + 18, y + 1, 2, 3);
            }
            if (rim(left)) {
              g.fillStyle(C.grassDark, 0.28);
              g.fillRect(x, y, 3, TILE);
              g.fillStyle(C.grassDeep, 0.3);
              g.fillRect(x, y + 6, 4, 3);
              g.fillRect(x + 1, y + 20, 3, 2);
            }
            if (down === TERRAIN.PATH) {
              g.fillStyle(C.grassDeep, 0.26);
              g.fillRect(x, y + TILE - 2, TILE, 2);
            }
            if (right === TERRAIN.PATH) {
              g.fillStyle(C.grassDeep, 0.24);
              g.fillRect(x + TILE - 2, y, 2, TILE);
            }
          } else if (type === TERRAIN.PATH) {
            if (up !== TERRAIN.PATH) {
              g.fillStyle(C.grassDeep, 0.5);
              g.fillRect(x, y, TILE, 2);
              if (hash2(c, r, 81) > 0.42) {
                g.fillStyle(C.grassDark, 1);
                g.fillRect(x + 3 + Math.floor(hash2(c, r, 83) * 20), y - 2, 2, 5);
                g.fillRect(x + 6 + Math.floor(hash2(c, r, 87) * 18), y - 1, 2, 3);
              }
            }
            if (down !== TERRAIN.PATH) {
              g.fillStyle(C.grassDeep, 0.42);
              g.fillRect(x, y + TILE - 2, TILE, 2);
              if (hash2(c, r, 89) > 0.54) {
                g.fillStyle(C.grassDark, 1);
                g.fillRect(x + 4 + Math.floor(hash2(c, r, 91) * 20), y + TILE - 3, 2, 5);
              }
            }
            if (left !== TERRAIN.PATH) {
              g.fillStyle(C.grassDeep, 0.46);
              g.fillRect(x, y, 2, TILE);
              if (hash2(c, r, 93) > 0.5) {
                g.fillStyle(C.grassDark, 1);
                g.fillRect(x - 1, y + 5 + Math.floor(hash2(c, r, 95) * 18), 4, 2);
              }
            }
            if (right !== TERRAIN.PATH) {
              g.fillStyle(C.grassDeep, 0.46);
              g.fillRect(x + TILE - 2, y, 2, TILE);
              if (hash2(c, r, 97) > 0.5) {
                g.fillStyle(C.grassDark, 1);
                g.fillRect(x + TILE - 3, y + 5 + Math.floor(hash2(c, r, 99) * 18), 4, 2);
              }
            }
          }
        }
      }
    }

    /* 石板路：每格 2×2 块错色石板 + 缝隙 */
    drawPathTile(g, x, y) {
      g.fillStyle(0xb9ad90, 1);
      g.fillRect(x, y, TILE, TILE);
      const baseC = Math.floor(x / TILE);
      const baseR = Math.floor(y / TILE);
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const h = hash2(baseC * 2 + sx, baseR * 2 + sy, 31);
          g.fillStyle(h > 0.5 ? 0xe0d5ba : 0xd4c8ab, 1);
          g.fillRect(x + sx * 16 + 1, y + sy * 16 + 1, 14, 14);
          g.fillStyle(0xf2ead4, 0.75);
          g.fillRect(x + sx * 16 + 2, y + sy * 16 + 2, 8, 2);
          g.fillStyle(0xb9ad90, 0.55);
          g.fillRect(x + sx * 16 + 2, y + sy * 16 + 13, 12, 1);
        }
      }
    }

    /* 水池地块：天空蓝水面 + 沙岸/浅水过渡 + 波纹，统一到六色系 */
    drawWaterTile(g, c, r, x, y) {
      const isWater = function (cc, rr) {
        if (cc < 0 || cc >= COLS || rr < 0 || rr >= ROWS) return false;
        return this.layers.ground[rr][cc] === TERRAIN.WATER;
      }.bind(this);

      g.fillStyle(C.sky, 1);
      g.fillRect(x, y, TILE, TILE);

      const up = isWater(c, r - 1);
      const down = isWater(c, r + 1);
      const left = isWater(c - 1, r);
      const right = isWater(c + 1, r);

      /* 深水区：居中的浅深色块，增加水面层次 */
      if (up && down && left && right) {
        g.fillStyle(C.skyDark, 0.32);
        g.fillRect(x + 8, y + 8, 16, 16);
        g.fillStyle(C.skyDark, 0.22);
        g.fillRect(x + 4, y + 12, 24, 8);
      }

      /* 沙岸：奶油色 + 浅水泡沫，取代原先生硬的亮色直边 */
      if (!up) {
        g.fillStyle(0xE6DCC0, 1);
        g.fillRect(x, y, TILE, 3);
        g.fillStyle(C.skyPale, 1);
        g.fillRect(x, y + 3, TILE, 2);
        g.fillStyle(C.creamLight, 0.9);
        g.fillRect(x + 3, y + 5, 8, 1);
        g.fillRect(x + 18, y + 5, 6, 1);
      }
      if (!down) {
        g.fillStyle(C.skyDark, 1);
        g.fillRect(x, y + TILE - 5, TILE, 3);
        g.fillStyle(0xE6DCC0, 1);
        g.fillRect(x, y + TILE - 2, TILE, 2);
        g.fillStyle(C.skyPale, 0.85);
        g.fillRect(x + 5, y + TILE - 6, 10, 1);
      }
      if (!left) {
        g.fillStyle(0xE6DCC0, 1);
        g.fillRect(x, y, 3, TILE);
        g.fillStyle(C.skyPale, 1);
        g.fillRect(x + 3, y, 2, TILE);
        g.fillStyle(C.creamLight, 0.85);
        g.fillRect(x + 5, y + 8, 1, 7);
      }
      if (!right) {
        g.fillStyle(0xE6DCC0, 1);
        g.fillRect(x + TILE - 3, y, 3, TILE);
        g.fillStyle(C.skyPale, 1);
        g.fillRect(x + TILE - 5, y, 2, TILE);
        g.fillStyle(C.creamLight, 0.85);
        g.fillRect(x + TILE - 6, y + 16, 1, 6);
      }

      /* 岸角小石头 */
      if (!up && !left) {
        g.fillStyle(C.grassDeep, 0.4);
        g.fillRect(x + 1, y + 4, 6, 2);
        g.fillStyle(0xD7CBB0, 1);
        g.fillRect(x + 1, y + 1, 5, 3);
        g.fillStyle(0xF0E8D4, 1);
        g.fillRect(x + 2, y + 1, 2, 1);
      }
      if (!down && !right) {
        g.fillStyle(C.grassDeep, 0.35);
        g.fillRect(x + TILE - 7, y + TILE - 4, 6, 2);
        g.fillStyle(0xCFC2A6, 1);
        g.fillRect(x + TILE - 6, y + TILE - 4, 4, 2);
      }

      /* 波纹：亮色短划 + 深色水波 */
      const oy = (c + r) % 2 === 0 ? 8 : 17;
      g.fillStyle(C.skyLight, 0.95);
      g.fillRect(x + 8, y + oy, 10, 2);
      g.fillStyle(C.creamLight, 0.75);
      g.fillRect(x + 9, y + oy, 4, 1);
      g.fillRect(x + 20, y + oy + 7, 6, 2);
      g.fillStyle(C.skyDark, 0.5);
      g.fillRect(x + 4, y + oy + 12, 9, 2);
    }

    /* 农田地块：整片连续田土 + 断续短垄 + 土块颗粒（避免木箱/木板拼接感） */
    drawFarmTile(g, c, r, x, y) {
      g.fillStyle(0x8F6440, 1);
      g.fillRect(x, y, TILE, TILE);

      /* 不规则土块：亮/暗小块交错，形成松软泥土的颗粒感 */
      const h1 = hash2(c, r, 43);
      const h2 = hash2(c, r, 45);
      const h3 = hash2(c, r, 47);
      g.fillStyle(0x9C7049, 0.55);
      g.fillRect(x + 3 + Math.floor(h1 * 7), y + 3 + Math.floor(h2 * 4), 7, 4);
      g.fillRect(x + 17 + Math.floor(h2 * 6), y + 12 + Math.floor(h1 * 5), 6, 3);
      g.fillStyle(0x7A5236, 0.4);
      g.fillRect(x + 12 + Math.floor(h3 * 8), y + 19, 8, 4);
      g.fillRect(x + 4, y + 26 + Math.floor(h1 * 4), 6, 3);

      /* 三条断续短垄：6px 短划 + 空隙，打散长直线 */
      for (let i = 0; i < 3; i++) {
        const ly = y + 7 + i * 7;
        for (let sx = 0; sx < TILE; sx += 11) {
          const off = Math.floor(hash2(c, r, 60 + i * 13 + sx) * 3);
          const dashW = 5 + Math.floor(hash2(c, r, 70 + i * 7 + sx) * 3);
          g.fillStyle(0x6E4A32, 0.32);
          g.fillRect(x + sx + off, ly + 2, dashW, 2);
          g.fillStyle(0xA87A52, 0.4);
          g.fillRect(x + sx + off, ly + 1, Math.max(3, dashW - 2), 1);
        }
      }

      /* 零星小石粒与土屑 */
      g.fillStyle(0xB08860, 0.55);
      g.fillRect(x + 6 + Math.floor(h2 * 9), y + 16, 1, 1);
      g.fillRect(x + 22 + Math.floor(h1 * 6), y + 25, 1, 1);
      g.fillStyle(0x6E4A32, 0.3);
      g.fillRect(x + 14 + Math.floor(h3 * 10), y + 10, 2, 1);

      /* 只在整片农田的外缘做 1px 柔和压暗，内部完全连续 */
      const up = this.getGround(c, r - 1) === TERRAIN.FARM;
      const down = this.getGround(c, r + 1) === TERRAIN.FARM;
      const left = this.getGround(c - 1, r) === TERRAIN.FARM;
      const right = this.getGround(c + 1, r) === TERRAIN.FARM;
      g.fillStyle(0x6E4A32, 0.4);
      if (!up) g.fillRect(x, y, TILE, 1);
      if (!down) g.fillRect(x, y + TILE - 1, TILE, 1);
      if (!left) g.fillRect(x, y, 1, TILE);
      if (!right) g.fillRect(x + TILE - 1, y, 1, TILE);

      /* 稀疏小绿芽，避免整片田土过于死板 */
      if (hash2(c, r, 41) > 0.7) {
        const sx = x + 11 + Math.floor(hash2(c, r, 49) * 10);
        const sy = y + 9 + Math.floor(hash2(c, r, 51) * 13);
        g.fillStyle(C.grassDeep, 1);
        g.fillRect(sx + 2, sy + 3, 2, 4);
        g.fillStyle(C.grass, 1);
        g.fillRect(sx, sy + 1, 3, 3);
        g.fillRect(sx + 3, sy, 3, 3);
      }
    }

    /* 草地上的小花（仅草丛地形）：少量成簇野花 + 草叶，避免空旷也避免杂乱 */
    drawFlowers(g) {
      const petals = [C.sakura, C.cream, C.sky];
      for (let r = 1; r < ROWS - 1; r++) {
        for (let c = 1; c < COLS - 1; c++) {
          if (this.layers.ground[r][c] !== TERRAIN.GRASS) continue;
          if (this.layers.collision[r][c] === 1) continue;
          const h = hash2(c, r, 53);
          if (h < 0.74) continue;
          const fx = c * TILE + 5 + Math.floor(hash2(c, r, 59) * 18);
          const fy = r * TILE + 17 + Math.floor(hash2(c, r, 61) * 10);
          const petal = petals[Math.floor(hash2(c, r, 67) * petals.length) % petals.length];
          const center = petal === C.cream ? C.wood : C.creamLight;

          /* 花下草叶托底 */
          g.fillStyle(C.grassDark, 0.9);
          g.fillRect(fx - 3, fy - 1, 2, 4);
          g.fillRect(fx + 7, fy, 2, 3);
          g.fillStyle(C.sprout, 0.9);
          g.fillRect(fx + 5, fy + 2, 2, 2);
          PD.drawFlower(g, fx, fy, petal, center);

          /* 部分花簇带一朵小花苞，形成自然的三两成组 */
          if (hash2(c, r, 71) > 0.58) {
            const bx = fx + 9;
            const by = fy - 5;
            g.fillStyle(C.grassDark, 1);
            g.fillRect(bx + 2, by - 3, 1, 5);
            g.fillStyle(petal, 1);
            g.fillRect(bx, by - 5, 5, 3);
            g.fillRect(bx + 1, by - 6, 3, 1);
            g.fillStyle(center, 1);
            g.fillRect(bx + 2, by - 4, 1, 1);
          }
        }
      }
    }

    /* 装饰层：栅栏 → 树木 → 农舍 → 池塘点缀 → 猫咪休息区 */
    drawDecor(g) {
      this.drawFences(g);
      this.drawTrees(g);
      this.drawHouse(g);
      this.drawPondDecor(g);
      this.drawCatRest(g);
    }

    drawFences(g) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (this.layers.ground[r][c] !== TERRAIN.FENCE) continue;
          const x = c * TILE;
          const y = r * TILE;
          /* 栅栏底部草地阴影，让木栏稳稳落在地面上 */
          g.fillStyle(C.grassDeep, 0.28);
          g.fillRect(x + 1, y + 28, TILE - 2, 4);
          g.fillStyle(C.grassDeep, 0.16);
          g.fillRect(x + 4, y + 32, TILE - 8, 2);
          /* 两道横栏 */
          g.fillStyle(C.wood, 1);
          g.fillRect(x, y + 10, TILE, 6);
          g.fillRect(x, y + 21, TILE, 6);
          g.fillStyle(C.woodLight, 1);
          g.fillRect(x, y + 10, TILE, 2);
          g.fillRect(x, y + 21, TILE, 2);
          g.fillStyle(C.woodDark, 1);
          g.fillRect(x, y + 15, TILE, 2);
          g.fillRect(x, y + 26, TILE, 2);
          /* 立柱 */
          g.fillStyle(C.woodDark, 1);
          g.fillRect(x + 2, y + 2, 10, 30);
          g.fillStyle(C.wood, 1);
          g.fillRect(x + 4, y + 4, 6, 26);
          g.fillStyle(C.woodLight, 1);
          g.fillRect(x + 4, y + 4, 2, 24);
          g.fillStyle(C.woodDeep, 1);
          g.fillRect(x + 2, y + 2, 10, 3);
        }
      }
    }

    drawTrees(g) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (this.layers.ground[r][c] !== TERRAIN.TREE) continue;
          const x = c * TILE;
          const y = r * TILE;
          const jx = Math.round((hash2(c, r, 71) - 0.5) * 8);
          const jy = Math.round((hash2(c, r, 73) - 0.5) * 4);
          const cx = x + 16 + jx;
          const groundY = y + 30 + jy;
          const isBorder = c === 0 || c === COLS - 1 || r === 0 || r === ROWS - 1;

          /* 树根处柔和椭圆阴影（替代整块矩形色块） */
          g.fillStyle(C.grassDeep, 0.3);
          g.fillRect(x + 7, y + 26, 18, 4);
          g.fillRect(x + 4, y + 28, 24, 3);
          g.fillRect(x + 9, y + 31, 14, 2);
          g.fillStyle(C.grassDark, 0.5);
          g.fillRect(x + 2, y + 22, 4, 3);
          g.fillRect(x + 26, y + 24, 3, 3);

          /* 边界树略大形成树墙，内部点缀树稍小 */
          if (isBorder) {
            PD.drawTree(g, cx, groundY, 12, 24, 26, 4);
          } else {
            PD.drawTree(g, cx, groundY, 12, 22, 22, 4);
          }
        }
      }
    }

    /* 木制农舍（cols 2..5, rows 1..3 → 64,32 ~ 192,128） */
    drawHouse(g) {
      const cx = 128;

      /* 农舍在草地上的投影与地基草边，统一建筑的接地比例与光影 */
      g.fillStyle(C.grassDeep, 0.26);
      g.fillRect(62, 129, 132, 5);
      g.fillStyle(C.grassDeep, 0.18);
      g.fillRect(70, 134, 116, 4);
      g.fillRect(58, 132, 8, 4);
      g.fillRect(190, 132, 8, 3);
      g.fillStyle(C.grassDark, 0.55);
      g.fillRect(66, 137, 5, 3);
      g.fillRect(186, 136, 4, 3);
      g.fillRect(90, 137, 4, 2);

      /* 烟囱 */
      g.fillStyle(C.creamShade, 1);
      g.fillRect(150, 32, 14, 34);
      g.fillStyle(C.wood, 1);
      g.fillRect(150, 32, 14, 4);
      g.fillRect(150, 46, 14, 3);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(149, 32, 2, 34);
      g.fillRect(163, 32, 2, 34);
      g.fillStyle(C.woodDeep, 1);
      g.fillRect(147, 29, 20, 7);

      /* 屋顶（阶梯三角） */
      for (let y = 38; y < 88; y += 5) {
        const t = Math.min(1, (y - 38) / 50);
        const half = Math.round((6 + 60 * t) / 2) * 2;
        const x = cx - half;
        const w = half * 2;
        g.fillStyle(((y - 38) / 5) % 2 === 0 ? 0x8a5f42 : 0x946a4b, 1);
        g.fillRect(x, y, w, 5);
        g.fillStyle(0xa87b57, 1);
        const offset = ((y - 38) / 5) % 2 === 0 ? 6 : 16;
        for (let sx = x + offset; sx < x + w - 8; sx += 22) {
          g.fillRect(sx, y + 1, 8, 2);
        }
      }

      /* 屋脊与檐口 */
      g.fillStyle(C.woodDeep, 1);
      g.fillRect(cx - 8, 34, 16, 6);
      g.fillRect(58, 86, 140, 6);
      g.fillStyle(C.wood, 1);
      g.fillRect(cx - 5, 34, 10, 2);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(58, 91, 140, 2);

      /* 墙体（奶油白） */
      g.fillStyle(C.cream, 1);
      g.fillRect(68, 94, 120, 34);
      g.fillStyle(C.creamShade, 1);
      g.fillRect(68, 94, 120, 5);
      /* 立柱 */
      g.fillStyle(C.woodDark, 1);
      g.fillRect(68, 94, 8, 34);
      g.fillRect(180, 94, 8, 34);
      g.fillStyle(C.wood, 1);
      g.fillRect(70, 94, 4, 34);
      g.fillRect(182, 94, 4, 34);
      /* 底梁 */
      g.fillStyle(C.wood, 1);
      g.fillRect(68, 123, 120, 2);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(68, 125, 120, 3);

      /* 木门（对齐门前小路中心 x=112；门顶留出墙体，避免门与屋檐粘连） */
      g.fillStyle(C.woodDeep, 1);
      g.fillRect(96, 101, 32, 26);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(98, 103, 28, 24);
      g.fillStyle(C.wood, 1);
      g.fillRect(100, 105, 24, 22);
      g.fillStyle(C.woodLight, 1);
      g.fillRect(101, 105, 22, 2);
      g.fillStyle(0x9e704c, 1);
      g.fillRect(111, 105, 2, 22);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(100, 115, 24, 1);
      /* 门楣横木 */
      g.fillStyle(C.creamLight, 1);
      g.fillRect(106, 100, 12, 2);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(106, 100, 1, 2);
      g.fillRect(117, 100, 1, 2);
      /* 门把手 */
      g.fillStyle(C.cream, 1);
      g.fillRect(118, 114, 4, 4);
      g.fillStyle(C.woodDeep, 1);
      g.fillRect(119, 115, 2, 2);
      /* 门前石阶 */
      g.fillStyle(0xdccba4, 1);
      g.fillRect(92, 127, 40, 6);
      g.fillStyle(0xF0E4C8, 1);
      g.fillRect(94, 127, 36, 1);
      g.fillStyle(0xc7b48a, 1);
      g.fillRect(92, 132, 40, 2);

      /* 左右小窗 + 窗下花箱，与场景野花/花圃色彩呼应 */
      this.drawSmallWindow(g, 74, 100, 16, 16);
      this.drawSmallWindow(g, 162, 100, 16, 16);
      this.drawFlowerBox(g, 74, 117, 16);
      this.drawFlowerBox(g, 162, 117, 16);
    }

    /* 窗台小花箱：木色箱体 + 嫩芽绿叶片 + 三色小花 */
    drawFlowerBox(g, x, y, w) {
      g.fillStyle(C.woodDark, 1);
      g.fillRect(x - 2, y, w + 4, 6);
      g.fillStyle(C.wood, 1);
      g.fillRect(x - 1, y + 1, w + 2, 3);
      g.fillStyle(C.woodLight, 1);
      g.fillRect(x, y + 1, Math.floor(w / 2), 1);
      g.fillStyle(C.grassDeep, 1);
      g.fillRect(x + 1, y - 3, w - 2, 4);
      g.fillStyle(C.grass, 1);
      g.fillRect(x + 2, y - 4, w - 4, 2);
      const blooms = [C.sakura, C.creamLight, C.sakura];
      for (let i = 0; i < 3; i++) {
        const bx = x + 3 + i * 5;
        g.fillStyle(blooms[i], 1);
        g.fillRect(bx, y - 6, 2, 2);
        g.fillStyle(C.creamLight, 1);
        g.fillRect(bx + 1, y - 5, 1, 1);
      }
    }

    drawSmallWindow(g, x, y, w, h) {
      g.fillStyle(C.woodDark, 1);
      g.fillRect(x, y, w, h);
      g.fillStyle(C.sky, 1);
      g.fillRect(x + 3, y + 3, w - 6, h - 6);
      g.fillStyle(0xbfe0ec, 1);
      g.fillRect(x + 4, y + 4, 4, 2);
      g.fillStyle(C.cream, 1);
      g.fillRect(x + Math.floor(w / 2) - 1, y + 3, 2, h - 6);
      g.fillRect(x + 3, y + Math.floor(h / 2) - 1, w - 6, 2);
      g.fillStyle(C.wood, 1);
      g.fillRect(x - 2, y + h, w + 4, 3);
    }

    /* 池塘点缀：荷叶、荷花、水边芦苇 */
    drawPondDecor(g) {
      const pads = [
        { c: 15, r: 5, dx: -3, dy: 2, flower: true },
        { c: 16, r: 6, dx: 4, dy: -2, flower: false },
        { c: 14, r: 6, dx: 2, dy: 4, flower: false },
        { c: 15, r: 7, dx: 4, dy: 2, flower: true }
      ];
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        const cx = p.c * TILE + 16 + p.dx;
        const cy = p.r * TILE + 16 + p.dy;
        PD.pixelCircle(g, cx, cy, 6, 2, C.grassDeep, 0.9);
        PD.pixelCircle(g, cx - 1, cy - 1, 4, 2, C.grass, 1);
        g.fillStyle(C.sky, 1);
        g.fillRect(cx + 2, cy - 1, 4, 2);
        if (p.flower) {
          g.fillStyle(C.sakura, 1);
          g.fillRect(cx - 2, cy - 4, 4, 4);
          g.fillRect(cx - 4, cy - 2, 8, 3);
          g.fillStyle(C.creamLight, 1);
          g.fillRect(cx - 1, cy - 3, 2, 2);
        }
      }

      /* 岸边芦苇 */
      const reeds = [
        [446, 192], [452, 186], [458, 194], [500, 268], [506, 262]
      ];
      for (let i = 0; i < reeds.length; i++) {
        const rx = reeds[i][0];
        const ry = reeds[i][1];
        g.fillStyle(C.grassDeep, 1);
        g.fillRect(rx, ry - 14, 2, 14);
        g.fillRect(rx + 4, ry - 10, 2, 10);
        g.fillStyle(C.woodDark, 1);
        g.fillRect(rx - 1, ry - 18, 4, 6);
        g.fillStyle(C.sprout, 1);
        g.fillRect(rx + 3, ry - 13, 4, 3);
      }
    }

    /* 猫咪休息区（猫窝草垫 + 小毯子 + 软垫 + 食盆；橘猫实体由 Cat.js 渲染） */
    drawCatRest(g) {
      /* 草垫投影，避免垫子像贴片一样浮在草地上 */
      g.fillStyle(C.grassDeep, 0.26);
      g.fillRect(322, 371, 86, 7);
      g.fillRect(328, 378, 74, 4);

      /* 草垫 */
      PD.pixelRect(g, 326, 326, 84, 50, 0xc9a45e, 1, 8);
      PD.pixelRect(g, 329, 329, 78, 44, 0xe3ca8e, 1, 7);
      g.fillStyle(0xc9a45e, 0.55);
      for (let i = 0; i < 4; i++) g.fillRect(336, 337 + i * 9, 64, 1);

      /* 樱花粉小毯子 */
      PD.pixelRect(g, 334, 334, 40, 36, C.sakura, 1, 5);
      PD.pixelRect(g, 337, 337, 34, 30, C.sakuraLight, 1, 4);
      g.fillStyle(C.creamLight, 1);
      g.fillRect(340, 342, 28, 3);
      g.fillRect(340, 356, 28, 3);

      /* 嫩芽绿软垫 */
      PD.pixelRect(g, 384, 334, 22, 14, C.grassDeep, 1, 4);
      PD.pixelRect(g, 386, 336, 18, 10, C.sprout, 1, 3);

      /* 橘猫由独立实体 Cat.js 绘制（可跟随、可互动；睡觉时回到此处猫垫） */

      /* 食盆与水盆 */
      g.fillStyle(C.woodDark, 1);
      g.fillRect(334, 372, 14, 6);
      g.fillStyle(C.cream, 1);
      g.fillRect(336, 370, 10, 6);
      g.fillStyle(C.wood, 1);
      g.fillRect(337, 371, 2, 2);
      g.fillRect(341, 372, 2, 2);
      g.fillStyle(C.woodDark, 1);
      g.fillRect(352, 372, 14, 6);
      g.fillStyle(C.cream, 1);
      g.fillRect(354, 370, 10, 6);
      g.fillStyle(C.sky, 1);
      g.fillRect(356, 371, 6, 3);

      /* 边缘草叶探入垫角，让猫垫自然嵌入草地 */
      g.fillStyle(C.grassDark, 1);
      g.fillRect(323, 330, 3, 9);
      g.fillRect(322, 352, 4, 3);
      g.fillRect(408, 329, 4, 8);
      g.fillRect(406, 360, 4, 3);
      g.fillRect(344, 377, 3, 4);
      g.fillRect(390, 377, 4, 3);
      g.fillStyle(C.sprout, 1);
      g.fillRect(326, 326, 4, 2);
      g.fillRect(406, 372, 4, 2);
    }
  }

  FarmMap.TILE = TILE;
  FarmMap.COLS = COLS;
  FarmMap.ROWS = ROWS;
  FarmMap.MAP_W = MAP_W;
  FarmMap.MAP_H = MAP_H;
  FarmMap.TERRAIN = TERRAIN;
  FarmMap.SOLID_TERRAIN = SOLID_TERRAIN;

  PTS.FarmMap = FarmMap;
})();
