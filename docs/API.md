# dsh-crypto-pet 对外 HTTP 接口一览

dsh-crypto-pet 的宿主半侧向 DSH 自己的 Web 服务注册了**一条前缀路由** `/dsh-crypto-pet`，浏览器端、
桌面端、设置页与第三方插件全都访问同一份实现。本文只做**功能预览**（接口名 + 一句话），
完整契约——参数、响应体、字段含义、错误码与示例——见同目录的 [`openapi.yaml`](openapi.yaml)。

- **基址**：`http://127.0.0.1:<port>/dsh-crypto-pet`，`<port>` 是 DSH Web 服务实际监听的端口
- **只监听 127.0.0.1，且没有鉴权**：任何能访问本机该端口的进程都能调用，请勿转发到公网

---

## 一、读状态

| 接口                                  | 功能                                               |
| ------------------------------------- | -------------------------------------------------- |
| `GET /dsh-crypto-pet/state`           | **轮询唯一数据源**：所有状态位都在这里，支持长轮询 |
| `GET /dsh-crypto-pet/config`          | 读合并后的成品配置（内置默认 + 用户层）            |
| `GET /dsh-crypto-pet/config/defaults` | 读**内置默认**配置（不合并用户层）                 |
| `GET /dsh-crypto-pet/config/meta`     | 配置、日志与各类数据的落盘位置                     |
| `GET /dsh-crypto-pet/models`          | 可用服务商与模型清单（与 DSH 模型选择器同源）      |
| `GET /dsh-crypto-pet/chat?pet=`       | 读某只桌宠最近的对话记忆窗口                       |
| `GET /dsh-crypto-pet/pose?pet=`       | 读**桌面端**宠物的实况（位置 + 朝向）              |

## 二、占用锁

| 接口                                     | 功能                                 |
| ---------------------------------------- | ------------------------------------ |
| `POST /dsh-crypto-pet/lock?pet=`         | **占用锁**：联动演出期间独占这只宠物 |
| `POST /dsh-crypto-pet/lock/release?pet=` | **释放占用**（用户接管时由渲染端调） |

**锁占用期间，桌宠完全静止**：它自己不动、也不弹气泡——碎碎念这些全都让路。

标了「（需锁）」的接口，第三方调用时**必须带上 `?lock=<lockId>`**。锁就是给第三方用的：带上它，
才能保证这段时间归你控制，不被别的插件、也不被桌宠自己的事件打断。没带 → `lock-required`；
编号不对 → `lock-lost`（附 `cause`：过期 / 已释放 / 被用户抢走）。

两条边界：

- **没有锁时**：不传 `?lock=` 一切照旧；传了 `?lock=` 说明你以为自己还持有 → 回 `lock-lost`，
  `cause` 告诉你锁是怎么没的（过期 / 已释放 / 被用户抢走）；
- **用户优先**：用户拖一下宠物、或把它隐藏 / 关闭，锁会立刻被撤掉。`/whisper`、`/chat`
  是用户自己点的入口（右键菜单 / 斜杠命令），占用期间照常可用。

## 三、让它说话（气泡）

| 接口                                     | 功能                                                    |
| ---------------------------------------- | ------------------------------------------------------- |
| `POST /dsh-crypto-pet/whisper?pet=`      | 让桌宠**生成**一句碎碎念并写进气泡                      |
| `POST /dsh-crypto-pet/broadcast?pet=`    | **第三方投喂**（需锁）：把给定文本写进气泡              |
| `POST /dsh-crypto-pet/bubble/clear?pet=` | **清空气泡**（需锁）                                    |
| `POST /dsh-crypto-pet/chat?pet=`         | 对桌宠说一句话并生成回复，同时写入对话记忆              |
| `DELETE /dsh-crypto-pet/chat?pet=`       | **删除对话记忆**                                        |
| `GET /dsh-crypto-pet/chat/memory`        | 列出**已删宠物**残留的对话历史                          |
| `DELETE /dsh-crypto-pet/chat/memory`     | 清空这些残留历史                                        |
| `GET /dsh-crypto-pet/memory/providers`   | 记忆实现目录（配置项 `main.memoryProvider` 的取值来源） |
| `POST /dsh-crypto-pet/page-visible`      | 渲染端上报页面是否可见（**内部通道**）                  |

## 四、让它做动作

| 接口                                        | 功能                                    |
| ------------------------------------------- | --------------------------------------- |
| `POST /dsh-crypto-pet/anim?pet=`            | **点播动画**（需锁）                    |
| `GET /dsh-crypto-pet/playback/{id}`         | **播放回执**：查那次点播的真实状态      |
| `POST /dsh-crypto-pet/playback/{id}/report` | 渲染端上报播放状态（**内部通道**）      |
| `POST /dsh-crypto-pet/pose/report?pet=`     | 桌面渲染端上报实况（**内部通道**）      |
| `POST /dsh-crypto-pet/position?pet=`        | **位置控制**（需锁，不碰动画）          |
| `POST /dsh-crypto-pet/throw?pet=`           | **原生抛掷**（需锁）                    |
| `POST /dsh-crypto-pet/sleep?pet=`           | **让它睡下**（睡着期间拒绝打扰）        |
| `POST /dsh-crypto-pet/wake?pet=`            | **叫醒**（幂等）                        |
| `POST /dsh-crypto-pet/reveal`               | **把 DSH 窗口叫回前台**（**内部通道**） |

## 五、改配置与重载

| 接口                               | 功能                                             |
| ---------------------------------- | ------------------------------------------------ |
| `PUT /dsh-crypto-pet/config`       | 保存用户层配置（白名单重建，手写的精调字段保留） |
| `POST /dsh-crypto-pet/config`      | 用内置默认整份覆盖，即「恢复默认」               |
| `POST /dsh-crypto-pet/pet-display` | **改单只宠物的显示位置**                         |
| `POST /dsh-crypto-pet/reload`      | 重载桌面端（按最新配置重建窗口）                 |

