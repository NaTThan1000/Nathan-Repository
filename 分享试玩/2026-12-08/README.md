# 游戏分享与发布记录

2026-12-08建立，2026-12-09完成原两款游戏收尾，2026-12-13新增《守塔人》。各游戏的单HTML可独立双击运行，发给其他人时不需要源工程。公开网址不会包含本地硬盘路径。

当前《守塔人》交付方式：用户反馈Sites网址在国内需要代理，且没有其他云平台账号或自有域名，最后接受直接发送HTML。优先转发[守塔人-试玩版.html](../../BeaconMan/release/守塔人-试玩版.html)或[离线试玩包.zip](../../BeaconMan/release/守塔人-离线试玩包.zip)，对方下载到电脑后用Chrome／Edge打开即可断网试玩。未完成国内在线迁移，也未注册账号或开通付费服务。下表Sites网址保留为已发布记录，不作为国内免代理入口。

| 游戏 | 单文件 | 公开试玩 |
|---|---|---|
| 守塔人 | [守塔人-试玩版.html](../../BeaconMan/release/守塔人-试玩版.html) | [守塔人试玩](https://playroom-grid-cards-1208.ruddygala16.chatgpt.site/beaconman/) |
| 走格射击 | [Turnbased-Shoot.html](Turnbased-Shoot.html) | [最新版](https://playroom-grid-cards-1208.ruddygala16.chatgpt.site/shoot/?build=20261208-3) |
| 塔罗对决 | [Tarot-Battle.html](Tarot-Battle.html) | [塔罗试玩](https://playroom-grid-cards-1208.ruddygala16.chatgpt.site/tarot/) |

试玩站主页：https://playroom-grid-cards-1208.ruddygala16.chatgpt.site/

## 来源与校验

- 走格射击来自Project-turnbased-shoot/turnbased-shoot-demo-pack.html，当前默认限时激战版：6发储弹、每次按键发射1发、无发射间隔、未满每0.5秒回1发；子弹时间回弹翻倍，“回弹速度+”每件+0.5发/秒。
- 塔罗来自tarot-battle-project/tarot-battle.html，本次未修改游戏代码。
- 两份分享文件此前均完成本地离线启动检查。daily end复核以下SHA-256与各自源文件一致。

```text
Turnbased-Shoot.html  baaed6439fc6e61c456a06da3db70aaeaa46e485f21697e0cf3f90cdf203a841
Tarot-Battle.html     a44fe8cc19939a6e23f36a37a29987d2f1453832d14eac584d25d7f4d5a74c48
```

## 网站发布与后续更新

用户已明确授权独立Sites仓库的提交、推送及公开访问。该仓库位于本目录website，单独维护Git历史；父仓库只保存分享HTML及本记录，不把独立仓库作为子模块纳入。

- Site项目：appgprj_6b18226c467081919ee29faa394429e8。
- 发布目录：website/dist；首页index.html，游戏分别在shoot/与tarot/。
- 2026年12月13日新增守塔人入口beaconman/，原shoot/与tarot/文件保持不变。适配入口为../../BeaconMan/tools/prepare-website.cjs，输出至website/dist/beaconman；原始单HTML仍在BeaconMan/release/守塔人-试玩版.html。
- 走格射击网站适配入口：website/prepare-shoot.cjs。读取本目录Turnbased-Shoot.html，将脚本与内嵌图片拆为外部资源、生成哈希文件名并增加加载保护。它保持游戏规则，单文件分享副本仍可离线使用。
- 后续更新先构建并验证原项目，再更新分享副本；运行适配脚本、检查网站资源，按Sites流程提交、上传与部署，最后验证线上开始及实际输入。复制文件或源提交完成不等于部署完成。
- 本目录site-deploy*.tar.gz、线上检查/及最初的“游戏试玩站-上传包.zip”保留为本地历史／排查材料；旧zip不代表修复版3，勿作为最新网站包交付。部署凭证不保存在本文或代码中。

## 发布历史（由新到旧）

### 2026-12-13：新增《守塔人》公开试玩

沿用此前已授权的独立Sites仓库和公开访问设置，无需Netlify。首页新增守塔人入口，游戏地址为https://playroom-grid-cards-1208.ruddygala16.chatgpt.site/beaconman/ 。将脚本、样式、背景图拆为哈希资源，保持原有执行顺序；完整单HTML作为文本资源保留，编辑器导出时按需获取，仍能导出可离线运行的HTML。当前已包含海浪／海鸥、操作音效和“新主人”文案。

- 网站源提交：5594adf504e215188275c5c26069327016bbe380。
- 版本：appgprj_6b18226c467081919ee29faa394429e8~appgver_e38757cdcc3c8191bcc37c1cee90a919。
- 部署：appgdep_6b1e459c9bac819198333bda9f318710，返回succeeded，原站点public访问设置保留。
- 游戏源SHA-256：757d5315dbc1bb0abfbd6b8e1e6396ebbbea73c515bc0857c79ba100157b4ea6，网站保存的完整离线源与当前试玩HTML逐字一致。
- 构建检查15段脚本、两份样式、一张背景图，网页入口10827字节，站点原有两款游戏文件无差异，发布仓库工作区干净。
- 验证限制：本地预览HTTP超时，线上浏览器连接超时，匿名命令行请求返回Cloudflare 403拦截；未完成线上实际启动、工作及声音验证。平台发布成功不等同于实玩验证通过。

发布包site-deploy-beaconman-20261213.tar.gz保留。详细状态见../../BeaconMan/tests/website-release-audit.json。

### 2026-12-09：修复版3

用户报告走格射击版本不对、开始无响应。原分享源已含最新版机制，线上大包未正常初始化。拆脚本后仍失败，继续提取图片使游戏脚本缩至747312字节后，线上成功初始化；具体浏览器根因尚未定位到CSP等单一原因。

- 网站源提交：042d23a606191c748e5254dad69422321d67216f。
- 版本：appgprj_6b18226c467081919ee29faa394429e8~appgver_476c41b93da08191b38a4fbe350b434e。
- 部署：appgdep_6b182b9488cc81918cfa31da4e7e5000，返回succeeded。
- 线上已确认：玩法选项onslaught、6发回弹文案、game-build标记ammo6-recovery-20261208、开始按钮已启用。
- 待复验：点开始后的完整开局、移动、射击和回弹。最后一轮输入验证结果未完整取得，随后浏览器连接超时。塔罗未完成线上实际对局验证。

### 2026-12-08至09：首次发布及修复版2

- 首次源提交7695c1bdaf388303a5b48e512649c9704c39414b：将单文件复制进静态站并公开发布。
- 修复版2源提交9cfe38d680df6686dbe3a8115bd5da88f9ecc567：拆出游戏脚本，仍未解决线上初始化；被修复版3替代。
