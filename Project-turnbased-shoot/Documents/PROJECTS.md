# Turnbased Shoot 项目指引

## 开工资料

- [通用开发流程](../../Workflow/GAME-DEVELOPMENT-WORKFLOW.md)定义 A–E 阶段、拆任务与返工规则。[项目计划](../project-plan.json)是工作台和 AI 共用的进度数据。现有顺序可按实际结果调整，体验和阶段验收由用户确认。
- 双击[工作台 HTML](../../Workflow/Project-Workbench/workbench.html)，点「打开项目计划」选择项目根目录的 `project-plan.json`。在 Chrome 或 Edge 里同意浏览器的写入授权后，可以直接保存到原文件。聊天或编辑器更新计划后，点「重新读取文件」。开工概况及数据校验可在仓库根运行 `node Workflow/Project-Workbench/server.cjs --check Project-turnbased-shoot`。
- 在任务的「具体内容」中查看或打开旧版任务。重做时选「创建下一版本」，审核子任务的复用依据后保存。美术候选、预览和审阅都在美术任务详情中。
- [现行 GDD](turnbased-shoot-gdd.md)维护设计与系统框架。开工先读「设计总览」，有具体任务时查相关章节。
- [项目记忆](turnbased-shoot-memory.md)保存决定、取舍和验证记录。开工先读最近一条有实质内容的记录，再按任务检索主题。编排或调整任务时，查[工作台怎么列任务和排下一步](turnbased-shoot-memory.md#工作台怎么列任务和排下一步)。
- 通用协作规则由 Codex 加载的 AGENTS.md 提供。跨电脑可从 [codex-setup 的规则编辑源](../../codex-setup/AGENTS.md)和其中的安装说明恢复。

## 试玩入口

历史正式版的冻结试玩与工程恢复见[可恢复版本](version-backups.md)。新版本制作前的“黄格打断红格闪避版”已于 2026-11-22 完整备份。自定义场持续维护最新版本，旧版和新版均从其版本菜单直接试玩，不调用备份；后续新增版本须保留“黄格打断红格闪避版”的规则与配置，正式版回切不回退自定义场。

| 入口 | 用途 |
|---|---|
| [主试玩包](../turnbased-shoot-demo-pack.html) | 正式单步规则、楼层和构筑体验 |
| [自定义战斗场](../custom-arena.html) | 摆放怪物、道具、地形、补给、起点和无限生命木桩，R 恢复原布置 |

当前主包默认“即时走格版”，开始前选择弹匣枪／回充枪／蓄力枪，也可选择旧“黄格打断红格闪避版”。自定义场的玩法菜单可直接切换新版与旧版，新版枪械另有选择框。新版 R 为换弹，重试使用侧栏按钮；旧版 R 仍为重试。新版战斗参数集中在 `Configs/realtime-grid.json`，普通怪血量与召唤上限在 `Configs/realtime-encounters.json`（其中旧三层固定阵容只保留对照），25房顺序／阵容／波次／金币及商店配置在 `Configs/realtime-run.json`；玩法规则见 GDD 的“即时走格版规则”。旧版下文单步计时说明仅适用于旧模式。

两个 HTML 都在项目根目录，可独立双击运行。未指定入口时，游戏改动默认面向主试玩包。旧 MP/AP 回归场和子弹时间机制原型可从[历史归档](../history/README.md)打开。

即时版主流程现为25房／三大层单线，清房后G或手柄B立即前进，梯子2秒后出现；最后一房前进通关。房间顺序、波次、场地模板、金币与商店倍率见 `Configs/realtime-run.json`，运行适配见 `src/combat/realtime-run.js`。移动间隔和动画首测0.05秒，隐藏冷却显示。新版不提供炸弹与钥匙，旧“黄格打断红格闪避版”完整保留。原即时三层网络的遭遇／旅行专项由 `tests/realtime-run.browser.cjs` 的25房通关及旧版恢复检查替代，原专项文件保留作对照。

2026-12-03交接：已同步最新恐惧提示与逃跑预告、落点受阻重算及束缚等待、与白格有效窗口等长的扩框／收缩效果。回归入口 `npm --prefix tools test` 包含7组即时专项，当前白框动画覆盖在realtime-status中。未知原因的连续原地不动仍保留实玩复验项；经济、波次总量及整局难度未最终验收，阶段仍为C。切换话题或会话前先读Memory最新记录。

自定义场侧栏「Boss 试玩」可直接选择跳跃巨兽、飞行巨兽，也可切换七个机制原型，选中即开始，R 重试本场，选「自由布置」返回原布局。正式两类 Boss 共用 `src/combat/single-step-bosses.js`，条件和权重在 `Configs/single-step-enemies.json` 的 `bosses` 中；入口与原型实现位于 `src/playtest/custom-arena-bosses.js`，由 sandbox 构建接入。

## 工程入口与项目约定

- 从项目根目录运行 `npm --prefix tools run build` 生成两个日常试玩包，再运行 `npm --prefix tools test` 执行回归。旧机制测试用的 HTML 由回归脚本从现有源码构建到临时目录，结束后清理。安装依赖用 `npm --prefix tools ci`。
- 默认构建开启黄招打断和红招子弹时间，主包独立启用完整恢复回合。`npm --prefix tools run build -- --arena-only` 只更新自定义场；`--no-attack-rewards` 可生成关闭两种增益的主包对照版本，恢复间隔继续保留。
- 单步 HUD 的回合数、属性值、资源数量和状态文字使用固定尺寸的显示区域。新增会变化的内容时，在浏览器回归中覆盖文本变化和数字跨位数，确认同一视口下棋盘、小地图和 HUD 各区的位置与尺寸保持稳定。
- [地图编辑器](../turnbased-shoot-map-viewer.html)用于编辑房间模板和预览楼层生成，纳入项目回归检查。
- 修改 [源码模板](../src/game.html)、[模块清单](../src/modules.cjs)、对应源码、配置或素材。构建入口为 [assemble-game.cjs](../tools/assemble-game.cjs) 与 [inline-resources.cjs](../tools/inline-resources.cjs)。日常验证不生成 PNG 预览。源素材保存在 `Assets/`。
- `src/runtime/` 管启动、主循环和刷怪组装，`src/world/` 管地形、房间与楼层，`src/combat/` 管行动、伤害、怪物与武器，`src/items/` 和 `src/data/` 管道具、资源和配置接入，`src/state/` 管快照与恢复，`src/presentation/` 管绘制与表现，`src/input/` 管输入，`src/playtest/` 管开发测试入口。
- 主包与自定义场共用单步调度、武器和表现。普通敌人与小队见 [单步敌人配置](../Configs/single-step-enemies.json)。主包和自定义场使用 `item-db.json` 的 `singleStepItems`，旧回溯包使用 `items`。规则与数值从对应源码和配置核对。
- 新增源码要登记在模块清单中。改玩家属性或资源字段时核对 [状态覆盖说明](../tests/STATE-COVERAGE.md) 及保存和恢复路径。旧预测的函数名必须唯一，子弹源码适配必须恰好匹配一次。
- 正式单步专用模块在 [assemble-game.cjs](../tools/assemble-game.cjs) 中登记。构建为两个试玩包写入同一更新时间。结算历史保存在各试玩入口的浏览器存储，按这个时间分组。
- 表现资源采用现有审核入口。只展示实际选用素材，已确认部分按用户指出的范围修改。源图、加工工具和动态表现入口见 [怪物素材说明](../Assets/single-step-enemies/README.md) 与 [显示层入口](../src/presentation/README.md)。浏览器验证与规则回归分别记录，整局体验由实际试玩判断。
- 备用美术保存在仓库的 [美术资源库／Project-turnbased-shoot](../../美术资源库/Project-turnbased-shoot/)，供参考或复用。图片直接放在项目文件夹内，不加批次子目录、HTML、说明、清单或脚本；采用状态与反馈记入本项目 Memory。该目录中的候选须经用户确认后再接入正式游戏。

## AgentWorkSpace 按需查阅

外部参考仓库为 `E:\AgentWorkSpace`。命中下列情况时读当时可用的本地版本，结合项目现状使用。该仓库按只读方式查阅，讨论结论、测试和项目记录写回 Turnbased Shoot。运行工具或安装模块按具体任务处理。

| 遇到什么情况 | 相对 AgentWorkSpace 根目录查什么 |
|---|---|
| 多怪预告看不清，原因不明 | `packages/game-analysis-decision/agents/procedures/PRO-COM-001-combat-readability-window-audit.md` |
| 有几个玩法方向值得比较 | `packages/brainstorm/README.md` |
| 准备机制对照、原型或集中试玩 | `packages/fromdemotospec/protocols/prototype-workflow.md` |
| 做美术样件、审阅、返修或接入 | `packages/game-presentation/workflow.md` |

外部路径不可用时，按项目现有规则继续，并说明缺少哪项参考。
