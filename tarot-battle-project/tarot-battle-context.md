# 塔罗对决「桌游原型 v4」— 项目总览

> 文件: `tarot-battle-project/tarot-battle.html` | 单文件 ~110KB / 3000+ 行 | 状态: v4 可玩 + 调试模式 + 选牌交互

> 数值来源：现行牌组、效果、计分和 AI 参数以 `tarot-battle.html` 的实现为准；CSV 和本文的平衡建议是设计参考，并非自动生效的配置。历史记录仅反映当时状态。

---

# Part 1: 游戏策划文档

## 1. 游戏概述

### 1.1 游戏定位
**类型**: 塔罗主题双人对战桌游 | **平台**: 网页 | **视角**: 人 vs AI

### 1.2 核心概念
双方轮流从牌堆抽牌，将小阿尔卡纳牌打入 4 个元素阵中比拼点数。抽到宫廷牌时额外抽一张大阿尔卡纳牌，大牌可产生强力一次性效果影响场上局势。小牌堆耗尽时终局结算，4 阵逐阵记分，总分高者获胜。

### 1.3 设计目标
- 用塔罗牌的大小牌分离机制创造"稳定出牌 + 突发事件"的策略
- 大牌正/逆位提供 44 种不同的一次性效果，高重玩性
- 单局约 10-15 分钟（56 张小牌轮流打出）

---

## 2. 系统设计

### 2.1 牌组系统

#### 小阿尔卡纳（56 张）— 稳定计分资源

| 花色 | 图标 | 数字牌(点数 1~10) | 宫廷牌(固定 10 点) |
|------|------|-------------------|---------------------|
| 权杖 | 🪄 | 权杖1 ~ 权杖10 | 侍从 / 骑士 / 皇后 / 国王 |
| 圣杯 | 🏆 | 圣杯1 ~ 圣杯10 | 侍从 / 骑士 / 皇后 / 国王 |
| 宝剑 | ⚔️ | 宝剑1 ~ 宝剑10 | 侍从 / 骑士 / 皇后 / 国王 |
| 星币 | 🪙 | 星币1 ~ 星币10 | 侍从 / 骑士 / 皇后 / 国王 |

**打出规则**:
- 数字牌 **必须打入相同花色** 的元素阵
- 宫廷牌 **也必须打入相同花色** 的元素阵，**`startTurn()` 中确认是宫廷牌后立即从大牌堆抽一张大牌预览**（双牌并行展示）
- 打出后点数加入该阵己方总分
- **`skipCourtTrigger`** 参数控制 `playMinorToElement` 内部是否额外触发大牌抽牌：`false`(默认)触发 / `true`跳过（如"先打大牌后补打宫廷牌"的场景）

**弃牌堆规则**:
- 小牌丢弃 → 进入 `minorDiscard`（小牌弃牌堆）
- 大牌丢弃 → 进入 `majorDiscard`（大牌弃牌堆）
- 从弃牌堆抽牌时，**先对弃牌堆洗牌再抽**（教皇正位、审判正位等）
- 小牌堆和大牌堆仅在开局时洗牌，后续顺序固定

#### 大阿尔卡纳（22 张）— 一次性强力效果

每张大牌具有 **正位（upright）和逆位（reversed）** 两种效果，共 44 种效果。**全部为一次性效果**，打出后立即执行并弃入弃牌堆。

**大牌效果索引**：牌名、正逆位效果描述与配置查 `tarot-battle.html > MAJOR_DEFS`；实际执行、数量和边界条件查 `TarotGame._execEffect()` 与相关选牌处理。设计表 `tarotEffect.csv` 可供参考，但是否与代码同步须另行核对。

---

### 2.2 元素阵系统

4 个元素阵分别对应 4 个花色，双方各占一边。每阵独立记分。

**阵属性**:
- `cards[]` — 该阵己方打出的小牌
- `score` — 当前总分（小牌点数之和）

**数字牌限定**：数字牌只能打入**对应花色**的元素阵。

### 2.3 回合系统

