# 游戏分享与发布记录

2026-12-08打包，2026-12-09收尾。两个HTML可独立双击运行，发给其他人时不需要源工程。公开网址不会包含本地硬盘路径。

| 游戏 | 单文件 | 公开试玩 |
|---|---|---|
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
- 走格射击网站适配入口：website/prepare-shoot.cjs。读取本目录Turnbased-Shoot.html，将脚本与内嵌图片拆为外部资源、生成哈希文件名并增加加载保护。它保持游戏规则，单文件分享副本仍可离线使用。
- 后续更新先构建并验证原项目，再更新分享副本；运行适配脚本、检查网站资源，按Sites流程提交、上传与部署，最后验证线上开始及实际输入。复制文件或源提交完成不等于部署完成。
- 本目录site-deploy*.tar.gz、线上检查/及最初的“游戏试玩站-上传包.zip”保留为本地历史／排查材料；旧zip不代表修复版3，勿作为最新网站包交付。部署凭证不保存在本文或代码中。

## 发布历史（由新到旧）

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
