/* ==========================================================================
   像素绘制辅助
   以整数矩形 / 像素阶梯方式绘制 16-bit 风格图形，供各场景与 UI 组件复用
   ========================================================================== */

(function () {
  const C = PTS.COLORS;

  /* 像素切角矩形：用阶梯角模拟 8-bit 圆角 */
  function pixelRect(g, x, y, w, h, color, alpha, cut) {
    const a = alpha === undefined ? 1 : alpha;
    const c = cut === undefined ? 4 : cut;
    g.fillStyle(color, a);
    g.fillRect(x + c, y, w - c * 2, h);
    g.fillRect(x, y + c, w, h - c * 2);
    if (c >= 4) {
      /* 内侧再补一层，形成 2px 阶梯切角 */
      g.fillRect(x + 2, y + 2, w - 4, h - 4);
    }
  }

  /* 像素圆形：按行高 step 逐条矩形填充 */
  function pixelCircle(g, cx, cy, radius, step, color, alpha) {
    const s = step || 4;
    g.fillStyle(color, alpha === undefined ? 1 : alpha);
    for (let dy = -radius; dy < radius; dy += s) {
      const mid = dy + s / 2;
      const half = Math.sqrt(Math.max(0, radius * radius - mid * mid));
      const x = Math.round((cx - half) / s) * s;
      const w = Math.round((half * 2) / s) * s;
      if (w > 0) g.fillRect(x, Math.round(cy + dy), w, s);
    }
  }

  /* 山丘轮廓高度（返回量化到 4px 的顶部 y 坐标） */
  function hillCrest(baseY, amplitude, freq, phase, x) {
    const t = x * freq + phase;
    const lift = amplitude * (0.55 + 0.3 * Math.sin(t) + 0.15 * Math.sin(t * 2.1 + 1.3));
    return Math.round((baseY - lift) / 4) * 4;
  }

  /* 绘制一条从山脊延伸到画布底部的远山色带 */
  function hillBand(g, width, baseY, bottomY, amplitude, freq, phase, color, step) {
    const s = step || 8;
    g.fillStyle(color, 1);
    for (let x = 0; x < width; x += s) {
      const y = hillCrest(baseY, amplitude, freq, phase, x + s / 2);
      g.fillRect(x, y, s, bottomY - y);
    }
  }

  /* 像素树：树干 + 多层叶团（暗部 → 主体 → 亮部） */
  function drawTree(g, cx, groundY, trunkW, trunkH, radius, step) {
    const s = step || 4;
    const trunkTop = groundY - trunkH;
    const halfTrunk = Math.round(trunkW / 2);

    /* 树干 */
    g.fillStyle(C.woodDark, 1);
    g.fillRect(cx - halfTrunk, trunkTop, trunkW, trunkH);
    g.fillStyle(C.wood, 1);
    g.fillRect(cx - halfTrunk + 3, trunkTop, Math.max(2, trunkW - 8), trunkH);
    g.fillStyle(C.woodDeep, 1);
    g.fillRect(cx - halfTrunk - 2, groundY - 6, trunkW + 4, 6);

    /* 树冠 */
    const cy = trunkTop - radius * 0.55;

    /* 最底层暗色轮廓 */
    pixelCircle(g, cx - radius * 0.6, cy + radius * 0.34, radius * 0.6, s, C.grassDeep);
    pixelCircle(g, cx + radius * 0.6, cy + radius * 0.34, radius * 0.6, s, C.grassDeep);
    pixelCircle(g, cx, cy, radius * 0.86, s, C.grassDeep);

    /* 主体叶色 */
    pixelCircle(g, cx - radius * 0.56, cy + radius * 0.2, radius * 0.56, s, C.grassDark);
    pixelCircle(g, cx + radius * 0.56, cy + radius * 0.2, radius * 0.56, s, C.grassDark);
    pixelCircle(g, cx, cy - radius * 0.06, radius * 0.8, s, C.grassDark);

    /* 亮部 */
    pixelCircle(g, cx - radius * 0.16, cy - radius * 0.22, radius * 0.54, s, C.grass);
    pixelCircle(g, cx - radius * 0.3, cy - radius * 0.4, radius * 0.28, s, C.sprout);
  }

  /* 像素灌木 */
  function drawBush(g, cx, baseY, radius, step) {
    const s = step || 4;
    const cy = baseY - radius * 0.55;
    pixelCircle(g, cx, cy, radius, s, C.grassDeep);
    pixelCircle(g, cx - 2, cy - radius * 0.08, radius - 4, s, C.grassDark);
    pixelCircle(g, cx - radius * 0.3, cy - radius * 0.3, radius * 0.46, s, C.grass);
    pixelCircle(g, cx - radius * 0.38, cy - radius * 0.44, radius * 0.2, s, C.sprout);
  }

  /* 像素小花：茎 + 十字花瓣 + 花心 */
  function drawFlower(g, x, baseY, petalColor, centerColor) {
    /* 茎 */
    g.fillStyle(C.grassDeep, 1);
    g.fillRect(x + 3, baseY - 7, 2, 8);
    /* 叶 */
    g.fillStyle(C.grassDark, 1);
    g.fillRect(x + 5, baseY - 4, 3, 2);
    g.fillRect(x - 1, baseY - 3, 3, 2);
    /* 花瓣 */
    g.fillStyle(petalColor, 1);
    g.fillRect(x + 2, baseY - 13, 5, 4);
    g.fillRect(x, baseY - 10, 9, 3);
    /* 花心 */
    g.fillStyle(centerColor, 1);
    g.fillRect(x + 3, baseY - 11, 3, 2);
  }

  /* 确定性随机数（固定种子，保证每次进入场景布局一致） */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a += 0x6d2b79f5;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  PTS.PixelDrawing = {
    pixelRect: pixelRect,
    pixelCircle: pixelCircle,
    hillCrest: hillCrest,
    hillBand: hillBand,
    drawTree: drawTree,
    drawBush: drawBush,
    drawFlower: drawFlower,
    mulberry32: mulberry32
  };
})();