```
当前玩家回合:
  1. startTurn() → 从小牌堆抽 1 张
  2. 若是宫廷牌 → 立即从大牌堆再抽 1 张大牌预览（双牌并行，玩家可任选先打哪张）
  3. 数字牌 → 玩家/AI 选择元素阵打出 → endTurn()
  4. 宫廷牌 → 选阵打出（宫廷牌+大牌双牌展示，可先打宫廷牌或大牌）:
     - 先打宫廷牌 → 打出小牌 → 保留大牌 → phase='play_major' → 决定大牌打出/弃掉
     - 先打大牌 → 打出大牌执行效果 → _courtPendingMinor 暂存宫廷牌 → 补打宫廷牌
  5. 大牌效果可能触发选牌模式（select_card）→ 抽牌区交互选牌 → 确认后继续
  6. 回合结束 → 切换对手 → 循环
```

**终局触发**：小牌堆 `minorDeck.length === 0` 时立即进入 `endGame()`。

---

## 3. 数值设计

### 3.1 记分规则

| 环节 | 规则 |
|------|------|
| 小牌点数 | 数字牌 = 面值(1-10)，宫廷牌 = 固定 10 点 |
| 阵总分 | 阵中所有小牌点数之和 |
| 终局逐阵 PK | 胜者得 1 分，平局无人得分 |
| 总分平局 | 依次比较阵总点数 → 先手方 A 胜 |

### 3.2 AI 策略参数

AI 大牌打出和正逆位选择的概率、目标阵选择规则查 `tarot-battle.html` 中的 `aiAct()` 及相关调用；概率以代码为准。

### 3.3 大牌平衡性优化建议 (v4 → v5)

> 参考文件: `tarot-battle-optimizing1.csv`

#### 🔴 严重过强 (需削)

| 牌 | 问题描述 | 修改建议 | 优先级 |
|----|---------|---------|--------|
| 6U 恋人正位 | 抽2大牌选1打出+额外大牌效果，等价于免费顶级大牌 | 改为"抽2大牌选1打出，另1放回牌堆底" | 🔥必须改 |
| 3U 女皇正位 | 无条件+3卡差，纯正面无代价 | 改为"抽2张小牌打出"或"抽3张选2打出、1丢弃" | 🔥必须改 |
| 15U 恶魔正位 | 夺敌方整阵牌，最大可造成40-50点净摆动 | 改为"将敌方小牌与己方小牌互换"而非直接夺取 | 🔥必须改 |
| 17U 星星正位 | 看5选2，牌差+情报差双重碾压 | 改为"看顶3选2打出"或"看5选2但其余放回牌堆" | 🔥必须改 |

#### 🟡 偏强 (可选微调)

| 牌 | 问题描述 | 修改建议 | 优先级 |
|----|---------|---------|--------|
| 12R 倒吊人逆位 | 摧毁敌方整阵太狠 | 改为"选阵敌方一半小牌(向上取整)丢弃" | ⚡强烈建议 |
| 14R 节制逆位 | 选数字全清太精准，实体操作复杂 | 改为"选数字1~10，该数字及±1的牌全弃" | ⚡强烈建议 |

#### 🔵 严重过弱 (需加强)

| 牌 | 问题描述 | 修改建议 | 优先级 |
|----|---------|---------|--------|
| 10U 命运之轮正位 | 纯旋转零收益，几乎等于浪费大牌 | 改为"己方小牌右移后，新进入的阵+3分额外加分" | 🔥必须改 |
| 10R 命运之轮逆位 | 纯旋转零收益，几乎等于浪费大牌 | 改为"己方小牌左移后，新进入的阵+3分额外加分" | 🔥必须改 |
| 1U 魔术师正位 | 仅移动1张牌，影响太小 | 改为"选2阵，第1阵己方所有小牌移至第2阵" | 🔥必须改 |
| 1R 魔术师逆位 | 移动敌方1张牌到另一阵，无战术价值 | 改为"选敌方1阵，该阵所有小牌平均分配到其他3阵" | 🔥必须改 |
| 3R 女皇逆位 | ≤3小牌弃掉太挑条件，经常无事发生 | 改为"选阵双方所有数字牌丢弃(保留宫廷牌)"或扩到≤4 | ⚡强烈建议 |
| 17R 星星逆位 | 互换+送敌方2张=主动帮对手 | 去掉"敌方抽2张"部分，改为纯粹互换 | 🔥必须改 |
| 8R 力量逆位 | 需己方≥3张前提太苛刻 | 降低门槛为"己方至少1张小牌"，或去掉条件 | ⚡强烈建议 |

#### 🟢 设计优化建议