## 六、第三方菜单项

| 接口                                           | 功能                                      |
| ---------------------------------------------- | ----------------------------------------- |
| `POST /dsh-crypto-pet/menu/item`               | **注册菜单项**（该 `owner` 的项整体覆盖） |
| `DELETE /dsh-crypto-pet/menu/item?owner=`      | **清除菜单项**（幂等）                    |
| `GET /dsh-crypto-pet/menu/events?owner=&wait=` | **查询触发**（读取即清空，可长轮询）      |
| `POST /dsh-crypto-pet/menu/click`              | 渲染端上报点击（**内部通道**）            |

第三方菜单项统一收在右键菜单的**「更多」**下。`label` 在全部第三方项里唯一时直接平铺
（`更多 / 弹弓`）；`label` 重名时，每个 `owner` 在「更多」下各占一个子菜单（`更多 / owner / label`），
靠它区分同名项。宿主自己的菜单项固定，不参与重名判定。

## 七、素材

| 接口                                       | 功能                                 |
| ------------------------------------------ | ------------------------------------ |
| `GET /dsh-crypto-pet/thumb/{petId}/{file}` | 动画素材（按宠物归属）               |
| `GET /dsh-crypto-pet/font/{file}`          | 字体文件                             |
| `GET /dsh-crypto-pet/pic/{file}`           | 通知图标与表情包                     |
| `GET /dsh-crypto-pet/attachment?id=`       | **取图**：把对话记忆里的附件换回图片 |
| `GET /dsh-crypto-pet/logo?root=`           | 宠物头像（缺省回插件 logo）          |
| `POST /dsh-crypto-pet/pet-avatar?root=`    | **上传头像**（内置 `main` 被拒）     |

## 八、告警（通知）

| 接口                                 | 功能                                            |
| ------------------------------------ | ----------------------------------------------- |
| `POST /dsh-crypto-pet/notify`        | **投递告警**：写历史、未读 +1、弹气泡与级别动画 |
| `POST /dsh-crypto-pet/focus-panel`   | 桌宠「打开网站」/ 告警跳转：切到「加密宠物」页  |
| `GET /dsh-crypto-pet/alerts`         | 读告警历史（新到在前，可 `limit`）              |
| `POST /dsh-crypto-pet/alerts/read`   | 标记已读（`all` 或 `ids`）                      |
| `DELETE /dsh-crypto-pet/alerts`      | 清空全部告警                                    |
| `DELETE /dsh-crypto-pet/alerts/{id}` | 删除单条告警                                    |

同一只宠物同时收到多条告警时，气泡会按队列逐条展示；每条展示完后按设置里的 `notifyIntervalSec`（默认 8 秒）等待再显示下一条。告警历史与未读角标仍立即更新。

告警是第三方插件的通知入口：`source` + `title` 必填，`level` 决定动画档位，`category`（小写 kebab-case，旧值 system 兼容为 price）与 `categoryDisplay`（展示名）决定通知页分类；分类 Tab 按实际消息动态生成，清空后只剩「全部」，`key` 在 60 秒窗口内去重合并，
`page` 是点击插件标签要打开的侧栏页 id（如 `dsh-crypto-market`）；`url` 是点击消息优先打开的原文链接；`speak: true` 只是投递方请求播报；还需设置里开启「消息播报」，宿主才按宠物 `display` 推导播报端并念出这一句，否则只弹气泡。投递不占用锁、不受睡觉闸门限制。

## 九、语音

| 接口                                       | 功能                               |
| ------------------------------------------ | ---------------------------------- |
| `POST /dsh-crypto-pet/voice/speak`         | 合成并返回音频（命中缓存不再合成） |
| `POST /dsh-crypto-pet/voice/hear`          | 识别音频回文字                     |
| `GET /dsh-crypto-pet/voice/voices`         | 音色目录（按 provider 分组）       |
| `GET /dsh-crypto-pet/voice/hear-providers` | 识别实现目录                       |

---

## state 详解

`GET /state` 是所有状态位的唯一出口，结构固定：

```jsonc
{
  "counter": 1755000000007,   // 整份 S 的版本号 = 最后一次写入的编号（顶层，不是叶子）
  "sections": {               // 全局段：所有端共享一份
    "config": {…}, "menu": {…}, "focusPanel": {…}, "alerts": {…}
  },
  "pets": {                   // 每只宠物各自一份；键是宠物 id（可含点号，勿切分）
    "main": { "say": {…}, "anim": {…}, "position": {…}, "throw": {…}, "lock": {…}, "sleep": {…} }
  }
}
```

每个 `{…}` 是一个叶子 `{ counter, data }`：**`counter` 变了就表示它更新了**（唯一判据）。

**长轮询**：`?since=<上次的顶层 counter>&timeout=<ms>`（成对必填，上限 10s）。有字段改变就
**立刻返回**，否则一直挂到 `timeout` 到点；返回体与不带参数时一样。

**前端在每个需要的地方各存一份 `counter`**：首拉只记基线不渲染，之后一样就不渲染、不一样就
渲染并更新——据此判断变了没有、要不要触发。

## 相关

- [`CORDIS.md`](CORDIS.md) —— 对外 Cordis 服务（客户端半侧，页面内 `ctx.get()`，不走网络）
- [`openapi.yaml`](openapi.yaml) —— 完整契约（OpenAPI 3.1，可直接导入 Swagger UI / Postman）
- 任何 HTTP 客户端都能直接调用；调试时先看 `GET /dsh-crypto-pet/state`，再按需调用动作接口
