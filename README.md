# dsh-crypto-pet 🐾

一个住在 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 里的桌宠：一百余段透明动画，能上桌面，会碎碎念、陪你聊天。

> **本仓库是 [dsh-pet](https://github.com/PC2005-cloud/dsh-pet) 的二次开发项目。**
> 代码、素材与设计来自上游 dsh-pet（作者 PC2005-cloud，MIT）；本仓库把包名、bundle id、路由、数据目录与全部运行标识改为 `dsh-crypto-pet`，并在上游基线上独立演进。
> 上游与授权说明见 [NOTICE.md](https://github.com/tylerztl/dsh-crypto-pet/blob/main/NOTICE.md)；按上游二创约定，公开渠道请同时保留上游地址：<https://github.com/PC2005-cloud/dsh-pet>。

## 安装

当前版本尚未发布到公共 npm，请先从源码安装：

```sh
git clone https://github.com/tylerztl/dsh-crypto-pet.git
cd dsh-crypto-pet
npm install
npm run build
dsh plugin --profile web add file:$PWD   # 桌面应用把 web 换成 desktop
```

装完**重开 DSH**（`dsh web` 用户则重启 `dsh web`）才生效——运行中的进程持有内存里的旧插件。桌面端宠物默认落在界面右上角；网页端打开「加密宠物」页时固定在左侧栏底部。

npm 发布后也可直接 `dsh plugin --profile web add dsh-crypto-pet`。完整说明（Electron 首次下载、数据目录与升级）见 **[INSTALL.md](https://github.com/tylerztl/dsh-crypto-pet/blob/main/INSTALL.md)**。

## 当前状态

本仓库当前版本 **0.1.0**，基于上游 **dsh-pet v0.4.13** 演进；宠物本体与动画沿用上游，包身份、交互、消息页与加密主题能力已在本仓库独立修改（见 [与上游的差异](#与上游的差异)）。

## 插件功能

只做桌宠本身，不碰 DSH 内核。

- **100+ 段动画资产**：待机、走动漫游、玩耍、工作、对话等全部表现都由视频动画驱动，按权重首尾相接。
- **两种运行形态**：DSH web 的浏览器 overlay、DSH 桌面应用的透明置顶窗（同一份插件，不需要独立进程）。
- **交互与物理**：点击回应、拖拽甩抛、双击弹弓、宠物互撞，同一套物理与 Q 弹挤压手感，参数可调。
- **手机与触屏**：触屏拖拽甩抛；倾斜手机改变重力、摇一摇甩宠物、碰撞震动（可分别关闭）。
- **碎碎念与对话**：按周期自动说一句，也能随时聊；记忆持久化、可配图、可念出来。
- **语音（说与听）**：对话与手动碎碎念可朗读，音色、音量与总开关可配；按住话筒说一句转成文字。
- **睡觉**：右键让它睡下，点一下或右键「起来」叫醒；睡着时完全安静，还会按周期说梦话。
- **右键菜单**：换动画、开聊、回到原位、打开 DSH / 网站、重载配置。
- **告警通知**：第三方插件通过 `POST /notify` 投递，宠物头顶出现未读角标、按级别播动画并弹气泡；左栏「加密宠物」是唯一的告警与控制 UI——页内分「对话 / 消息 / 互动 / 设置」四块：消息按分类展示历史、支持全部已读与清空；对话是带宠物 logo 的简洁输入框；设置里是宠物控制与完整配置。右键菜单只保留「打开网站」与「回到初始位置」——「打开网站」会直接切到该页。
- **其他**：点击音效、系统托盘与每只宠物的显示位置。

配置（大小 / 位置 / 物理 / 模型 / 人设）见 **[docs/CONFIG.md](https://github.com/tylerztl/dsh-crypto-pet/blob/main/docs/CONFIG.md)**，能力详解见 **[docs/FEATURES.md](https://github.com/tylerztl/dsh-crypto-pet/blob/main/docs/FEATURES.md)**。

## 对外接口（供其他插件调用）

- **HTTP**：挂在 DSH 自己的 Web 服务上，前缀 `/dsh-crypto-pet`，只监听本机。动作类接口只回 `{ok}`，数据统一从 `GET /state` 读。
- **Cordis 服务**：客户端半侧在 DSH web 页面内注册，同页客户端插件用 `ctx.get('cryptoPetApi')` 直接取。

相关文档：

- [docs/API.md](https://github.com/tylerztl/dsh-crypto-pet/blob/main/docs/API.md) —— HTTP 接口一览
- [docs/openapi.yaml](https://github.com/tylerztl/dsh-crypto-pet/blob/main/docs/openapi.yaml) —— 完整契约（OpenAPI 3.1）
- [docs/CORDIS-API.md](https://github.com/tylerztl/dsh-crypto-pet/blob/main/docs/CORDIS-API.md) —— Cordis 服务一览
- [docs/CORDIS.md](https://github.com/tylerztl/dsh-crypto-pet/blob/main/docs/CORDIS.md) —— 对外 Cordis 服务完整契约

## 与上游的差异

| 项                 | 上游 dsh-pet                   | 本仓库 dsh-crypto-pet                            |
| ------------------ | ------------------------------ | ------------------------------------------------ |
| npm 包 / bundle id | `dsh-pet`                      | `dsh-crypto-pet`                                 |
| HTTP 路由前缀      | 上游自有前缀                   | `/dsh-crypto-pet`                                |
| Cordis 服务名      | 上游自有服务名                 | `cryptoPetApi`                                   |
| 数据与日志目录     | `~/.dsh/dsh-pet`               | `~/.dsh/dsh-crypto-pet`                          |
| 环境变量前缀       | 上游自有前缀                   | `DSH_CRYPTO_PET_*`                               |
| Electron userData  | `dsh-pet-electron-helper`      | `dsh-crypto-pet-electron-helper`                 |
| 仓库内容           | 三件套：提示词 + 素材链 + 插件 | 只保留插件与文档（素材链、示例工具、看板已移除） |

两套命名空间互不冲突，因此可以和上游 `dsh-pet` 同时安装；但两者会各自维护配置，数据不共享。

## 开发

```sh
npm install        # 安装依赖
npm run build      # 完整构建：tsdown → lib、桌面共享核、类型声明、files 收敛
npm test
npm run typecheck && npm run lint && npm run format:check
```

克隆后必须手动跑一次 `npm run build`；`lib/` 是构建产物，不入库。宿主半侧的改动需要重启 DSH 才生效，浏览器半侧刷新页面即可。

## 许可与署名

- **代码**：MIT，见 [LICENSE](https://github.com/tylerztl/dsh-crypto-pet/blob/main/LICENSE)。保留上游 PC2005-cloud 的版权声明，并新增本仓库修改的版权声明。
- **素材**（动画 / 字体 / 表情包 / 音效 / 图标）：沿用上游授权，**禁止商用**；角色形象授权为 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans)（署名 · 非商业 · 相同方式共享）。
- **二创约定**：按上游要求，公开渠道必须保留原作者地址 <https://github.com/PC2005-cloud/dsh-pet>。
- **形象出处**：社区二创的 DeepSeek「大肥鱼」（鲸鱼娘），非 DeepSeek 官方形象；原型「溟月」出自 B 站 [@上善无形](https://space.bilibili.com/4456176)，DeepSeek 版设计出自 B 站 [@ZipZipPipe](https://space.bilibili.com/4168597)。
- **不隶属声明**：本项目为社区作品，与 DeepSeek、上游作者均无隶属或背书关系。

完整归属与授权说明见 **[NOTICE.md](https://github.com/tylerztl/dsh-crypto-pet/blob/main/NOTICE.md)**。

## 反馈

欢迎在本仓库 [提交 issue](https://github.com/tylerztl/dsh-crypto-pet/issues)。报 bug 时请带上：插件版本、`dsh` 版本、操作系统、复现步骤（有日志或截图更好）。上游行为相关的问题也可以直接反馈给上游项目。
