# 自建服务模式

应用通过 HTTPS 调用 `server/`：微信登录身份、共享空间跨设备同步、图片上传，以及可选的视觉模型识别。先把服务端部署到你的云服务器，再把 API 地址写入小程序本地配置。

服务端只使用 Node.js 内置模块，不依赖数据库或特定云厂商。默认把空间 JSON 和图片保存在服务器目录；也可以把 `STORAGE_DIR` 指向你已有云存储的挂载目录。若要多实例部署，需要把 `server/store.js` 换成共享数据库并加分布式锁。

线上只有一种部署方式：服务端运行在阿里云服务器上，通过 1Panel 面板（面板地址只记在本地，不写入仓库）的文件管理上传发布包、在面板终端完成校验与替换、以 Docker 运行与重启。本文的「线上部署（唯一方式）」是唯一的部署步骤，不再保留本地直跑 Node 或其他云产品的部署方案。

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
| `AI_AGENT_MODEL` / `AI_PLANNER_MODEL`     | 可选     | 首页对话与整餐搭配模型；默认沿用助手或视觉模型                                              |
| `AI_VISION_MODEL`                         | 可选     | 拍照入库模型；默认沿用 `AI_MODEL`                                                           |
| `AGENT_ENABLED`                           | 可选     | 1 启用首页对话，0 关闭；关闭后快捷入口仍可用                                                |
| `AGENT_DAILY_RUNS` / `AGENT_MAX_TURNS`    | 可选     | 每人每空间每天对话次数（默认 60，0 不限）与单次循环上限（默认 8）                           |
| `AGENT_DB_PATH`                           | 可选     | 运行态库路径；默认 `DATA_DIR/agent.db`                                                      |
| `OPENAI_AGENTS_DISABLE_TRACING`           | 建议     | 设为 1，禁止 Agents SDK 把 trace 发到 OpenAI；代码也已默认关闭 tracing                      |
| `AGENT_VERSION`                           | 可选     | 修改 agent 提示词、工具或图后递增；旧审批快照会要求重新发起                                 |

AppID 不是密钥，可以写入本地配置；`WECHAT_APP_SECRET`、`SESSION_SECRET` 和 `AI_API_KEY` 不要提交到 Git，也不要发在聊天里。

## 当前部署记录