| 项目 | 问题描述 | 建议 | 优先级 |
|------|---------|------|--------|
| 18U 月亮正位 暗置牌 | 暗置牌难以追踪 | 实体牌可翻面放置，设专门背面朝上区防混淆 | 💡可选 |
| 无视元素限制机制 | 8种效果涉及，终局计分时花色与阵不匹配 | 统一改为：终局时按实际所属花色阵计分 | 💡可选 |
| 21U 世界正位 即胜条件 | 理论触发率<2%，几乎永远不能赢 | 放宽为"含任意8个不同数字"即可即胜 | 💡可选 |
| 宫廷牌=10点强度 | 16张宫廷牌占28.5%，每张10点远超平均5.5点 | 考虑降为8点或减少宫廷牌数量 | 💡可选 |

---

## 4. 界面与交互

### 4.1 布局结构

战场采用**上下双行分离**设计：敌方区域在上、己方区域在下，每行独立展示 4 个元素阵。v4 移除了持续性大牌双牌堆显示（全部效果即用即弃）。

```
┌─────────────────── 顶部栏 ───────────────────┐
│ 行动次数 │ 🔵玩家A - 出小牌 │ 小:56 大:22  📋│
├─────────────────── 日志 ─────────────────────┤
│ 最近 3 条出牌记录...                          │
├─────────── 战场：上排 敌方(B) ────────────────┤
│ ┌──────┐  ┌──────┐  ┌──────┐  ┌──────┐     │
│ │🪄权杖│  │🏆圣杯│  │⚔️宝剑│  │🪙星币│     │
│ │[敌]  │  │[敌]  │  │[敌]  │  │[敌]  │     │
│ │迷你牌│  │迷你牌│  │迷你牌│  │迷你牌│     │
│ │B得分 │  │B得分 │  │B得分 │  │B得分 │     │
│ └──────┘  └──────┘  └──────┘  └──────┘     │
├─────────── 战场：下排 己方(A) ────────────────┤
│ ┌──────┐  ┌──────┐  ┌──────┐  ┌──────┐     │
│ │🪄权杖│  │🏆圣杯│  │⚔️宝剑│  │🪙星币│     │
│ │[己]  │  │[己]  │  │[己]  │  │[己]  │     │
│ │🂡🂢🂣 │  │🂱🂲🂳 │  │🂡🂢🂣 │  │🂱🂲🂳 │ ← 塔罗卡牌样式
│ │A得分 │  │A得分 │  │A得分 │  │A得分 │     │
│ └──────┘  └──────┘  └──────┘  └──────┘     │
├──────────────── 抽牌区 ──────────────────────┤
│  ┌──────────┐    ┌──────────────────┐       │
│  │🪄 权杖5  │    │🌟 愚人           │       │
│  │数字牌·5点│    │☀️正位：效果描述  │       │
│  │仅可打入  │    │↔ 切换正逆位     │       │
│  │权杖阵    │    └──────────────────┘       │
│  └──────────┘                               │
├──────────────── 操作栏 ──────────────────────┤
│               [🗑️弃大牌]  [🔄重新开始]        │
├─────────── 调试操控台 (🔧模式) ───────────────┤
│  🃏随机抽小牌 │ ⚡随机抽/出小牌 │ 🌟随机抽大牌 │ 🃏选抽牌  │
└──────────────────────────────────────────────┘
```

### 4.2 交互流程

1. 启动 → A 自动抽第一张小牌
2. 玩家仅可点击**己方(A)**元素阵（下排蓝色高亮区域）
3. 数字牌必须打入对应花色阵，禁用阵灰色不可点
4. 宫廷牌 → 双牌并行展示（宫廷牌 + 大牌）→ 点击选择先打哪张 → 再点元素阵出牌
   - 先打宫廷牌：选阵打出 → 保留大牌 → 可点击☀️/🌑切换正逆位 → 再点元素阵打出大牌
   - 先打大牌：选阵打出大牌（执行效果） → 自动回到宫廷牌阶段 → 选阵打出宫廷牌
5. AI 回合自动执行（setTimeout 链），抽牌区显示"AI思考中"
6. 终局 → 弹窗展示 4 阵对决结果 → 宣布胜者

### 4.3 辅助功能

| 功能 | 操作 |
|------|------|
| 日志查看 | 点击顶部 📋 按钮弹窗 |
| 调试模式 | 点击顶部 🔧 按钮进入，双方均由玩家操控、AI 暂停 |
| 调试操控台 | 调试模式开启后显示4个按钮：🃏随机抽小牌、⚡一键出小牌、🌟随机抽大牌、🃏选抽牌 |
| 防重复打出 | 调试模式下追踪 `debugUsedCardIds`（Set），已打出/弃掉的牌 ID 不可再次选出 |
| 正逆位预览 | 宫廷牌抽到大牌后，点击☀️/🌑切换预览 |

