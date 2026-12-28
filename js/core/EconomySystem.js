/* ==========================================================================
   EconomySystem.js —— 金币与商店经济系统
   - 金币统一保存在 save.gold（初始 500G）
   - 种子价格：萝卜 10G / 草莓 20G / 玉米 15G / 鲜花 12G（来自 CropData.seedPrice）
   - 出售价格：萝卜 30G / 草莓 55G / 玉米 40G / 鲜花 25G（来自 CropData.sellPrice）
   - 金币不足禁止购买；数量为 0 禁止出售
   - 防止重复结算：重入锁 _inTx + requestId 幂等去重；失败不扣钱 / 不加物品
   ========================================================================== */

(function () {
  class EconomySystem {
    constructor(save, inventory) {
      this.save = save || PTS.createDefaultSave();
      this.inventory = inventory || new PTS.InventorySystem(this.save);
      if (typeof this.save.gold !== 'number' || isNaN(this.save.gold) || this.save.gold < 0) {
        this.save.gold = typeof PTS.STARTING_GOLD === 'number' ? PTS.STARTING_GOLD : 500;
      }
      this._inTx = false; /* 交易重入锁 */
      this._recentRequests = []; /* 已结算 requestId（幂等去重） */
      this._maxRecent = 64;
    }

    getGold() {
      return this.save.gold;
    }

    getSeedPrice(cropId) {
      const crop = PTS.CROP_DATA[cropId];
      return crop ? crop.seedPrice : 0;
    }

    getSellPrice(cropId) {
      const crop = PTS.CROP_DATA[cropId];
      return crop ? crop.sellPrice : 0;
    }

    canAfford(amount) {
      return typeof amount === 'number' && amount >= 0 && this.save.gold >= amount;
    }

    /* 交易开始：重入锁 + requestId 去重，重复请求直接拒绝 */
    _begin(requestId) {
      if (this._inTx) {
        return { ok: false, duplicate: true, message: '交易处理中，请勿重复操作' };
      }
      if (requestId && this._recentRequests.indexOf(requestId) !== -1) {
        return { ok: false, duplicate: true, message: '该交易已结算，请勿重复提交' };
      }
      this._inTx = true;
      return null;
    }

    _end(requestId) {
      this._inTx = false;
      if (requestId) {
        this._recentRequests.push(requestId);
        if (this._recentRequests.length > this._maxRecent) this._recentRequests.shift();
      }
    }

    /*
     * 购买种子
     * @param {string} cropId 作物 id（radish/strawberry/corn/flower）
     * @param {number} qty 数量（默认 1）
     * @param {string} requestId 可选幂等请求 id（防重复结算）
     */
    buySeed(cropId, qty, requestId) {
      if (qty === undefined) qty = 1;
      const crop = PTS.CROP_DATA[cropId];
      if (!crop) return { ok: false, code: 'UNKNOWN_CROP', message: '未知的种子' };
      if (!(qty > 0) || Math.floor(qty) !== qty) {
        return { ok: false, code: 'INVALID_QTY', message: '购买数量无效' };
      }

      const guard = this._begin(requestId);
      if (guard) return guard;

      try {
        const seedItemId = PTS.seedItemId(cropId);
        const total = crop.seedPrice * qty;

        /* 金币不足禁止购买：不扣款、不发货 */
        if (!this.canAfford(total)) {
          return {
            ok: false, code: 'INSUFFICIENT_GOLD',
            message: '金币不足！需要 ' + total + 'G，当前只有 ' + this.save.gold + 'G',
            gold: this.save.gold, need: total
          };
        }

        /* 背包已满（20 格无空格且无同类堆叠）禁止购买 */
        if (!this.inventory.canAdd(seedItemId, qty)) {
          return { ok: false, code: 'INVENTORY_FULL', message: '背包已满（20 格），无法放入更多种子', gold: this.save.gold };
        }

        const added = this.inventory.addItem(seedItemId, qty);
        if (!added.ok) {
          return { ok: false, code: 'INVENTORY_FULL', message: added.reason || '背包已满', gold: this.save.gold };
        }

        this.save.gold -= total;
        return {
          ok: true, code: 'BOUGHT', itemId: seedItemId, cropId: cropId, qty: qty,
          cost: total, gold: this.save.gold, count: added.count,
          message: '购买了' + crop.seedName + ' ×' + qty + '，花费 ' + total + 'G'
        };
      } finally {
        this._end(requestId);
      }
    }

    /*
     * 出售农作物
     * @param {string} cropId 作物 id（radish/strawberry/corn/flower）
     * @param {number} qty 数量（默认 1；超过持有数量时按持有上限出售）
     * @param {string} requestId 可选幂等请求 id（防重复结算）
     */
    sellCrop(cropId, qty, requestId) {
      if (qty === undefined) qty = 1;
      const crop = PTS.CROP_DATA[cropId];
      if (!crop) return { ok: false, code: 'UNKNOWN_CROP', message: '未知的农作物' };
      if (!(qty > 0) || Math.floor(qty) !== qty) {
        return { ok: false, code: 'INVALID_QTY', message: '出售数量无效' };
      }

      const guard = this._begin(requestId);
      if (guard) return guard;

      try {
        const have = this.inventory.countOf(cropId);
        /* 数量为 0 禁止出售：不改变金币 / 背包 */
        if (have <= 0) {
          return {
            ok: false, code: 'NO_ITEM',
            message: crop.name + '数量为0，无法出售',
            gold: this.save.gold, have: 0
          };
        }

        const n = Math.min(qty, have);
        const removed = this.inventory.removeItem(cropId, n);
        if (!removed.ok) {
          return { ok: false, code: 'NO_ITEM', message: '数量不足，无法出售', gold: this.save.gold, have: have };
        }

        const income = crop.sellPrice * n;
        this.save.gold += income;
        return {
          ok: true, code: 'SOLD', cropId: cropId, qty: n,
          income: income, gold: this.save.gold, remaining: removed.remaining,
          message: '出售' + crop.name + ' ×' + n + '，获得 ' + income + 'G'
        };
      } finally {
        this._end(requestId);
      }
    }
  }

  PTS.EconomySystem = EconomySystem;
})();