2026-11-23 发布 `20261123-v06-family-menu`。新增食材状态清单、精简菜谱和共享菜单接口，小桃的对话和照片草稿随之更新。容器健康，公网 `/health` 返回新能力。发布前备份位于 `/opt/meiwei-yuni/backups/20261123-v06-family-menu-pre.tar.gz`。现有两份餐桌数据通过严格读取校验，生产模型生成了一句菜谱描述和三步做法。[本次验证](validation.md#2026-11-23食材菜谱与共享菜单)

2026-10-23 已部署新版助手 API，正式域名的版本检查、图片上传、OSS 回读及 `qwen3.8-flash` 真实图片整理均通过。部署标识、回滚备份和验证边界见 [验证记录](validation.md#2026-10-23新版-api-部署与真实图片验收)。

2026-11-13 已更新餐桌服务至 `20261113-v03-3bf815c3e9e5`，发布内容来自本地工作区，22 个代码文件逐项校验一致；部署前备份当时保存在服务器 `/opt/meiwei-yuni/backups/20261113-v03-3bf815c3e9e5.tar.gz`（该备份已于 2026-11-18 按要求删除）。容器健康，公网健康检查通过，标签删除接口已能识别新操作。详见 [验证记录](validation.md#2026-11-13线上服务更新与定位修正)。

2026-11-18 已把服务更新到 `20261118-v04-d5a361913299`（25 个文件，发布包 sha256 `6c34efb8ece792855d1b2f0e2c8ce8e8a0107f0fd85a3f9369795dc726dbb0d3`）：新增天气中转 `GET /weather`，并带上前几天的助手用量单位修复与助手等待 / 失败率改进。本次发布前线上仍是 11-13 的旧包，`GET /weather` 因此返回 400（`METHOD_NOT_ALLOWED`），旧版助手 45 秒超时也在容易失败的环境里。部署后容器健康，公网 `/weather` 与 `/health` 返回 200，容器内整餐搭配探针 42 秒返回 4 道菜、0 个无效用量。详见 [验证记录](validation.md#2026-11-18线上服务更新与服务端对齐)。

2026-11-19 已把服务更新到 `20261119-v05-agent4`（37 个文件，发布包 sha256 `2d2cec525362d4ed9a21f5984227ac1c88275aca91dd1250393d1f4faf60e5ef`）：新增首页对话 agent、SQLite 会话/运行/审批、SSE、拍照入库和整餐方案应用，并修复模型把成员名字当 `diners` ID 导致的“尚未加入餐桌”误报，收敛为服务端解析成员；对话指令明确只有用户明确要求时才生成整餐方案，助手回复清理 Markdown 标记。部署前备份为 `/opt/meiwei-yuni/backups/20261119-v05-agent-pre.tar.gz`；容器保持 `node:22-alpine`，重启后 `healthy`，公网 `/health` 含 `agent.v1`。容器内真实模型探针通过：普通工具调用 1.876 秒、工具化结构化提取 1.302 秒；实际 `PlanSchema` 用指定工具 `submit_plan` 提交 2 道菜成功。`agent.conversations/list` 与 `agent.quick` 用现有成员签名令牌验证 200。临时餐桌“按库存搭配”测试返回 completed，不再出现权限文案，临时数据已清理。部署后首次 `/weather` 因 Open-Meteo 上游瞬时超时返回 500，复测恢复 200。小程序新交互构建已生成，尚未上传审核；真机、完整对话流程与 OpenResty SSE 分片尚未验收。

## 线上部署（唯一方式）

线上服务器是阿里云 ECS（Ubuntu 22.04），由 1Panel 面板管理：面板地址只记在本地，用「系统 → 文件」上传发布包、用「终端」执行命令、用「容器」查看和重启服务。所有发布都在这个浏览器界面里完成，不在本机或其他机器上长期运行服务端。

### 服务器目录与容器

- `/opt/meiwei-yuni/app`：当前服务端代码，挂载进容器 `/app`；
- `/opt/meiwei-yuni/data`：空间 JSON、图片与助手任务，挂载进容器 `/app/data`；
- `/opt/meiwei-yuni/.env`：环境变量，compose 通过 `env_file` 读取；
- `/opt/meiwei-yuni/docker-compose.yml`：服务 `api`（容器名 `meiwei-yuni-api`），镜像 `node:22-alpine`（22.23.3 已验证内置 `node:sqlite`），只监听 `127.0.0.1:8787`，由 1Panel 的 OpenResty 终止 TLS 并反向代理；OpenResty 需对 `/api/agent/events` 关闭响应缓冲（服务端已发送 `X-Accel-Buffering: no`）；
- `/opt/meiwei-yuni/incoming/`：上传的发布包；
- `/opt/meiwei-yuni/preflight/`：解压后的发布包，发布前做隔离校验；
- `/opt/meiwei-yuni/backups/`：每次发布前的备份（`app`、`data`、compose 与 `.env` 的 tar.gz）。

发布包与仓库 `server/` 对应：顶层 `assistant.js`、`assistant-model.js`、`auth.js`、`cleanup.js`、`handler.js`、`index.js`、`meal-review.js`、`meal-review-model.js`、`storage.js`、`store.js`、`weather.js`，加 `lib/`（由 `npm run build:server` 生成）、`agent-lib/src/`（由 `npm run build:agent` 生成）、`package.json`、`package-lock.json` 和 `manifest.sha256`。本次新增 Agents SDK 与 zod 依赖，发布前在服务器执行 `npm ci --prefix server`。容器保持 `node:22-alpine`；22.13 起内置 `node:sqlite`，当前 22.23.3 已用隔离探针确认可用。

### 发布步骤

1. 本机准备发布包（Node.js 24）：

```sh
npm run build:agent
# 把 server/*.js、server/lib/*.js、server/agent-lib/src/*.js 与 package 文件打成一个 tar.gz，并在包内生成 manifest.sha256：
# sha256sum *.js lib/*.js agent-lib/src/*.js package.json package-lock.json > manifest.sha256
```

2. 在 1Panel「系统 → 文件」进入 `/opt/meiwei-yuni/incoming/`，点「上传/下载 → 上传」，在对话框里选中发布包并「确认」。用浏览器自动化（Chrome DevTools MCP）时，对对话框里的「上传文件」按钮调用 `upload_file` 直接设置本地文件即可，不要用终端粘贴 base64。

3. 在 1Panel「终端」里校验并解压（`<release>` 例如 `v04-d5a361913299`）：

```sh
sha256sum /opt/meiwei-yuni/incoming/<发布包>.tar.gz
mkdir -m 700 /opt/meiwei-yuni/preflight/<release>
tar -xzf /opt/meiwei-yuni/incoming/<发布包>.tar.gz -C /opt/meiwei-yuni/preflight/<release>
cd /opt/meiwei-yuni/preflight/<release> && sha256sum -c manifest.sha256
```

4. 在 Docker 里做隔离冒烟，不联网、不碰线上数据（`NODE_PATH` 指向现有依赖，因为只读挂载点内不能再挂 `node_modules`）：

```sh
docker run --rm --network none \
  -v /opt/meiwei-yuni/preflight/<release>:/release:ro \
  -v /opt/meiwei-yuni/app/node_modules:/modules:ro \
  -e NODE_PATH=/modules -w /release node:22-alpine \
  node -e 'require("./lib/index.js"); require("./handler.js"); require("./assistant-model.js"); require("./weather.js"); require("./agent-lib/src/index.js"); console.log("isolated preflight ok")'
```

5. 备份当前版本并确认压缩包完整：

```sh
tar -czf /opt/meiwei-yuni/backups/<release>-pre.tar.gz -C /opt/meiwei-yuni app data docker-compose.yml .env
gzip -t /opt/meiwei-yuni/backups/<release>-pre.tar.gz
```

6. 替换代码并在 `app/` 里再次校验清单：

```sh
cp -p /opt/meiwei-yuni/preflight/<release>/*.js /opt/meiwei-yuni/app/
cp -p /opt/meiwei-yuni/preflight/<release>/lib/*.js /opt/meiwei-yuni/app/lib/
cp -p /opt/meiwei-yuni/preflight/<release>/manifest.sha256 /opt/meiwei-yuni/app/manifest.sha256
cd /opt/meiwei-yuni/app && sha256sum -c manifest.sha256
```

7. 写入发布记录并重启容器（compose 把 `./app` 挂载进容器，替换文件后必须重启才会加载新代码）：

```sh
printf '%s\n' '{"releaseId":"<release>","source":"local-working-tree","archiveSha256":"<发布包 sha256>","files":<文件数>}' > /opt/meiwei-yuni/app/release.json
docker restart meiwei-yuni-api
```

也可以在面板「容器」里对 `meiwei-yuni-api` 点「重启」。

8. 验证容器与接口，再在公网域名上重复一次：

```sh
docker ps --filter name=meiwei-yuni-api --format '{{.Names}} | {{.Status}}'
curl -s http://127.0.0.1:8787/health
curl -s 'http://127.0.0.1:8787/weather?latitude=31.95&longitude=118.84'
```

需要确认助手可用时，在容器里跑一次真实模型探针（探针会消耗一次模型调用，不占用户额度）：

```sh
docker exec meiwei-yuni-api node -e 'const m=require("./assistant-model.js").makeAssistantModel({},process.env);m({kind:"stock.parse",text:"番茄500克，鸡蛋6个",servings:2},{kind:"stock.parse"}).then(x=>console.log(JSON.stringify({ok:true,items:x.items.length}))).catch(e=>console.log(JSON.stringify({ok:false,code:e.code||""})))'
```

9. 清理：删除旧的 `incoming/` 发布包、`preflight/` 目录和 `backups/` 中的历史版本，只保留本次发布包与本次部署前备份。服务器历史命令记录在 `/root/.bash_history`，操作前可以先查看上一次发布的完整命令。

### 小程序端配置

1. 在微信公众平台注册小程序并拿到 AppID；在「开发管理 → 开发设置」生成 AppSecret。

2. 在小程序端配置服务地址（本地文件，不提交）：

```powershell
$env:WECHAT_APP_ID = 'wx你的AppID'
$env:TARO_APP_API_BASE = 'https://api.example.com'
npm run configure:wechat
npm run build:weapp
```

3. 在微信公众平台后台把 API 域名加入 request、uploadFile、downloadFile 合法域名。天气在真机上直连 `https://api.open-meteo.com` 失败时会请求自建服务的 `GET /weather`，因此服务器需要能出网访问 `https://api.open-meteo.com` 和 `https://geocoding-api.open-meteo.com`（443 出站；安全组或内网只放行固定域名时，要单独把这两项加入白名单，否则中转同样失败）；`https://api.bigdatacloud.net` 通常无法加入合法域名，此时真机城市名显示「当前位置」，天气仍可用。本地开发者工具已关闭域名校验。

4. 用微信开发者工具导入仓库根目录，真机预览并测试登录、共享空间和图片。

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
- `GET /health` 返回 `apiVersion: 2` 及服务能力。`pantry.presence`、`recipes.simple` 和 `meal.shared-menu` 标识精简版接口。发布前以 `VERIFY_PANTRY=1` 和 `VERIFY_AGENT=1` 运行 `npm run server:verify`。
- `POST /api/agent/conversations/list` / `POST /api/agent/conversations/get`：列出或读取本人对话；对话按餐桌和成员隔离。
- `POST /api/agent/runs/start`：`{ spaceId, data: { text?, photo?, conversationId?, clientRequestId } }`，创建 run 并立即返回 `{ run, conversation }`；同一 `clientRequestId` 重试返回同一个 run。
- `POST /api/agent/runs/get`：`{ spaceId, data: { runId } }`，轮询回退用；返回状态、文本、卡片和待审批项。
- `GET /api/agent/events?spaceId=…&runId=…&after=…`：SSE 事件流，Bearer 身份；事件类型为 `run.started`、`step`、`token`、`card`、`approval`、`completed`、`failed`、`cancelled`。
- `POST /api/agent/runs/approve`：`{ spaceId, data: { runId, approvalId, decisions } }`；`decisions` 以 `decisionId` 为键，只能提交布尔值。服务端原子消费审批并恢复 `RunState`。
- `POST /api/agent/runs/cancel`：`{ spaceId, data: { runId } }`。
- `POST /api/agent/quick`：`{ spaceId, data: { action } }`，只读快捷动作（`today`、`expiring`、`shortages`、`recent`），不经过模型、不计额度。
- `POST /api/agent/intake`：`{ spaceId, data: { photo, text?, clientRequestId } }`，图片入库草稿。
- `POST /api/agent/proposals/apply`：`{ spaceId, data: { proposalId, mealId?, requestId } }`，用户在方案卡上确认后应用整餐搭配。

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

- 每次发布前按发布步骤 5 打包 `app`、`data`、`docker-compose.yml` 与 `.env` 到 `/opt/meiwei-yuni/backups/`，并用 `gzip -t` 验证。
- 空间 JSON 与图片都位于 `/opt/meiwei-yuni/data`，`.env` 的 `DATA_DIR` / `STORAGE_DIR` 指向该目录；迁移时整目录复制，恢复时保持文件名为 `<空间ID>.json`。
- `DATA_DIR/agent.db` 是首页对话的会话、run、事件和审批库；备份时同时复制 `agent.db`、`agent.db-wal` 与 `agent.db-shm`，或先停容器再复制。恢复后检查 `/health` 的 `agent.v1` 与一次只读对话。
- 从备份恢复：先解压到临时目录，核对 `app/manifest.sha256` 和数据文件完整，再覆盖 `/opt/meiwei-yuni/app` 与 `/opt/meiwei-yuni/data`，最后重启容器。

## 上线前验收

- 两个真实微信用户通过邀请加入同一空间，核对空间隔离、角色权限和约 12 秒的前台同步。
- 两人分别点菜，确认不会覆盖彼此选择；移除成员后，该账号不能继续读取或写入旧空间。
- 上传自己的照片，确认另一名空间成员能看到保存后的菜品图；服务端返回的图片 URL 可访问。
- 分别试成品照片、菜谱截图、食材照片；核对模型不可用、额度用完、失败重试和手动录入回退。识别结果不应自动写入菜单。
- 完成采购与做饭，重复点击不会重复入库或重复扣减；库存不足时整次扣减失败。
- 检查真机状态栏、胶囊、底部安全区、相机 / 相册授权、键盘遮挡和分享卡片。

### 天气中转自检与真机验收

部署后在目标域名上跑下面两条命令，确认服务端已包含 `/weather` 且能出网；接口不需要登录令牌，1Panel 网站的 OpenResty 反代已转发全部路径，`/weather` 不需要单独的 location。第一条按坐标查询，应返回 `{"ok":true,"weather":{"temperature":17.3,"code":3,"latitude":30.27,"longitude":120.15}}`（数值随天气变化）；第二条按省市走地理编码，返回同样结构。curl 不会自动编码中文，城市参数要写成 `--data-urlencode` 或已编码的 URL，直接粘贴中文会因编码不符查不到城市而返回 404。

```sh
curl -s 'https://api.example.com/weather?latitude=30.27&longitude=120.15'
curl -s -G 'https://api.example.com/weather' \
  --data-urlencode 'city=杭州' --data-urlencode 'province=浙江省'
```

400 通常是线上服务端仍是旧发布包（没有 `/weather` 路由，GET 落到「只支持 POST 请求」），先在服务器确认 `/opt/meiwei-yuni/app/release.json` 与 `app/weather.js`，按发布步骤更新并重启；参数本身无效（既没有有效坐标也没有城市名，或坐标超出经纬度范围）也会返回 400。404 表示城市名没查到；422 表示上游查询过频（每进程每分钟 120 次）；500 表示服务器请求不到 Open-Meteo 或上游报错，先核对出网与白名单（见「小程序端配置」第 3 步）。

真机验收：先 `npm run build:weapp` 重新构建，用微信开发者工具预览或上传体验版；手机上确认首页出现温度、城市入口显示「当前位置」、城市抽屉里不再出现「城市获取失败」（真机拦下逆解析时仍会提示按当前位置显示天气，属预期）、手动选择省份和城市后温度仍能更新；首次获取天气时断网（或清除小程序缓存后断网重开）应显示「天气暂时没能获取」和「重试」，恢复网络后点「重试」能取回天气。

## 回滚

回滚使用发布前的备份包：把 `/opt/meiwei-yuni/backups/<release>-pre.tar.gz` 解压到 `/opt/meiwei-yuni`（覆盖 `app`、`data`、`docker-compose.yml`、`.env`），再重启 `meiwei-yuni-api`。只回退代码时覆盖 `app/` 即可；数据回退会丢失备份之后的写入，先停容器再恢复。客户端与服务端接口保持 `protocolVersion: 2` 兼容，新旧版本可以分别回退。

## 常见问题

- **提示「服务连接失败」**：检查 `TARO_APP_API_BASE` 是否是 HTTPS、有没有尾随斜杠、`meiwei-yuni-api` 容器是否运行，以及 1Panel 网站的 OpenResty 是否反代到 `127.0.0.1:8787`；再确认域名已加入微信合法域名。
- **提示「微信登录失败」**：服务端 `WECHAT_APP_ID` / `WECHAT_APP_SECRET` 是否与当前小程序一致；AppSecret 只能放服务器。
- **提示「登录已过期」**：客户端会自动重新登录一次；若仍失败，检查 `SESSION_SECRET` 是否稳定（重启后不改变）。
- **图片显示不出来**：检查 `PUBLIC_BASE_URL`、`STORAGE_DIR` 权限、OpenResty 是否代理 `/uploads/`，以及图片 URL 是否使用 HTTPS。
- **提示「餐桌数据损坏」**：先备份 `DATA_DIR`，检查对应 JSON 是否完整；不要直接删除全部数据。
- **天气显示不出来，`/weather` 返回 400**：线上服务端很可能仍是旧发布包（缺少 `/weather` 路由），核对 `/opt/meiwei-yuni/app/release.json` 和 `app/weather.js`，按发布步骤更新并重启；接口参数无效时也会返回 400。
- **整餐搭配很慢或总失败**：先确认服务端是最新发布（旧版助手等待上限 45 秒且不重试，容易在慢响应时失败）；仍失败时在容器里跑一次 `stock.parse` 探针区分「模型不可用」和业务数据问题，并检查 `.env` 中的 `AI_BASE_URL`、`AI_MODEL`、`AI_API_KEY` 与 `AI_TIMEOUT_MS`。
- **AI 识别不可用**：在服务器环境变量补齐 `AI_BASE_URL`、`AI_MODEL`、`AI_API_KEY`，或继续使用示例 / 人工录入。

## 家庭用餐助手接口

`POST /api/assistant/start` 和 `/api/assistant/get` 使用既有 Bearer 身份及 `spaceId`，参数放入 `data`。开始任务传 `kind`（meal.plan、recipe.draft、stock.parse、cooking.guide）及描述/餐次条件；查询传 `taskId`。只返回本人任务，结果不会自动写入菜单和库存。`AI_ASSISTANT_MODEL` 默认沿用点评模型或 AI_MODEL，`AI_ASSISTANT_DAILY_LIMIT` 默认 20，设为 0 表示不限次数；任务文件独立保存在 DATA_DIR/assistant，保留七天、每用户每空间最多 60 个已结束任务。缓存命中不计次数。

失败任务记录固定的超时、上游异常、结果格式或其他错误分类；上游返回 HTTP 错误时还保存状态码，便于区分故障。诊断信息不保存异常原文、密钥或模型原始响应；原有任务输入和成功初稿仍按上述保留策略管理。历史任务未记录过的错误原因无法事后恢复。

项目统一使用助手任务接口和 `protocolVersion: 2`；`bootstrap` 返回该版本，客户端版本检查通过后才提交。图片识别不回退旧接口，已移除原 `recognize` 路由、视觉适配器及客户端方法。库存命令可携带 inventoryRevision，正式应用方案、菜单确认与采购依旧走服务端领域校验。助手任务图片及餐次临时配方均参与清理引用检查。发布时先更新 API，再发布小程序。

`meal.applyPlan` 传 `taskId`、`dishIds`，已有餐次同时传 `mealId`、`revision`。任务目标餐次和当前事实必须一致；服务端从任务重建配方，不接受客户端替换其他任务结果。`recipeEdits` 按任务中的新菜 ID 提交修改，仍经过统一配方校验；`reviewedRecipeIds` 表示用户明确核对的配方。只保存本次选中的新菜，配方与本人选择一次写入，其他成员选择保留。已有结果的相同请求允许重放，正文变化则拒绝。

任务输入中的 `avoids` 和明确的自然语言食材排除应用到本餐；长期成员资料保持原值。`inventoryOnly` 在应用时按整餐汇总再次检查。管理员或发起人通过 `meal.update` 调整本餐要求，确认菜单继续复核所有限制。助手任务只传城市与天气摘要，坐标不进入助手请求；天气中转接口只按本次坐标或所选城市查询，不写入空间数据。

`meal.selection.set` 携带餐次版本，只替换调用者的选择；`meal.confirm` 携带明确的最终 `dishIds`，必须来自大家已选集合；`dish.collect` 依据本餐配方另建家中菜谱并防重复收藏。`stock.addMany` 接收 1–40 行及 `inventoryRevision`，任一行无效时整次失败。采购、盘点和完成用餐共用库存版本，客户端在冲突后保留输入供核对。

`meal.repeat` 传历史餐次的 `sourceMealId`、`sourceRevision`、快照中的 `dishIds`，以及今天的成员、份数和日期。服务端从自己的历史快照复制本餐候选，重新检查当前成员与禁忌；保留原配方的核对记录，不替旧数据补核对。操作可防重，旧历史和家中菜谱保持原样，采购按当前库存重新计算。

模型调用默认最长 90 秒（可用 `AI_TIMEOUT_MS` 调整），任务超过「等待上限 × 2 + 30 秒」仍未完成时显示可重试。任务按用户、餐桌、输入、服务端事实与模型版本缓存，缓存不占额度；重试只有新的执行预约才计数。新任务预约时清理本用户本餐桌七天前及超过数量上限的已结束/已中断任务。任务记录损坏会中止图片清理扫描，避免误删引用图片。未知单位不会沿用原数字换成 g；批量食材保留空数量，菜谱中对应项要求补填。