---

## 5. 游戏完整流程

```
init() → TarotGame.reset() → 洗牌两副牌堆

┌─ 回合循环 ──────────────────────────────────┐
│ startTurn() → 抽小牌                         │
│   ├─ 宫廷牌: 立即再抽大牌（双牌并行）           │
│   ├─ 数字牌: 点击阵出牌 → playMinorToElement    │
│   └─ 宫廷牌: 选先打哪张 → courtSelectElement    │
│       └─ majorDecision(打出/弃牌)             │
│ endTurn() → 切换玩家 (A↔B)                    │
│ 小牌堆空? → endGame()                        │
└──────────────────────────────────────────────┘

endGame() → finalScore()
  → 月亮正位翻开 → 4阵逐阵PK → determineWinner() → 展示结果
```

---

# Part 2: 技术架构速查

## 6. 架构概览

- 单一 `TarotGame` class 管理全部状态
- `MAJOR_DEFS` 内联数组定义 22 张牌效果（数据驱动），全部 type='instant'
- v4 核心简化：**所有44个效果均为一次性**，打出即执行+弃牌，无持续性/触发性机制
- 回合驱动：`continueFlow()` → setTimeout 链（异步，非帧循环）
- UI 渲染：`render()` 全量 innerHTML 重绘

## 7. TarotGame 核心属性

```js
minorDeck / majorDeck          // 牌堆（已洗牌）
minorDiscard / majorDiscard    // 弃牌堆（智能数组，push 时自动附加元数据）
currentPlayer                  // 'A' | 'B'
phase                          // 'play_minor' | 'play_major' | 'select_card' | 'game_over'
drawnMinor / drawnMajor        // 当前待处理的牌
majorOrientation               // 'upright' | 'reversed'
players.A/B.elements[suit]     // { cards[], score }
// 特殊状态标记
moonHiddenCards[]              // 月亮正位隐藏牌 [{player, element, cards}]
_pendingDrawnMajor             // 倒吊人/教皇逆位：待选大牌
_deferredMajor                 // 倒吊人逆位(12R)：敌方待选大牌（延迟至敌方回合）
// 选牌交互模式
_selMode                       // 'pick1Major' | 'pick1Minor' | 'pick2Minor' | 'pick1MinorOrSkip'
_selCards[]                    // 候选牌数组
_selContext{}                  // {effectName, player, element, onConfirm, onSkip}
_selIndex / _selIndices        // 选中索引（单选/多选）
// 宫廷牌双牌出牌
_courtDualActive               // 玩家选择：null=待选择 'minor'=先打宫廷牌 'major'=先打大牌
_courtPendingMinor             // 先打大牌时暂存宫廷牌
_courtSkipTrigger              // 补打宫廷牌时跳过 playMinorToElement 内部大牌触发
// 动效队列
_flyAnimations[]               // [{type:'draw'|'play_minor'|'play_major', card, targetPlayer, targetSuit}]
```

## 8. 关键方法索引

```
TarotGame 回合流程:
  reset / startTurn / courtSelectElement / majorDecision / endTurn

效果引擎:
  _execEffect (处理 22×2=44 种一次性效果)

选牌交互:
  _enterSelectMode / selectCard / confirmSelection / skipSelection
  _aiSelectCards (AI 自动选牌逻辑)
  renderSelectionArea (选牌 UI 渲染)

终局:
  finalScore (含月亮翻开→4阵PK)
  determineWinner

AI:
  aiAct (按实现的概率和选阵规则决策)

辅助:
  playMinorToElement (内含宫廷牌触发大牌逻辑，受 skipCourtTrigger 控制)
  createMinorDeck / createMajorDeck / shuffle
  MAJOR_DEFS[22] (大牌定义数组)

UI:
  render / renderElementContent / renderDrawArea
  onElementClick / toggleOrientation / onDiscardMajor
  buildZonePreview / showLogViewer / showGameOver
  showCardSelector / forceEndGame
  debugToggleOrient / endDebugPlay / onDebugSelectCard / toggleDebugMode
  debugRandomMinor / debugRandomMajor / debugQuickPlayMinor
  continueFlow / runAITurn

动效:
  processFlyAnimations / executeFlyAnimation / highlightTargetZone
```

