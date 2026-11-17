# 自建服务模式

应用通过 HTTPS 调用 `server/`：微信登录身份、共享空间跨设备同步、图片上传，以及可选的视觉模型识别。先把服务端部署到你的云服务器，再把 API 地址写入小程序本地配置。

服务端只使用 Node.js 内置模块，不依赖数据库或特定云厂商。默认把空间 JSON 和图片保存在服务器目录；也可以把 `STORAGE_DIR` 指向你已有云存储的挂载目录。若要多实例部署，需要把 `server/store.js` 换成共享数据库并加分布式锁。

## 需要你准备的配置

| 配置                                      | 是否必需 | 用途                                                                                        |
| ----------------------------------------- | -------- | ------------------------------------------------------------------------------------------- |
| 微信小程序 AppID                          | 必需     | 客户端本地配置，同时作为服务端环境变量                                                      |
| `WECHAT_APP_SECRET`                       | 必需     | 服务端用登录 `code` 换取 `openid`；只放在服务器环境变量                                     |
| `SESSION_SECRET`                          | 必需     | 至少 24 个字符，用于签发和校验登录令牌                                                      |
| HTTPS API 域名                            | 必需     | 例如 `https://api.example.com`；加入微信小程序 request / uploadFile / downloadFile 合法域名 |
| `DATA_DIR`                                | 可选     | 空间 JSON 目录，默认 `server/data`                                                          |
| `STORAGE_DRIVER`                          | 可选     | `local`（默认，落盘）或 `oss`（阿里云 OSS）                                                 |
| `STORAGE_DIR`                             | 可选     | local 模式的图片目录，默认 `DATA_DIR/storage`；可指向挂载的云存储                           |
| `OSS_REGION` / `OSS_BUCKET`               | OSS 必需 | 例如 `oss-cn-hangzhou` 和你的 Bucket                                                        |
| `OSS_ACCESS_KEY_ID` / `_SECRET`           | OSS 必需 | 建议使用只授权该 Bucket 前缀的 RAM 用户                                                     |
| `OSS_PUBLIC_BASE_URL`                     | 可选     | 自定义域名 / CDN；私有 Bucket 不填时返回 1 小时签名 URL                                     |
| `PUBLIC_BASE_URL`                         | 建议     | local 图片 URL 的对外地址；应等于 HTTPS API 域名                                            |
| `AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY` | 可选     | 兼容 OpenAI Chat Completions 的视觉模型；密钥只放服务器                                     |
| `AI_ASSISTANT_DAILY_LIMIT`                | 可选     | 家庭用餐助手每人每空间每天的任务次数，默认 20，可取 1–1000；设为 0 表示不限次数             |
| `AI_TIMEOUT_MS`                           | 可选     | 单次助手模型请求最长等待毫秒数，默认 90000，可取 5000–300000；点评请求仍固定 25 秒          |

AppID 不是密钥，可以写入本地配置；`WECHAT_APP_SECRET`、`SESSION_SECRET` 和 `AI_API_KEY` 不要提交到 Git，也不要发在聊天里。

## 当前部署记录

