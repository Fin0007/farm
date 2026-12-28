/* ==========================================================================
   QuestSystem.js —— 小林发布的农作物收集订单（逻辑层）
   - 订单池为本地预设定数据（PTS.QUEST_ORDERS），同时展示 2 张订单
   - 交付订单：校验背包农作物是否集齐 → 扣除农作物 → 发放金币奖励 → 自动补新订单
   - 订单状态保存在 save.quests：{ active: [orderId...], nextIndex, completed }
   - 防重复结算：_inTx 重入锁 + requestId 幂等去重 + 已完成订单从 active 移除
   ========================================================================== */

(function () {
  const ACTIVE_SLOTS = 2;

  /* 本地预设订单池（奖励略高于直接出售，鼓励完成订单） */
  PTS.QUEST_ORDERS = [
    {
      id: 'order_radish',
      title: '食堂萝卜订单',
      desc: '食堂今天要做萝卜炖汤，急需新鲜萝卜。',
      requirements: [{ cropId: 'radish', count: 3 }],
      reward: 100
    },
    {
      id: 'order_strawberry',
      title: '草莓甜点订单',
      desc: '镇上的甜品屋想要酸甜可口的草莓。',
      requirements: [{ cropId: 'strawberry', count: 2 }],
      reward: 120
    },
    {
      id: 'order_corn',
      title: '玉米浓汤订单',
      desc: '浓汤需要两根金黄饱满的玉米。',
      requirements: [{ cropId: 'corn', count: 2 }],
      reward: 90
    },
    {
      id: 'order_flower',
      title: '花店鲜花订单',
      desc: '花店想用三束鲜花装点橱窗。',
      requirements: [{ cropId: 'flower', count: 3 }],
      reward: 85
    },
    {
      id: 'order_mixed',
      title: '丰收拼盘订单',
      desc: '萝卜、草莓和玉米各一份，做一桌丰收拼盘。',
      requirements: [
        { cropId: 'radish', count: 1 },
        { cropId: 'strawberry', count: 1 },
        { cropId: 'corn', count: 1 }
      ],
      reward: 145
    }
  ];

  function findOrderDef(orderId) {
    const pool = PTS.QUEST_ORDERS;
    for (let i = 0; i < pool.length; i++) {
      if (pool[i].id === orderId) return pool[i];
    }
    return null;
  }

  class QuestSystem {
    constructor(save, inventory, economy) {
      this.save = save;
      this.inventory = inventory;
      this.economy = economy || null;
      this._inTx = false;
      this._recentIds = [];
      this.ensureQuests();
    }

    /* 确保存档中订单数据结构完整；旧存档自动补齐 2 张初始订单 */
    ensureQuests() {
      if (!this.save.quests || typeof this.save.quests !== 'object') {
        this.save.quests = { active: [], nextIndex: 0, completed: 0 };
      }
      const q = this.save.quests;
      if (!Array.isArray(q.active)) q.active = [];
      if (typeof q.nextIndex !== 'number' || q.nextIndex < 0) q.nextIndex = 0;
      if (typeof q.completed !== 'number' || q.completed < 0) q.completed = 0;

      /* 清理无效 / 重复的订单 id */
      const clean = [];
      for (let i = 0; i < q.active.length; i++) {
        const def = findOrderDef(q.active[i]);
        if (def && clean.indexOf(def.id) === -1) clean.push(def.id);
      }
      q.active = clean;

      /* 补足展示槽位 */
      let guard = 0;
      while (q.active.length < ACTIVE_SLOTS && guard < PTS.QUEST_ORDERS.length * 2) {
        guard++;
        const nextId = this._pickNextOrder(q.active);
        if (!nextId) break;
        q.active.push(nextId);
      }
      return q;
    }

    _pickNextOrder(activeIds) {
      const q = this.save.quests;
      const pool = PTS.QUEST_ORDERS;
      for (let i = 0; i < pool.length; i++) {
        const cand = pool[q.nextIndex % pool.length];
        q.nextIndex = (q.nextIndex + 1) % pool.length;
        if (activeIds.indexOf(cand.id) === -1) return cand.id;
      }
      return null;
    }

    _describe(def) {
      const inv = this.inventory;
      const reqs = [];
      const missing = [];
      let canComplete = true;
      for (let i = 0; i < def.requirements.length; i++) {
        const req = def.requirements[i];
        const have = inv ? inv.countOf(req.cropId) : 0;
        const enough = have >= req.count;
        if (!enough) {
          canComplete = false;
          missing.push(PTS.itemName(req.cropId) + ' ×' + (req.count - have));
        }
        reqs.push({
          cropId: req.cropId,
          itemId: req.cropId,
          name: PTS.itemName(req.cropId),
          need: req.count,
          have: have,
          enough: enough
        });
      }
      return {
        id: def.id,
        title: def.title,
        desc: def.desc || '',
        reward: def.reward,
        requirements: reqs,
        progressText: reqs.map(function (r) {
          return r.name + ' ×' + r.need + '（持有 ' + r.have + '）';
        }).join('   ·   '),
        canComplete: canComplete,
        missingMessage: canComplete ? '' : '材料不足：还需要 ' + missing.join('、')
      };
    }

    /* 当前展示的订单（含背包持有进度与是否可交付） */
    getActiveOrders() {
      this.ensureQuests();
      const q = this.save.quests;
      const list = [];
      for (let i = 0; i < q.active.length; i++) {
        const def = findOrderDef(q.active[i]);
        if (def) list.push(this._describe(def));
      }
      return list;
    }

    getCompletedCount() {
      this.ensureQuests();
      return this.save.quests.completed || 0;
    }

    getOrderStatus(orderId) {
      const def = findOrderDef(orderId);
      if (!def) return null;
      return this._describe(def);
    }

    /* 交付订单：成功扣除农作物并发放金币；失败不改变金币与背包 */
    completeOrder(orderId, requestId) {
      if (this._inTx) {
        return { ok: false, code: 'BUSY', duplicate: false, message: '正在结算中，请稍候' };
      }
      if (requestId && this._recentIds.indexOf(requestId) !== -1) {
        return { ok: false, code: 'DUPLICATE', duplicate: true, message: '该订单已结算，请勿重复提交' };
      }
      this._inTx = true;
      try {
        this.ensureQuests();
        const q = this.save.quests;
        const idx = q.active.indexOf(orderId);
        if (idx === -1) {
          return { ok: false, code: 'NO_ORDER', duplicate: false, message: '订单不存在或已经完成' };
        }
        const def = findOrderDef(orderId);
        if (!def) {
          return { ok: false, code: 'NO_ORDER', duplicate: false, message: '订单不存在或已经完成' };
        }
        const info = this._describe(def);
        if (!info.canComplete) {
          return { ok: false, code: 'NOT_ENOUGH', duplicate: false, message: info.missingMessage, orderId: orderId };
        }
        if (!this.inventory) {
          return { ok: false, code: 'NO_INVENTORY', duplicate: false, message: '背包不可用，无法交付订单' };
        }

        /* 扣除所需农作物 */
        for (let i = 0; i < def.requirements.length; i++) {
          const req = def.requirements[i];
          const removed = this.inventory.removeItem(req.cropId, req.count);
          if (!removed || !removed.ok) {
            /* 理论上不会发生（前面已校验），保险回滚：退回已扣除部分 */
            for (let j = 0; j < i; j++) {
              this.inventory.addItem(def.requirements[j].cropId, def.requirements[j].count);
            }
            return { ok: false, code: 'NOT_ENOUGH', duplicate: false, message: '材料不足，请检查背包后再试' };
          }
        }

        /* 发放金币奖励 */
        this.save.gold = (typeof this.save.gold === 'number' ? this.save.gold : 0) + def.reward;
        q.completed = (q.completed || 0) + 1;

        /* 补一张新订单（不重复当前展示中的订单） */
        const nextId = this._pickNextOrder(q.active);
        if (nextId) q.active[idx] = nextId;
        else q.active.splice(idx, 1);

        if (requestId) {
          this._recentIds.push(requestId);
          if (this._recentIds.length > 50) this._recentIds.shift();
        }

        return {
          ok: true,
          code: 'QUEST_DONE',
          duplicate: false,
          orderId: orderId,
          title: def.title,
          reward: def.reward,
          gold: this.save.gold,
          completed: q.completed,
          nextOrderId: nextId,
          message: '完成订单「' + def.title + '」，获得 ' + def.reward + 'G 奖励！'
        };
      } finally {
        this._inTx = false;
      }
    }
  }

  QuestSystem.ACTIVE_SLOTS = ACTIVE_SLOTS;
  QuestSystem.findOrderDef = findOrderDef;
  PTS.QuestSystem = QuestSystem;
})();
