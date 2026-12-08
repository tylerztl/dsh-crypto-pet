# 安装（dsh-crypto-pet）

> 返回 [README](README.md)

本插件是 [dsh-pet](https://github.com/PC2005-cloud/dsh-pet) 的二次开发版，安装方式与上游一致，只是包名、bundle id、路由与数据目录都换成了 `dsh-crypto-pet`。装完**重开 DSH**（`dsh web` 用户则重启 `dsh web`）才生效——运行中的进程持有内存里的旧插件。宠物默认落在界面右上角。

## 前置要求

命令行安装需要 Node.js 与 DSH 启动器；桌面应用自带 CLI 与运行时，可跳过本节。

```sh
# ① 前置要求：确认 Node.js 已安装
node -v

# ② 安装 DSH 启动器与 pnpm（已装可跳过；装完请重新打开终端）
npm install -g @deepseek-ai/dsh pnpm
dsh --version   # 验证 dsh 命令可用
```

## 方式一：应用内「插件管理」（桌面应用）

打开应用内「插件管理」页，在安装框里填 `dsh-crypto-pet`，不用开终端。

## 方式二：命令行（`dsh web` 与桌面应用）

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

> **兼容性**：本插件在 dsh **`0.2.3-alpha.4`** 下开发并测试（`dsh --version` 可查看你的版本）。其他版本如遇问题欢迎反馈。

## 方式三：从源码安装（clone 本仓库后）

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
```

> 构建脚本会一并收敛 `package.json` 的 `files` 发布清单；直接 `tsdown` 会缺桌面运行时与类型声明。

## 装完会看到什么

- **浏览器端**：DSH Web 页面右上角出现宠物；也能在设置页改大小、位置与显示方式。
- **桌面端**：勾选桌面显示后，宠物住进一个透明置顶小窗（Electron），支持多屏、拖拽甩抛与托盘开关。
- **Electron 运行时**：按平台自动探测/下载（`electron.exe` / `Electron.app` / linux 单文件），无需手动安装；首次下载约 115 MB。
- **无桌面环境**：Linux 上检测不到 `DISPLAY` / `WAYLAND_DISPLAY` 时自动跳过桌面窗口，仅日志告警，浏览器 overlay 不受影响。
- **Safari**：不认 webm alpha（透明会变黑底）。macOS 用 HEVC-with-Alpha 的 `.mov`，从上游素材包 <https://github.com/PC2005-cloud/dsh-pet/releases/tag/assets-mov> 下载后放进 `~/.dsh/dsh-crypto-pet/main-animation/mov/` 即可（文件名与 webm 一一对应）。Chromium 与 Firefox 直接可用。

## 数据、日志与配置

| 内容                        | 位置                                      |
| --------------------------- | ----------------------------------------- |
| 用户主配置（JSONC，可编辑） | `~/.dsh/dsh-crypto-pet/main-config.jsonc` |
| 日志                        | `~/.dsh/dsh-crypto-pet/logs.txt`          |
| 文件宠物（pet pack）        | `~/.dsh/dsh-crypto-pet/pet/`              |
| Electron 运行时             | `~/.dsh/electron/`                        |

环境变量统一使用 `DSH_CRYPTO_PET_` 前缀（如 `DSH_CRYPTO_PET_CONFIG_URL`、`DSH_CRYPTO_PET_ELECTRON_PATH`）；未设置时按内置默认值探测。

> 本插件与上游 dsh-pet 的命名空间互不冲突，可以同时安装；但两者各用各的数据目录，配置与记忆不共享。从上游迁移时，把 `~/.dsh/dsh-pet/main-config.jsonc` 复制到 `~/.dsh/dsh-crypto-pet/main-config.jsonc` 即可。

## 升级与卸载

```sh
# 升级（显式指定版本，避免本地缓存命中旧版）
dsh plugin --profile web add dsh-crypto-pet@<版本>

# 卸载
dsh plugin --profile web remove dsh-crypto-pet
```

桌面应用也可以在「插件管理」页里升级与移除。

卸载不会删除 `~/.dsh/dsh-crypto-pet/` 下的配置与日志；需要彻底清理时手动删掉该目录。