## 9. 数据流

```
startTurn()
  → 小牌堆 pop()（不再在此处预览大牌）
  → AI/玩家选择元素阵

playMinorToElement(p, card, element, skipCourtTrigger=false)
  → 推入 element.cards[] + 更新 score
  → 宫廷牌且 !skipCourtTrigger → 大牌堆 pop() → 设置 drawnMajor + phase='play_major'

majorDecision(play, element, orientation)
  → _execEffect() + majorDiscard.push(card)
  → 清除幽灵引用（drawnMajor === card 时置 null）
  → 检测 _selMode / _pendingDrawnMajor / drawnMajor 决定后续流程

_enterSelectMode(mode, cards, context)
  → 设置 phase='select_card' → 人类等待点击 / AI 同步 auto-select
  → confirmSelection() → onConfirm 回调 → 清理状态 → continueFlow

endTurn() → 切换玩家 → 小牌堆空? → endGame → finalScore
```

## 10. 项目文件

```
tarot-battle-project/
├── tarot-battle.html              ← 主游戏 (~70KB，2300+ 行)
├── tarotEffect.csv                ← 大牌效果参考文档 (46 行)
├── tarot-battle-context.md        ← 项目上下文文档
├── major-arcana-viewer.html       ← 大牌效果速查工具（手机竖版）
├── tarot-card-redesign.csv        ← 效果重设计对比文档
├── tarot-battle-optimizing1.csv   ← v4→v5 大牌平衡性优化审查表
└── archive/                       ← 旧版备份 (.gitignore)
```

## 11. v3 → v4 变更

| 方面 | v3 | v4 |
|------|-----|-----|
| 效果类型 | instant / persistent / trigger 三种 | 全部 instant 一次性 |
| 持续性大牌 | activeMajor 置阵中持续生效 | 无，打出即弃 |
| 效果检查链 | playMinorToElement 12步检查 | 无，直接打牌 |
| 辅助方法 | _chkPersistent/_hasPriestessBlock 等 | 全部移除 |
| 元素阵属性 | cards+activeMajor+majorHistory+lockedScore | cards+score |
| 终局结算 | 皇帝锁分+太阳判定+世界判定+皇帝加分 | 简化为逐阵PK |
| 代码量 | ~2740行/109KB | ~2100行/70KB |
| 效果内容 | 旧版44效果 | 全新44效果（基于 tarotEffect.csv） |

---

## 12. 最近更新记录

> 每次合并分支并同步本文档时，在本节顶部新增一条更新记录。

