# 安装（dsh-crypto-pet）

> 返回 [README](README.md)

本插件是 [dsh-pet](https://github.com/PC2005-cloud/dsh-pet) 的二次开发版，安装方式与上游一致，只是包名、bundle id、路由与数据目录都换成了 `dsh-crypto-pet`。装完**重开 DSH**（`dsh web` 用户则重启 `dsh web`）才生效——运行中的进程持有内存里的旧插件。

> **当前版本尚未发布到公共 npm。** 因此插件管理里直接搜索 `dsh-crypto-pet`、或执行 `dsh plugin ... add dsh-crypto-pet` 会 404；请先按[方式三](#方式三从源码安装当前推荐)从源码安装。发布 npm 后，方式一/二才可用。

宠物在桌面端默认落在界面右上角；网页端未打开「加密宠物」页时按配置位置显示，打开该页后固定在左侧栏底部。

## 前置要求

命令行安装需要 Node.js（≥ 22.12）与 DSH 启动器；桌面应用通常自带 CLI 与运行时，可跳过本节；从源码构建仍需 Node/npm。

```sh
# ① 前置要求：Node.js ≥ 22.12（package.json 的 engines 要求）
node -v

# ② 安装 DSH 启动器与 pnpm（已装可跳过；装完请重新打开终端）
npm install -g @deepseek-ai/dsh pnpm
dsh --version   # 验证 dsh 命令可用
```

## 方式一：应用内「插件管理」（桌面应用，需已发布 npm）

> 当前尚未发布 npm，此方式暂不可用；发布后，在「插件管理」安装框里填 `dsh-crypto-pet` 即可，不用开终端。

## 方式二：命令行按包名安装（`dsh web` 与桌面应用，需已发布 npm）

> 当前尚未发布 npm，此方式暂不可用；请直接看方式三。

`--profile <profile>` 指定装进哪个 profile，按你在用的界面填：

| 你在用的界面            | `--profile` 的值 |
| ----------------------- | ---------------- |
| `dsh web`（浏览器）     | `web`            |
| 桌面应用（Electron 版） | `desktop`        |

```sh
# dsh web
dsh plugin --profile web add dsh-crypto-pet

# 桌面应用（Electron 版）
dsh plugin --profile desktop add dsh-crypto-pet
```

> **兼容性**：本插件已在 dsh **`0.2.3-alpha.4`**、**`0.2.2-rc.5`** 下测试（`dsh --version` 可查看你的版本）。其他版本如遇问题欢迎反馈。

## 方式三：从源码安装（当前推荐）

`lib/` 是构建产物、不入库，clone 后需要先构建再安装：

```sh
# ① clone 本仓库，进入仓库根（插件包就是仓库根，没有子目录）
git clone https://github.com/tylerztl/dsh-crypto-pet.git
cd dsh-crypto-pet

# ② 安装依赖
npm install

# ③ 完整构建（tsdown → lib + 桌面共享核 + 类型声明）
npm run build       # 克隆后必须手动跑一次

# ④ 安装到 DSH（file: 指向本仓库根；--profile 填实际在用的那个）
dsh plugin --profile web add file:$PWD

# Windows PowerShell 用绝对路径（$PWD 不是字符串）
dsh plugin --profile web add "file:$((Get-Location).Path)"
```

> 构建脚本会一并收敛 `package.json` 的 `files` 发布清单；直接 `tsdown` 会缺桌面运行时与类型声明。

## 装完会看到什么

- **浏览器端**：打开「加密宠物」页时，宠物固定在左侧栏底部；其他页面按配置位置显示。也能在设置页改大小、位置与显示方式。
- **桌面端**：勾选桌面显示后，宠物住进一个透明置顶小窗（Electron），支持多屏、拖拽甩抛与托盘开关。
- **Electron 运行时**：按平台自动探测/下载（`electron.exe` / `Electron.app` / linux 单文件），无需手动安装；首次下载约 115 MB。
- **无桌面环境**：Linux 上检测不到 `DISPLAY` / `WAYLAND_DISPLAY` 时自动跳过桌面窗口，仅日志告警，浏览器 overlay 不受影响。
- **Safari**：不认 webm alpha（透明会变黑底）。macOS 用 HEVC-with-Alpha 的 `.mov`，从上游素材包 <https://github.com/PC2005-cloud/dsh-pet/releases/tag/assets-mov> 下载后放进 `~/.dsh/dsh-crypto-pet/main-animation/mov/` 即可（文件名与 webm 一一对应）。Chromium 与 Firefox 直接可用。

## 数据、日志与配置

| 内容                        | 位置                                      |
| --------------------------- | ----------------------------------------- |
| 用户主配置（JSONC，可编辑） | `~/.dsh/dsh-crypto-pet/main-config.jsonc` |
| 日志                        | `~/.dsh/dsh-crypto-pet/logs.txt`          |
| Electron 运行时             | `~/.dsh/electron/`                        |

环境变量统一使用 `DSH_CRYPTO_PET_` 前缀（如 `DSH_CRYPTO_PET_CONFIG_URL`、`DSH_CRYPTO_PET_ELECTRON_PATH`）；未设置时按内置默认值探测。

> 本插件与上游 dsh-pet 的命名空间互不冲突，可以同时安装；但两者各用各的数据目录，配置与记忆不共享。从上游迁移时，可把 `~/.dsh/dsh-pet/main-config.jsonc` 复制到 `~/.dsh/dsh-crypto-pet/main-config.jsonc`，再按本插件的单宠物 schema 检查；不保证多宠物配置可直接复用。

## 升级与卸载

```sh
# 升级（npm 发布后；显式指定版本，避免本地缓存命中旧版）
dsh plugin --profile web add dsh-crypto-pet@<版本>

# 源码安装的升级：拉取后重新构建，再重装本地路径
git pull && npm install && npm run build
dsh plugin --profile web remove dsh-crypto-pet
dsh plugin --profile web add file:$PWD

# 卸载（源码安装同样按包名移除）
dsh plugin --profile web remove dsh-crypto-pet
```

桌面应用也可以在「插件管理」页里升级与移除。

卸载不会删除 `~/.dsh/dsh-crypto-pet/` 下的配置与日志；需要彻底清理时手动删掉该目录。
