# Turnbased Shoot 项目指引

## 开工资料

- [通用开发流程](../../Workflow/GAME-DEVELOPMENT-WORKFLOW.md)定义 A–E 阶段、拆任务与返工规则。[项目计划](../project-plan.json)是工作台和 AI 共用的进度数据。现有顺序可按实际结果调整，体验和阶段验收由用户确认。
- 双击[工作台 HTML](../../Workflow/Project-Workbench/workbench.html)，点「打开项目计划」选择项目根目录的 `project-plan.json`。在 Chrome 或 Edge 里同意浏览器的写入授权后，可以直接保存到原文件。聊天或编辑器更新计划后，点「重新读取文件」。开工概况及数据校验可在仓库根运行 `node Workflow/Project-Workbench/server.cjs --check Project-turnbased-shoot`。
- 在任务的「具体内容」中查看或打开旧版任务。重做时选「创建下一版本」，审核子任务的复用依据后保存。美术候选、预览和审阅都在美术任务详情中。
- [现行 GDD](turnbased-shoot-gdd.md)维护设计与系统框架。开工先读「设计总览」，有具体任务时查相关章节。
- [项目记忆](turnbased-shoot-memory.md)保存决定、取舍和验证记录。开工先读最近一条有实质内容的记录，再按任务检索主题。编排或调整任务时，查[工作台怎么列任务和排下一步](turnbased-shoot-memory.md#工作台怎么列任务和排下一步)。
- 通用协作规则由 Codex 加载的 AGENTS.md 提供。跨电脑可从 [codex-setup 的规则编辑源](../../codex-setup/AGENTS.md)和其中的安装说明恢复。

## 试玩入口

当前接续（2026-12-26）为反制版 counter，主包与自定义场均默认选中。初始生命3／3、上限12、攻击1。普通战无装备，三次宝箱二选一、前两Boss固定攻击+1、每层商店限购一件装备，共24房。Boss生命36／26／54，第二Boss召唤物2血、同时最多两名。整局平衡与C阶段体验仍待用户验收，详见[本轮记忆](turnbased-shoot-memory.md#2026-12-26)。

射速与移速只在相应普通动作推进敌方后抽取下回合次数，免费次数先用，改做其他动作会放弃。淡黄场表示下一枪免费，淡蓝场表示下一步免费，白场为子弹时间。三种入场扩散240毫秒并锁战斗输入，头顶显著提示额外次数。白框与原尺寸、居中、60%不透明度的流动箭头位于角色及覆盖层上方。

所有来源的额外移动均能招架和精准闪避，白色时间内可以衔接不同攻击。每道锁定攻击、每颗飞弹及地刺同一次预警只奖励一次，已领奖威胁去白框、保留危险格。免费招架消耗对应免费行动，其他敌人不行动。已有飞弹与怪物同阶段，按发射者排序，死亡发射者的弹在末尾推进。边界格已改成不可破坏设施造型。

主包53件道具、自定义场55件，多发与附加伤害随攻击力成长，普通怪使用红心加数字，Boss仅独立血条。顶部四项核心属性与右侧双速度分组、Boss模型、灵体弹穿箱同时伤箱，以及独立休息／准备均已接入。旧投放审计见[道具复核](单步反制版-道具强度与投放复核.md)，当前参数以GDD和配置为准。

核心专项为 counter-step、counter-speed、counter-extra-reactions、counter-entry-cue、counter-time-effect、counter-boss-learning、counter-economy、counter-framework、counter-control、counter-recovery-terrain 及 item-description-layout.browser.cjs，全部纳入 tests/verify.cjs。分享作品集和公开站不随本地双包自动更新。

历史正式版的冻结试玩与工程恢复见[可恢复版本](version-backups.md)。新版本制作前的“黄格打断红格闪避版”已于 2026-11-22 完整备份。自定义场持续维护最新版本，旧版和新版均从其版本菜单直接试玩，不调用备份；后续新增版本须保留“黄格打断红格闪避版”的规则与配置，正式版回切不回退自定义场。

| 入口 | 用途 |
|---|---|
| [主试玩包](../turnbased-shoot-demo-pack.html) | 默认最新单步反制版，可切换限时激战版、原即时版与旧单步版 |
| [自定义战斗场](../custom-arena.html) | 摆放怪物、道具、地形、补给、起点和无限生命木桩，R 恢复原布置 |

两个入口打开后均默认选择最新的「单步反制版」（counter），直接开始即可；旧玩法仍可从菜单选择。主包清场后按 G 或走上梯子进入下一房间，自定义场沿用自由布置并可逐只选怪物等级。规则见 [GDD 单步反制版](turnbased-shoot-gdd.md#单步反制版counter2026-12-20)。反制为 counter-step.js，怪物为 counter-v5.js，波次为 counter-waves.js，道具为 counter-items.js，百分比速度与头顶次数为 counter-speed.js，格子反馈为 presentation/counter-effects.js。配置为 Configs/counter-v5.json 与 counter-items.json，专项为 tests/counter-step、counter-items、counter-speed.browser.cjs，均纳入完整回归。

“限时激战版”（onslaught）作为可选对照玩法保留，默认6发自动回弹手枪、按次移动与发射无间隔限制，未满弹时基础每0.5秒恢复1发。射击不扣时、击杀续时，20Combo双倍伤害。配置在 `Configs/timed-onslaught.json`，独立模块为 `src/combat/timed-onslaught.js`。自定义场玩法菜单可选择此版，并开关连续补怪、设置总量1～200；关闭补怪可专测摆放敌人和木桩。原“即时走格版”（realtime）和旧“黄格打断红格闪避版”（interrupt）都保留；原即时版仍可选择四种枪，R换弹，重试用侧栏按钮；旧单步R仍重试。共享怪物招式参数在 `Configs/realtime-grid.json` 的enemyBehaviors，血量在 `Configs/realtime-encounters.json`，原25房配置在 `Configs/realtime-run.json`。现行规则见GDD的“限时激战版规则”，原即时／单步章节仅用于对应对照玩法。

两个 HTML 都在项目根目录，可独立双击运行。未指定入口时，游戏改动默认面向主试玩包。旧 MP/AP 回归场和子弹时间机制原型可从[历史归档](../history/README.md)打开。

对外分享与在线更新见[分享记录](../../分享试玩/2026-12-08/README.md)。离线交付统一为[作品集.html](../../分享试玩/2026-12-08/作品集.html)，内嵌三款游戏；分享目录的单游戏重复副本已按用户确认删除。在线适配直接读取本项目主试玩包，仍按独立Sites流程发布。2026-12-22网站版本5已验证源包哈希、反制版启动及键盘移动；之后的单文件作品集已通过断网检查，具体源包哈希与验证边界见分享记录及tools/单文件离线验证.json。后续本地改动不自动更新线上版本。

2026-12-09子弹时间反馈：精准闪避触发时播放专属清脆音与低频冲击音，角色亮边约0.06秒、青白残影约0.35秒（前0.1秒保持亮度，再渐隐）；原冻结贴图在攻击表现结束后改为从闪避落点约0.12秒铺开，角色反馈绘制于冻结覆盖层之上；入场增加更鲜明的青白扩散波前并增强短暂色彩对比，常驻覆盖强度保持。专属音效两层增益分别为0.20／0.24，较首版约提高4dB。期间继续接受移动与射击，不增加输入停顿，不改变子弹时间长度、伤害或回弹规则。新增亮边、残影及入场动画按游戏时钟计时，设置暂停时停止，重开清理，音效遵守静音。 专项为tests/precise-dodge-feedback.browser.cjs。

2026-12-09战斗调整：普通黄招与可打断黄招随充能从浅黄过渡到高饱和金橙色，最后0.3秒增强填充、加粗原位格框；保留进度填充，不播放闪烁或扩散；怪物移动落点预告采用同样表现。Esc打开设置并暂停战斗、倒计时、回弹及Combo，再按Esc或选择返回游戏继续。限时版及原即时版红招统一充能1秒，红格随进度由浅到深，最后0.3秒同步红色扩散闪烁，仅这段时间闪避可触发子弹时间。限时版新增只有黄招的小移动射手，与小史莱姆均为开局一枪怪；普通场两者交替、每4只穿插1只普通怪，保留48／64／80总量。Boss主体先生成，再补入最多16／20／24只交替一枪怪；Boss房无倒计时，Boss死亡即停止补怪并取消未生成预告及延迟召唤，已生成小怪清完后结算。专项为tests/timed-boss-room.browser.cjs。比例和数量是本次首测配置，入口为timed-onslaught.json的stream。新专项为tests/timed-mixed-red.browser.cjs。

限时激战首测三大层18场战斗，每场后随机整顿事件；普通场初始20秒，战斗20秒后返时效率用60秒线性降到0；Boss房无倒计时及返时。普通层总量48／64／80，开场预告1怪，随后按上述一枪怪与普通怪规则逐只补入：场上少于3只时每0.75秒1只，3只及以上每1.5秒1只，按当前存活数动态变速。普通场9×7、Boss13×7，原15普通战斗与3Boss的学习顺序保留。新版专项 `tests/timed-onslaught.browser.cjs` 覆盖默认入口与切换、连续补入、有限总量清层、18场普通房超时／Boss击杀推进及事件、Combo、返时、冻结与重试隔离。原即时版25房及其专项保留，通过 `?rules=realtime` 显式选择。

当前限时版耐久与节奏：开局2攻击力、无道具与Combo下，固定射手／移动射手／近战者／大史莱姆主体分别需10／12／15／20发，小移动射手与小史莱姆均需1发；攻击成长及Combo仍可缩短发数。正式Boss生命为跳跃巨兽Ⅰ180、飞行巨兽320、跳跃巨兽Ⅲ500，中间型号Ⅱ260；旧模式恢复原生命值。射击不扣时，普通场普通／重型／小体击杀返时0.4／0.6／0.15秒，仍受压力衰减影响；Boss房不返时。结算后隐藏倒计时并开放试射，继续按储弹及回弹规则运行。`tests/timed-balance.browser.cjs` 验证实际发数、分裂继承、人数变速、逐只轮换、Boss出生生命与模式恢复、超时试射及金币离场保护。

2026-12-08限时版储弹调整：默认枪最多6发，发射无间隔限制，未满时每0.5秒恢复1发；射击不重置恢复进度，满弹不积攒进度。原onslaught_fire_rate改为“回弹速度+”，每件+0.5发/秒恢复速度，子弹时间中恢复速度翻倍（基础0.25秒/发），两项经用户明确确认。角色显示6格弹药及独立恢复条，属性栏显示回弹速度；正式换层保留余弹和进度，重开／自定义载入满弹。专项为 `tests/timed-ammo.browser.cjs`，原timed-fire-rate入口转调用该专项；覆盖同帧6发、空弹保护、恢复边界、满弹封顶、道具池与叠加、子弹时间跨界、战后回弹、实际绘制和模式隔离。

2026-12-07限时版射速调整：取消射击扣时，基础射速2发/秒、间隔0.5秒；仍按次射击。新增独立普通品质道具onslaught_fire_rate（射速+），每件+0.5发/秒，可叠加并进入普通掉落及战后事件候选。属性栏显示射速，角色恢复循环充能条；子弹时间保留间隔减半。`tests/timed-fire-rate.browser.cjs`覆盖双包的真实间隔、无射击扣时、道具抽取与叠加、途中升级、冻结衔接、HUD、换房保留和重开／旧模式隔离。原有命中Combo规则保留。

2026-12-07限时版大跳调整：跳跃巨兽红色大跳为抖动0.5秒、消失0.5秒、红格充能0.6秒、落地0.1秒、恢复0.5秒，常规共约2.2秒。删除虚线预告，在红格充能开始时锁定原12格攻击范围，此后不跟随玩家。充能不提前播放位移，恢复从落地动画结束起计满。独立参数在timed-onslaught.json的jumperSlam；`tests/timed-jumper.browser.cjs`覆盖两个实际包的阶段时间、锁定、外围判伤、原地落地、冻结及旧玩法隔离。

2026-12-06限时版反馈调整：默认手枪改为按次射击，键盘长按与手柄保持方向均不连发，仍无冷却。普通怪／Boss金币停地1秒后飞回，到达再入账，战后事件等待金币收完。商店基础价改为40／75／120并按品质上浮。倒计时整条位于房间上方，金币固定属性右侧，2Combo起才显示右侧数字与独立倒退条。新增回归为 `tests/timed-feedback.browser.cjs`，覆盖真实键盘／手柄输入、Boss金币、商店价格、UI位置和760／390窄屏稳定。

2026-12-05原即时版对照：三类攻击用attackMode区分normal-yellow／red／break-yellow。固定射手同行列5格、对角ceil(5×0.7)=4格，移动射手黄招改3格近战，近战者及史莱姆普通黄招不可打断。大史莱姆新增满血复制强招（2秒／6点，首测同场上限4只）。跳跃巨兽抛射改连续4次跟随玩家的3×3黄色强招，每次最后0.5秒锁定；首轮3秒／10点，后续1秒／4点。飞行巨兽每次对角1格匀速移动，射击为无需玩家入射程的红招；召唤期间继续移动，按预计终点反推3个空格，召3只移动射手，召唤上限6只且需3个空名额。召唤3秒／12点。全部强招使用已实现的连续黄色粗打断条，破条硬直2秒／1.5倍易伤。参数与权重在realtime-grid.json的enemyBehaviors，实现为realtime-enemy-actions.js，旧版隔离保留。回归入口 `npm --prefix tools test` 含11组即时专项，最近两组为realtime-enemy-actions与realtime-feedback-fixes。两类黄招取消扩散特效；怪物可与地面资源同格；子弹时间禁止重新规划或提前执行其他红招；普通房每清2间额外给1件属性道具，15间共额外7件，原掉落规则保持。跳跃Boss红色砸地经旧版对照仍为原落点与12格范围。经济、波次总量及整局难度仍待用户体验验收，阶段仍为C。

自定义场侧栏「Boss 试玩」可直接选择跳跃巨兽、飞行巨兽，也可切换七个机制原型，选中即开始，R 重试本场，选「自由布置」返回原布局。正式两类 Boss 共用 `src/combat/single-step-bosses.js`，条件和权重在 `Configs/single-step-enemies.json` 的 `bosses` 中；入口与原型实现位于 `src/playtest/custom-arena-bosses.js`，由 sandbox 构建接入。

## 工程入口与项目约定

- 从项目根目录运行 `npm --prefix tools run build` 生成两个日常试玩包，再运行 `npm --prefix tools test` 执行回归。旧机制测试用的 HTML 由回归脚本从现有源码构建到临时目录，结束后清理。安装依赖用 `npm --prefix tools ci`。
- 默认构建开启黄招打断和红招子弹时间，主包独立启用完整恢复回合。`npm --prefix tools run build -- --arena-only` 只更新自定义场；`--no-attack-rewards` 可生成关闭两种增益的主包对照版本，恢复间隔继续保留。
- 单步 HUD 的回合数、属性值、资源数量和状态文字使用固定尺寸的显示区域。新增会变化的内容时，在浏览器回归中覆盖文本变化和数字跨位数，确认同一视口下棋盘、小地图和 HUD 各区的位置与尺寸保持稳定。
- [地图编辑器](../turnbased-shoot-map-viewer.html)用于编辑房间模板和预览楼层生成，纳入项目回归检查。
- 修改 [源码模板](../src/game.html)、[模块清单](../src/modules.cjs)、对应源码、配置或素材。构建入口为 [assemble-game.cjs](../tools/assemble-game.cjs) 与 [inline-resources.cjs](../tools/inline-resources.cjs)。日常验证不生成 PNG 预览。源素材保存在 `Assets/`。
- `src/runtime/` 管启动、主循环和刷怪组装，`src/world/` 管地形、房间与楼层，`src/combat/` 管行动、伤害、怪物与武器，`src/items/` 和 `src/data/` 管道具、资源和配置接入，`src/state/` 管快照与恢复，`src/presentation/` 管绘制与表现，`src/input/` 管输入，`src/playtest/` 管开发测试入口。
- 主包与自定义场共用单步调度、武器和表现。普通敌人与小队见 [单步敌人配置](../Configs/single-step-enemies.json)。主包和自定义场使用 `item-db.json` 的 `singleStepItems`，反制版另由 `counter-items.json` 覆盖并独立还原目录，旧回溯包使用 `items`。规则与数值从对应源码和配置核对。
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