| 日期 | 分支/提交 | 修改内容 |
|------|-----------|----------|
| 2026-12-22 | `main`；整站单文件分享 | 对外统一发送[作品集.html](../分享试玩/2026-12-08/作品集.html)，内嵌塔罗、Shoot及守塔人；塔罗规则与主文件未修改。已在仅有一个HTML的空目录中断网验证初始化、牌堆操作及游戏切换，无联网请求或额外文件依赖。原分享目录的Tarot-Battle.html重复副本已按用户确认清理；后续直接读取本项目原文件打包，流程见[分享记录](../分享试玩/2026-12-08/README.md)。 |
| 2026-12-09 | `main`；独立Sites仓库发布 | 将现有单文件原样打包为[Tarot-Battle.html](../分享试玩/2026-12-08/Tarot-Battle.html)，与源码SHA-256一致；本地离线启动检查已通过，未修改卡牌或规则。公开试玩入口为[塔罗对决](https://playroom-grid-cards-1208.ruddygala16.chatgpt.site/tarot/)，发布与验证边界见[分享记录](../分享试玩/2026-12-08/README.md)。 |
| 2026-07-13 | `dev/tarot-update` | **大牌平衡性审查 v4→v5**：①新增 `tarot-battle-optimizing1.csv` 优化审查表，覆盖 18 条建议（🔴4条严重过强需削、🟡2条偏强可选微调、🔵8条严重过弱需加强、🟢4条设计优化）；②同步到上下文文档新增 3.3 节"大牌平衡性优化建议"，逐牌列出问题、建议与优先级；③更新项目文件清单 |
| 2026-07-11 | `dev/tarot-update` | **卡牌飞行动效**：①新增 CSS `.card-fly` 飞行卡牌样式（固定定位、金色边框、阴影），大牌变体 `.major-fly`；②`processFlyAnimations()` 动效队列处理函数，双重 RAF 确保 DOM 就绪后执行，多动画 80ms 间隔依次播放；③`executeFlyAnimation()` 创建 overlay 元素从源位置 CSS transition 飞向目标位置（0.52s cubic-bezier 缓动），到达后 `highlightTargetZone()` 目标阵金色光晕闪烁 0.4s；④集成点：`startTurn()` 抽牌动效（牌堆→抽牌区）、`playMinorToElement()` 小牌打出动效（抽牌区→目标阵）、`majorDecision()` 大牌打出动效（抽牌区→目标阵）；⑤修复 `renderDrawArea()` 宫廷牌打出后 `drawnMinor=null` 时落空显示"等待抽牌"的渲染分支缺失 |
| 2026-07-11 | `dev/tarot-update` | **宫廷牌双牌出牌流程统一**：①简化 `courtSelectElement()`，移除冗余的双选/正常双模式分支，统一为单一流程：`startTurn()` 中宫廷牌立即抽大牌预览，玩家可任选先打宫廷牌或大牌；②`playMinorToElement` 中的大牌触发逻辑降级为安全网兜底；③`_courtDualActive` / `_courtPendingMinor` / `_courtSkipTrigger` 三个状态变量配合"先打大牌后补打宫廷牌"流程；④清理过时注释，删除"正常模式""非双选模式"等误导性描述 |
| 2026-07-10 | `dev/tarot-update` | **选牌交互模式 + 宫廷牌触发机制重构 + 幽灵引用修复**：①新增 `_enterSelectMode` / `confirmSelection` / `selectCard` / `_aiSelectCards` 等选牌框架，支持 `pick1Major`/`pick1Minor`/`pick2Minor`/`pick1MinorOrSkip` 四种选牌模式；②10个大牌效果（12U/12R/6U/2R/5U/9U/17U/19U/20R）从自动选牌改为交互选牌，在抽牌区展示候选牌，玩家点击选择后确认；③`playMinorToElement` 内部接管宫廷牌触发大牌逻辑（受 `skipCourtTrigger` 参数控制），移除 `startTurn` 中的大牌预览；④修复 `majorDecision` 中效果未触发新大牌时旧 `drawnMajor` 幽灵引用导致误判"效果触发新大牌"的 bug；⑤新增 `renderSelectionArea` 选牌 UI 及 `.card-selected` CSS 样式 |
| 2026-07-10 | `dev/tarot-update` | **弃牌堆规则明确 + 教皇正位修复 + 宫廷牌规则调整**：①明确弃牌堆体系：`minorDiscard`(小牌弃牌堆)与 `majorDiscard`(大牌弃牌堆)分离，弃牌堆抽牌前先洗牌；②修复教皇正位(5U)与审判正位效果重复：教皇正位改为"弃牌堆抽3张选1张打出"；③宫廷牌规则改为必须在相同花色元素阵打出（与数字牌规则一致），修改 `onElementClick`、`aiAct`、`renderDrawArea` 等处代码 |
| 2026-07-10 | `dev/tarot-update` | **v4 大牌效果全面重做**：①全部44个大牌效果替换为新版（基于 `tarotEffect.csv`）；②所有效果统一为一次性(instant)，彻底移除持续性/触发性机制；③删除 `_setupActiveMajor`、`_chkPersistent`、`_hasPriestessBlock`、`_checkTowerTrigger` 等旧辅助方法；④元素阵数据简化为 `{cards,score}`；⑤简化终局结算；⑥移除大牌双牌堆显示 |
| 2026-07-10 | `dev/tarot-update` → `main` | **元素阵空阵对齐修复**：修复 `renderElementContent()` 中元素阵为空时「—— 暂无卡牌 ——」占位区域的 `min-height` 从 `50px` 调整为 `74px` |新增 `major-arcana-viewer.html` |
| 2026-07-09 | `dev/tarot-update` → `main` | **三张大牌效果重做 + CSV描述精确化 + 倒吊人大牌选择交互修复 + 调试模式增强 + UI优化** |
| 2026-07-08 | `dev/tarot-update` | **调试模式 + 卡牌叠放 + 大牌双牌堆 + UI 双行布局重构** |
| 2026-07-07 | `bf206bf` | **项目结构重组 + GitHub 仓库初始化** |
| 2026-07-06 | `v3.0-csv-rewrite` | **大牌效果引擎 v3 重构** |
