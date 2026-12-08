# 归属与许可（NOTICE）

`dsh-crypto-pet` 是 `dsh-pet` 的**二次开发（衍生）项目**。本文件说明来源、改动范围与授权，供使用、分发与再次二创时查阅。

## 上游项目

| 项       | 内容                                      |
| -------- | ----------------------------------------- |
| 项目     | dsh-pet                                   |
| 作者     | PC2005-cloud                              |
| 仓库     | <https://github.com/PC2005-cloud/dsh-pet> |
| 许可证   | MIT（代码）                               |
| 基线版本 | v0.4.13（上游 commit `4348e07`）          |

## 本仓库

| 项     | 内容                                                 |
| ------ | ---------------------------------------------------- |
| 项目   | dsh-crypto-pet                                       |
| 仓库   | <https://github.com/tylerztl/dsh-crypto-pet>         |
| npm 包 | `dsh-crypto-pet`                                     |
| 许可证 | MIT（代码，见 [LICENSE](LICENSE)）；素材沿用上游授权 |

## 改动范围（相对上游 v0.4.13）

1. **包身份**：npm 包名与 bundle id 改为 `dsh-crypto-pet`；`cordis.patch.yml` 的 entry id 与包名一致。
2. **运行标识**：HTTP 路由前缀改为 `/dsh-crypto-pet`；Cordis 服务名改为 `cryptoPetApi`；数据与日志目录改为 `~/.dsh/dsh-crypto-pet`；环境变量前缀改为 `DSH_CRYPTO_PET_*`；独立模式 CLI 改为 `dsh-crypto-pet-standalone`；Electron userData 目录与 bridge scheme 同步改名。
3. **仓库结构**：仓库根即插件包（上游为 `dsh-pet/` 子目录）；移除素材生成链（提示词、视频、Python 脚本）、示例工具（API 调试页、cordis-probe、DPI 探针）、数据看板与相关 CI，只保留插件与文档。
4. **功能**：与上游 v0.4.13 一致；加密主题相关的独立演进在本仓库后续版本进行。

除以上改动外，源码、素材与默认配置均来自上游基线。

## 许可

### 代码

MIT。保留上游版权声明，并新增本仓库修改部分的版权声明，见 [LICENSE](LICENSE)。

### 素材

动画（`assets/webm`）、字体、表情包、点击音效、图标与角色参考图等素材沿用上游授权：

- 允许开源使用；**禁止商用**。
- 角色形象「大肥鱼」（鲸鱼娘）为社区二创的 DeepSeek 形象，**非 DeepSeek 官方形象**；授权为 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans)（署名 · 非商业 · 相同方式共享）。
- 形象原型「溟月」出自 B 站 [@上善无形](https://space.bilibili.com/4456176)，DeepSeek 版（女仆鲸鱼娘）设计出自 B 站 [@ZipZipPipe](https://space.bilibili.com/4168597)；授权声明原文见 <https://www.bilibili.com/opus/1247156596114456581>。
- 本仓库与 npm 包按**非商业方式**分发素材；如需商业使用，须另行取得形象权利人的授权。

### 上游二创约定

上游 README 的「二次创作（二创）约定」要求：基于本项目的衍生 / 改版 / 换皮作品，在 **GitHub 仓库、产品官网等公开渠道**上须附上原作者 GitHub 地址：

> <https://github.com/PC2005-cloud/dsh-pet>

本仓库在 [README](README.md)、本文件与插件描述中保留该署名，并注明衍生关系。

## 不隶属声明

本项目为社区作品，与 DeepSeek、上游作者 PC2005-cloud 均无隶属、赞助或背书关系。上游作者不对本仓库的改动负责。