2026-10-23 已部署新版助手 API，正式域名的版本检查、图片上传、OSS 回读及 `qwen3.8-flash` 真实图片整理均通过。部署标识、回滚备份和验证边界见 [验证记录](validation.md#2026-10-23新版-api-部署与真实图片验收)。

2026-11-13 已更新餐桌服务至 `20261113-v03-3bf815c3e9e5`，发布内容来自本地工作区，22 个代码文件逐项校验一致；部署前备份保存在服务器 `/opt/meiwei-yuni/backups/20261113-v03-3bf815c3e9e5.tar.gz`。容器健康，公网健康检查通过，标签删除接口已能识别新操作。详见 [验证记录](validation.md#2026-11-13线上服务更新与定位修正)。

## 部署步骤

1. 在微信公众平台注册小程序并拿到 AppID；在「开发管理 → 开发设置」生成 AppSecret。
2. 把仓库放到云服务器（构建环境使用 Node.js 24 或以上）：

```sh
npm ci
npm run build:server
```

3. 在服务器上配置环境变量（可以复制 `server/.env.example` 到服务器上的私有位置，或用进程管理器的环境配置）：

```sh
PORT=8787
WECHAT_APP_ID=wx你的AppID
WECHAT_APP_SECRET=你的AppSecret
SESSION_SECRET=至少24个字符的随机字符串
DATA_DIR=/var/lib/meiwei-yuni/data
STORAGE_DIR=/mnt/your-cloud-storage/meiwei-yuni
PUBLIC_BASE_URL=https://api.example.com
```

`server/.env.example` 只是变量清单，服务不会自动读取 `.env` 文件。可以用进程管理器的环境配置、systemd 的 `EnvironmentFile=`，或在 Node 20+ 上使用 `node --env-file=server/.env server/index.js`。

4. 启动服务：

```sh
npm run server:start
```

如果服务器只运行 API，可以只部署 `server/`（其中 `lib/` 由本机 `npm run build:server` 生成）和 `server/package.json`，在 `server/` 目录执行 `node index.js`；不需要把整个小程序工程和 Taro 依赖放到服务器上。

仓库提供了 [Docker Compose 示例](../server/docker-compose.example.yml) 和 [1Panel OpenResty 反代示例](../server/nginx.example.conf)。示例使用 `node:22-alpine` 作为唯一新镜像，服务只绑定 `127.0.0.1:8787`，由 OpenResty 终止 TLS；如果你使用 1Panel 商店中已有的 Node 镜像，把 `image` 换成对应镜像即可。

生产环境建议用 systemd、pm2 或容器托管，并由 Nginx / Caddy 提供 HTTPS 反向代理。服务本身只监听 HTTP，必须把对外入口配置为 HTTPS。

5. 在小程序端配置服务地址（本地文件，不提交）：

```powershell
$env:WECHAT_APP_ID = 'wx你的AppID'
$env:TARO_APP_API_BASE = 'https://api.example.com'
npm run configure:wechat
npm run build:weapp
```

6. 在微信公众平台后台把 `https://api.example.com` 加入 request、uploadFile、downloadFile 合法域名。天气在真机上直连 `https://api.open-meteo.com` 失败时会请求自建服务的 `GET /weather`，因此服务器需要能出网访问 `https://api.open-meteo.com` 和 `https://geocoding-api.open-meteo.com`（443 出站；安全组或内网只放行固定域名时，要单独把这两项加入白名单，否则中转同样失败）；`https://api.bigdatacloud.net` 通常无法加入合法域名，此时真机城市名显示「当前位置」，天气仍可用。本地开发者工具已关闭域名校验。

7. 用微信开发者工具导入仓库根目录，真机预览并测试登录、共享空间和图片。

## 阿里云部署选项

### 方案一：ECS / 轻量应用服务器 + OSS（推荐，改动最少）

- ECS 或轻量应用服务器运行 `server/`，`DATA_DIR` 放服务器磁盘或挂载的 NAS。
- 图片放 OSS：安装服务端依赖并配置：

```sh
npm run server:install
```

```sh
STORAGE_DRIVER=oss
OSS_REGION=oss-cn-hangzhou
OSS_BUCKET=your-bucket
OSS_ACCESS_KEY_ID=...
OSS_ACCESS_KEY_SECRET=...
# 可选；不填则返回私有 Bucket 的临时签名 URL
OSS_PUBLIC_BASE_URL=https://cdn.example.com
OSS_PREFIX=meiwei-yuni/
```

- 建议使用 RAM 用户，只授予该 Bucket 下 `meiwei-yuni/*` 的读写权限；AccessKey 只放 ECS 环境变量。
- OSS Bucket 可以设为私有。未配置 `OSS_PUBLIC_BASE_URL` 时，服务端返回约 1 小时有效的签名 URL，客户端会在后续同步中刷新。
- 小程序后台把 API 域名加入 request / uploadFile / downloadFile 合法域名；如果图片使用独立 OSS/CDN 域名，也要加入 downloadFile 合法域名。

### 方案二：函数计算 FC + OSS + Tablestore / RDS（完全不用 ECS）

- 用函数计算的 **Web 函数** 运行现有 Node HTTP 服务，监听平台要求的端口（通常 9000），配置 HTTP 触发器即可；不需要 API Gateway 也可以直接获得 HTTPS 地址。
- 图片用 OSS（同上）。
- 空间 JSON 不能持久保存在函数实例磁盘上。两种做法：
  1. **Tablestore / RDS**：把 `server/store.js` 换成对应存储适配器；需要先建表并配置连接信息。这是多实例下可靠的方案。
  2. **挂载 NAS**：把 `DATA_DIR` 指向 NAS；当前文件锁只在单实例内有效，需要把函数最大实例数限制为 1，或补分布式锁。
- 当前仓库的默认 `FileStore` 是单实例文件存储；选择 FC 前请告诉我你更倾向 Tablestore 还是 RDS，我再补对应适配器和迁移脚本。
- 视觉识别使用兼容 OpenAI Chat Completions 的图片输入模型。当前部署示例为千问兼容接口：`AI_BASE_URL=https://maas.qianwenaiapi.com/compatible-mode/v1`，`AI_MODEL=qwen3.8-flash`（需支持图片输入），API Key 只放服务器环境变量。切换供应商后先用一张真实图片验证。

### 方案三：SAE + NAS + OSS（不想管理 ECS，但想保留现有文件存储）

- 把 `server/` 打成容器部署到 Serverless 应用引擎 SAE，挂载 NAS 作为 `DATA_DIR`，图片用 OSS。
- 这样不用维护 ECS，代码基本不变；仍需注意多实例下文件锁只覆盖单进程，建议固定单实例或换成共享数据库。

### 完全不用服务器的结论

如果目标是“没有任何服务器/实例”：

- **函数计算 FC Web 函数 + OSS + Tablestore（或 RDS）** 是最接近的 serverless 组合。
- 只靠 OSS 保存 JSON 也能做，但需要新增带条件写入的 OSS Store 适配器，且空间列表要扫描对象；对家庭规模可用，不如 Tablestore/RDS 直观。
- 无论哪种方案，微信登录 `code` 换 `openid` 都必须在一个能保管 AppSecret 的服务端执行，不能放在小程序里。

## 服务端接口

整餐点评复用现有 `AI_BASE_URL`、`AI_API_KEY` 和 `AI_MODEL`，可用 `AI_REVIEW_MODEL` 指定同服务下的其他文本模型。`AI_REVIEW_DAILY_LIMIT` 默认每人每空间每天 5 次新生成，取 1–20 的整数范围，与助手额度分别计数。未配置模型时返回可继续安排用餐的提示；本地 mock 回归通过不代表真实供应商内容质量已验收。

- `POST /api/login`：`{ code }`，返回短期登录令牌和内部用户 ID。
- `POST /api/bootstrap`：返回当前用户的空间摘要、当前空间完整数据和本人当天的助手 / 点评用量计数。
- `POST /api/space/create` / `POST /api/space/get`：创建或读取空间，读取结果同样包含本人当天的用量计数。
- `POST /api/space/revision`：`{ spaceId }`，只返回空间与库存版本；前台轮询先用它判断是否需要拉取整份空间。
- `POST /api/space/inviteInfo`：`{ spaceId, data: { token } }`，在加入前校验邀请码并返回空间名称与有效期。
- `POST /api/execute`：`{ spaceId, command, data }`，执行共享空间的业务动作，包括库存资料更正 `stock.update`、批量加入当餐 `meal.chooseMany`，以及创建者或管理员的 `space.compact`、`meal.pruneHistory` 记录维护。
- `POST /api/assistant/start`：`{ spaceId, data: { kind, photo?, text?, ... } }`，文字和图片统一整理为助手任务。
- `POST /api/assistant/get`：`{ spaceId, data: { taskId } }`，查询本人任务，返回结构化初稿；查询不消耗额度。
- `POST /api/meal/review`：`{ spaceId, data: { mealId, revision, retry? } }`，为已保存餐次生成或复用点评。预览新搭配使用 `{ dishIds, diners, servings }`；给已有点菜餐次附加 `dishIds` 时按已选菜与候选的并集预览，成员与份数以该餐次为准。
- `POST /api/meal/review/get`：同样的目标参数，只查询当前上下文的点评，返回 `review.status`（missing/running/done/failed）及完成结果；轮询不扣额度。结果身份始终来自会话与空间成员校验。
- `POST /api/upload`：`{ spaceId, data(base64), ext }`，保存图片并返回文件 ID 与 URL。
- `GET /uploads/spaces/...`：local 模式的图片读取；OSS 模式直接返回 OSS 签名 URL 或自定义域名 URL。
- `GET /weather?latitude=…&longitude=…`（或 `?city=…&province=…`，`city` 必填，`province` 用于同名城市按省份挑选）：天气中转，返回 `{ ok: true, weather: { temperature, code, latitude, longitude } }`；参数无效 400、城市查不到 404、查询过频 422、上游不可用 500。单次上游请求 6 秒超时，同一坐标缓存十分钟，上游每分钟最多 120 次；不写入存储、不与身份关联。
- `GET /health`：返回 `apiVersion: 2` 和 `features`，包含 `assistant.tasks`、`assistant.images`、`inventory.batch`。发布小程序前运行 `npm run server:verify` 确认目标 API 已同步。

所有业务请求使用 `Authorization: Bearer <token>`。令牌由 `SESSION_SECRET` 做 HMAC-SHA256 签名，默认 30 天有效；过期后客户端会用新的 `Taro.login()` code 自动重新登录。

创建菜品与餐次的 `data.requestId` 绑定命令正文；相同 ID 与正文复用已有结果，正文变化返回冲突。当前客户端为创建操作保存未确认的请求标识，重试沿用；想吃使用 `wish.set` 的明确布尔值。图片识别统一使用异步助手任务，预约后立即返回，客户端按任务 ID 查询；相同输入与上下文复用结果。模型调用默认最长 90 秒（可用 `AI_TIMEOUT_MS` 调整）；任务超过「等待上限 × 2 + 30 秒」（默认约 3.5 分钟）仍未完成时显示可重试。写入容量按 UTF-8 字节检查，普通命令正文低于 80KB、空间文件低于 900KB。

点评使用服务端生成的上下文摘要作为防重键，同时绑定空间、提示词及模型版本；缓存命中不计次，多人同时请求只生成一次。任务短锁预约后在锁外调用模型，确认菜单响应不等待点评；任务超过 90 秒可重试，新尝试不会被旧回调覆盖。点评私有记录存于 receipts，只通过接口返回清洗后的展示字段；新生成时清理超过 30 天的结束记录，最多保留 60 份结束点评。历史只读取与本餐最终菜品版本、成员及份数一致的点评，区别于用户主动填写的用餐反馈。

餐桌管理的 `space.aiReview` 开关仅创建者/管理员可设置，默认关闭。开启前界面说明数据用途；手动预览也会说明使用本餐菜谱、汇总偏好、库存及近期用餐记录。模型输入不含会话身份、昵称、邀请、额度回执或整份空间文件，首期不发送天气、城市或坐标。菜名与做法作为不可信数据；输出限制为短评价、亮点、建议、依据菜品和信息不足项，不能调用业务动作，不能覆盖禁忌判断。未完成任务在重启后先保持可查询，中断超时后由用户重试恢复；模型或保存失败保留原有菜单与用餐状态。

## 数据与安全边界

- 服务端只信任 `WECHAT_APP_ID` + `WECHAT_APP_SECRET` 换取到的 `openid`；不接收客户端声明的成员身份。
- 每个空间一个 JSON 文件，写入使用临时文件 + rename；同一空间的修改用进程内队列串行化。单实例部署可用，多实例需要共享数据库。
- 单空间上限 20 位成员 / 500 道菜品；单次写入小于 900KB。历史快照、库存流水和防重记录会持续增长，接近上限前先备份。
- `publicSpace` 对普通成员隐藏邀请列表；`receipts`（配额与业务防重记录）不返回客户端，只额外返回当前用户当天的助手与点评用量计数（`limits`），供界面显示剩余次数；助手设为不限次数时不显示次数。
- 图片必须上传到 `spaces/<空间ID>/<内部用户ID>/`，服务端校验路径；不能引用其他空间或他人的文件。
- 图片助手结果只作为 `verified: false` 的初稿，不能自行保存菜品、写入图片地址或标记为已核对；用户确认后才进入正式数据。
- 助手默认每位用户每个空间每天 20 次新任务，可用 `AI_ASSISTANT_DAILY_LIMIT` 在 1–1000 之间调整，设为 0 表示不限次数；相同上下文缓存不消耗额度，模型失败保留原输入并支持手动录入。
- 图片会发送给你配置的视觉模型服务商。请按实际用途在小程序隐私保护指引中说明相机、相册和图片处理用途；不要将识别结果当作医疗诊断。
- 服务端不会打印请求令牌、AppSecret 或 AI key。日志只记录非敏感错误。

## 图片生命周期与清理

- 菜品照片、用餐候选、历史快照及助手任务中的照片都会被视为“被引用”；只要还被引用，清理任务不会删除。
- 替换菜品照片、取消识别或删除空间后留下的孤儿图片，会在超过 `CLEANUP_RETENTION_DAYS`（默认 7 天）后由清理任务删除。
- 手动试运行（不删除）：

```sh
npm run server:cleanup:dry
```

- 手动执行清理：

```sh
npm run server:cleanup
```

- 容器部署时可以在宿主机 crontab 中每天执行一次：

```cron
15 4 * * * /usr/bin/docker exec meiwei-yuni-api node cleanup.js >> /var/log/meiwei-yuni-cleanup.log 2>&1
```

清理脚本严格读取所有空间 JSON，读取失败、JSON 损坏或图片引用结构缺失都会中止。图片列举后再次核对菜品、历史快照、独立助手任务中的图片引用，只删除超过保留期且未被引用的文件。`FileStore` 的创建、更新与独立清理进程共用数据目录内 `.maintenance-lock` 闸门，避免删除时出现新引用；模型请求在闸门之外执行。

若进程异常退出留下闸门，服务端日志会提示维护未正常结束，界面暂时提示服务不可用。先核对服务与清理进程，确认没有写入后再人工移除该空目录；不要运行自动清除闸门的定时任务。闸门保护当前文件存储维护流程，多实例扩展仍按前述数据库方案实施。上线前先 dry-run，并在隔离目录恢复备份核对数据和照片可读性。

## 备份与迁移

- 备份 `DATA_DIR`（空间 JSON）和 `STORAGE_DIR`（图片），两者应一起备份。
- 空间 JSON 是普通 UTF-8 文件，可直接复制；恢复时保持文件名为 `<空间ID>.json`。
- 共享空间数据保存在服务端；备份时同时保留 JSON 和图片存储。

## 上线前验收

- 两个真实微信用户通过邀请加入同一空间，核对空间隔离、角色权限和约 12 秒的前台同步。
- 两人分别点菜，确认不会覆盖彼此选择；移除成员后，该账号不能继续读取或写入旧空间。
- 上传自己的照片，确认另一名空间成员能看到保存后的菜品图；服务端返回的图片 URL 可访问。
- 分别试成品照片、菜谱截图、食材照片；核对模型不可用、额度用完、失败重试和手动录入回退。识别结果不应自动写入菜单。
- 完成采购与做饭，重复点击不会重复入库或重复扣减；库存不足时整次扣减失败。
- 检查真机状态栏、胶囊、底部安全区、相机 / 相册授权、键盘遮挡和分享卡片。

### 天气中转自检与真机验收

部署后在目标域名上跑下面两条命令，确认服务端已包含 `/weather` 且能出网；接口不需要登录令牌，`server/nginx.example.conf` 的 `location /` 已转发全部路径，`/weather` 不需要额外的 `location`。第一条按坐标查询，应返回 `{"ok":true,"weather":{"temperature":17.3,"code":3,"latitude":30.27,"longitude":120.15}}`（数值随天气变化）；第二条按省市走地理编码，返回同样结构。curl 不会自动编码中文，城市参数要写成 `--data-urlencode` 或已编码的 URL，直接粘贴中文会因编码不符查不到城市而返回 404。

```sh
curl -s 'https://api.example.com/weather?latitude=30.27&longitude=120.15'
curl -s -G 'https://api.example.com/weather' \
  --data-urlencode 'city=杭州' --data-urlencode 'province=浙江省'
```

400 表示既没有有效坐标也没有城市名，或坐标超出经纬度范围；404 表示城市名没查到；422 表示上游查询过频（每进程每分钟 120 次）；500 表示服务器请求不到 Open-Meteo 或上游报错，先按部署第 6 步核对出网与白名单。

真机验收：先 `npm run build:weapp` 重新构建，用微信开发者工具预览或上传体验版；手机上确认首页出现温度、城市入口显示「当前位置」、城市抽屉里不再出现「城市获取失败」（真机拦下逆解析时仍会提示按当前位置显示天气，属预期）、手动选择省份和城市后温度仍能更新；首次获取天气时断网（或清除小程序缓存后断网重开）应显示「天气暂时没能获取」和「重试」，恢复网络后点「重试」能取回天气。

## 回滚

天气中转是新增的独立路由：服务端回退到上一发布包即可，客户端回退到上一版本，两者互不阻塞。老客户端直连失败时只是没有天气、不报错；新客户端连到不含 `/weather` 的旧服务端时，同样只表现为没有温度。

## 常见问题

- **提示「服务连接失败」**：检查 `TARO_APP_API_BASE` 是否是 HTTPS、有没有尾随斜杠、服务器是否运行、Nginx 是否转发到 `PORT`，以及域名是否加入微信合法域名。
- **提示「微信登录失败」**：服务端 `WECHAT_APP_ID` / `WECHAT_APP_SECRET` 是否与当前小程序一致；AppSecret 只能放服务器。
- **提示「登录已过期」**：客户端会自动重新登录一次；若仍失败，检查 `SESSION_SECRET` 是否稳定（重启后不改变）。
- **图片显示不出来**：检查 `PUBLIC_BASE_URL`、`STORAGE_DIR` 权限、Nginx 是否代理 `/uploads/`，以及图片 URL 是否使用 HTTPS。
- **提示「餐桌数据损坏」**：先备份 `DATA_DIR`，检查对应 JSON 是否完整；不要直接删除全部数据。
- **AI 识别不可用**：在服务器环境变量补齐 `AI_BASE_URL`、`AI_MODEL`、`AI_API_KEY`，或继续使用示例 / 人工录入。

## 家庭用餐助手接口

`POST /api/assistant/start` 和 `/api/assistant/get` 使用既有 Bearer 身份及 `spaceId`，参数放入 `data`。开始任务传 `kind`（meal.plan、recipe.draft、stock.parse、cooking.guide）及描述/餐次条件；查询传 `taskId`。只返回本人任务，结果不会自动写入菜单和库存。`AI_ASSISTANT_MODEL` 默认沿用点评模型或 AI_MODEL，`AI_ASSISTANT_DAILY_LIMIT` 默认 20，设为 0 表示不限次数；任务文件独立保存在 DATA_DIR/assistant，保留七天、每用户每空间最多 60 个已结束任务。缓存命中不计次数。

失败任务记录固定的超时、上游异常、结果格式或其他错误分类；上游返回 HTTP 错误时还保存状态码，便于区分故障。诊断信息不保存异常原文、密钥或模型原始响应；原有任务输入和成功初稿仍按上述保留策略管理。历史任务未记录过的错误原因无法事后恢复。

项目统一使用助手任务接口和 `protocolVersion: 2`；`bootstrap` 返回该版本，客户端版本检查通过后才提交。图片识别不回退旧接口，已移除原 `recognize` 路由、视觉适配器及客户端方法。库存命令可携带 inventoryRevision，正式应用方案、菜单确认与采购依旧走服务端领域校验。助手任务图片及餐次临时配方均参与清理引用检查。发布时先更新 API，再发布小程序。

`meal.applyPlan` 传 `taskId`、`dishIds`，已有餐次同时传 `mealId`、`revision`。任务目标餐次和当前事实必须一致；服务端从任务重建配方，不接受客户端替换其他任务结果。`recipeEdits` 按任务中的新菜 ID 提交修改，仍经过统一配方校验；`reviewedRecipeIds` 表示用户明确核对的配方。只保存本次选中的新菜，配方与本人选择一次写入，其他成员选择保留。已有结果的相同请求允许重放，正文变化则拒绝。

任务输入中的 `avoids` 和明确的自然语言食材排除应用到本餐；长期成员资料保持原值。`inventoryOnly` 在应用时按整餐汇总再次检查。管理员或发起人通过 `meal.update` 调整本餐要求，确认菜单继续复核所有限制。助手任务只传城市与天气摘要，坐标不进入助手请求；天气中转接口只按本次坐标或所选城市查询，不写入空间数据。

`meal.selection.set` 携带餐次版本，只替换调用者的选择；`meal.confirm` 携带明确的最终 `dishIds`，必须来自大家已选集合；`dish.collect` 依据本餐配方另建家中菜谱并防重复收藏。`stock.addMany` 接收 1–40 行及 `inventoryRevision`，任一行无效时整次失败。采购、盘点和完成用餐共用库存版本，客户端在冲突后保留输入供核对。

`meal.repeat` 传历史餐次的 `sourceMealId`、`sourceRevision`、快照中的 `dishIds`，以及今天的成员、份数和日期。服务端从自己的历史快照复制本餐候选，重新检查当前成员与禁忌；保留原配方的核对记录，不替旧数据补核对。操作可防重，旧历史和家中菜谱保持原样，采购按当前库存重新计算。

模型调用最长 45 秒，超过 90 秒仍未完成的任务显示可重试。任务按用户、餐桌、输入、服务端事实与模型版本缓存，缓存不占额度；重试只有新的执行预约才计数。新任务预约时清理本用户本餐桌七天前及超过数量上限的已结束/已中断任务。任务记录损坏会中止图片清理扫描，避免误删引用图片。未知单位不会沿用原数字换成 g；批量食材保留空数量，菜谱中对应项要求补填。
