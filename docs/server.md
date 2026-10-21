# 自建服务模式

本地模式不需要任何服务器。把 `server/` 部署到你的云服务器并配置服务地址后，应用自动切换到自建服务模式：微信登录身份、共享空间跨设备同步、图片上传，以及可选的视觉模型识别。

服务端只使用 Node.js 内置模块，不依赖数据库或特定云厂商。默认把空间 JSON 和图片保存在服务器目录；也可以把 `STORAGE_DIR` 指向你已有云存储的挂载目录。若要多实例部署，需要把 `server/store.js` 换成共享数据库并加分布式锁。

## 需要你准备的配置

| 配置                                      | 是否必需 | 用途                                                                                        |
| ----------------------------------------- | -------- | ------------------------------------------------------------------------------------------- |
| 微信小程序 AppID                          | 必需     | 客户端本地配置，同时作为服务端环境变量                                                      |
| `WECHAT_APP_SECRET`                       | 必需     | 服务端用登录 `code` 换取 `openid`；只放在服务器环境变量                                     |
| `SESSION_SECRET`                          | 必需     | 至少 24 个字符，用于签发和校验登录令牌                                                      |
| HTTPS API 域名                            | 必需     | 例如 `https://api.example.com`；加入微信小程序 request / uploadFile / downloadFile 合法域名 |
| `DATA_DIR`                                | 可选     | 空间 JSON 目录，默认 `server/data`                                                          |
| `STORAGE_DIR`                             | 可选     | 图片目录，默认 `DATA_DIR/storage`；可指向挂载的云存储                                       |
| `PUBLIC_BASE_URL`                         | 建议     | 生成图片 URL 的对外地址；应等于 HTTPS API 域名                                              |
| `AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY` | 可选     | 兼容 OpenAI Chat Completions 的视觉模型；密钥只放服务器                                     |

AppID 不是密钥，可以写入本地配置；`WECHAT_APP_SECRET`、`SESSION_SECRET` 和 `AI_API_KEY` 不要提交到 Git，也不要发在聊天里。

## 部署步骤

1. 在微信公众平台注册小程序并拿到 AppID；在「开发管理 → 开发设置」生成 AppSecret。
2. 把仓库放到云服务器（Node.js 18 或以上）：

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

生产环境建议用 systemd、pm2 或容器托管，并由 Nginx / Caddy 提供 HTTPS 反向代理。服务本身只监听 HTTP，必须把对外入口配置为 HTTPS。

5. 在小程序端配置服务地址（本地文件，不提交）：

```powershell
$env:WECHAT_APP_ID = 'wx你的AppID'
$env:TARO_APP_API_BASE = 'https://api.example.com'
npm run configure:wechat
npm run build:weapp
```

6. 在微信公众平台后台把 `https://api.example.com` 加入 request、uploadFile、downloadFile 合法域名。天气仍使用 `https://api.open-meteo.com` 和 `https://geocoding-api.open-meteo.com`，也需要加入 request 合法域名。本地开发者工具已关闭域名校验。

7. 用微信开发者工具导入仓库根目录，真机预览并测试登录、共享空间和图片。

## 服务端接口

- `POST /api/login`：`{ code }`，返回短期登录令牌和内部用户 ID。
- `POST /api/bootstrap`：返回当前用户的空间摘要与当前空间完整数据。
- `POST /api/space/create` / `POST /api/space/get`：创建或读取空间。
- `POST /api/execute`：`{ spaceId, command, data }`，执行与本地模式相同的业务动作。
- `POST /api/recognize`：`{ spaceId, kind, photo, requestId }`，生成待确认识别初稿。
- `POST /api/upload`：`{ spaceId, data(base64), ext }`，保存图片并返回文件 ID 与 URL。
- `GET /uploads/spaces/...`：读取图片；路径不可枚举，图片 URL 不做签名。
- `GET /health`：健康检查。

所有业务请求使用 `Authorization: Bearer <token>`。令牌由 `SESSION_SECRET` 做 HMAC-SHA256 签名，默认 30 天有效；过期后客户端会用新的 `Taro.login()` code 自动重新登录。

## 数据与安全边界

- 服务端只信任 `WECHAT_APP_ID` + `WECHAT_APP_SECRET` 换取到的 `openid`；不接收客户端声明的成员身份。
- 每个空间一个 JSON 文件，写入使用临时文件 + rename；同一空间的修改用进程内队列串行化。单实例部署可用，多实例需要共享数据库。
- 单空间上限 20 位成员 / 500 道菜品；单次写入小于 900KB。历史快照、库存流水和防重记录会持续增长，接近上限前先备份。
- `publicSpace` 对普通成员隐藏邀请列表；`receipts`（AI 额度、任务状态、防重记录）不返回客户端。
- 图片必须上传到 `spaces/<空间ID>/<内部用户ID>/`，服务端校验路径；不能引用其他空间或他人的文件。
- 识别结果只作为 `verified: false` 的初稿，不能自行保存菜品、写入图片地址或标记为已核对；用户确认后才进入正式数据。
- 每位用户每个空间每天最多 20 次模型请求；同一请求标识复用成功结果。模型失败会提示手动录入。
- 图片会发送给你配置的视觉模型服务商。请按实际用途在小程序隐私保护指引中说明相机、相册和图片处理用途；不要将识别结果当作医疗诊断。
- 服务端不会打印请求令牌、AppSecret 或 AI key。日志只记录非敏感错误。

## 备份与迁移

- 备份 `DATA_DIR`（空间 JSON）和 `STORAGE_DIR`（图片），两者应一起备份。
- 空间 JSON 是普通 UTF-8 文件，可直接复制；恢复时保持文件名为 `<空间ID>.json`。
- 本地模式数据保留在当前设备；自建服务模式下可在共享空间页显式导入本地菜品与库存。

## 上线前验收

- 两个真实微信用户通过邀请加入同一空间，核对空间隔离、角色权限和约 12 秒的前台同步。
- 两人分别点菜，确认不会覆盖彼此选择；移除成员后，该账号不能继续读取或写入旧空间。
- 上传自己的照片，确认另一名空间成员能看到保存后的菜品图；服务端返回的图片 URL 可访问。
- 分别试成品照片、菜谱截图、食材照片；核对模型不可用、额度用完、失败重试和手动录入回退。识别结果不应自动写入菜单。
- 完成采购与做饭，重复点击不会重复入库或重复扣减；库存不足时整次扣减失败。
- 检查真机状态栏、胶囊、底部安全区、相机 / 相册授权、键盘遮挡和分享卡片。

## 常见问题

- **提示「服务连接失败」**：检查 `TARO_APP_API_BASE` 是否是 HTTPS、有没有尾随斜杠、服务器是否运行、Nginx 是否转发到 `PORT`，以及域名是否加入微信合法域名。
- **提示「微信登录失败」**：服务端 `WECHAT_APP_ID` / `WECHAT_APP_SECRET` 是否与当前小程序一致；AppSecret 只能放服务器。
- **提示「登录已过期」**：客户端会自动重新登录一次；若仍失败，检查 `SESSION_SECRET` 是否稳定（重启后不改变）。
- **图片显示不出来**：检查 `PUBLIC_BASE_URL`、`STORAGE_DIR` 权限、Nginx 是否代理 `/uploads/`，以及图片 URL 是否使用 HTTPS。
- **提示「共享空间数据损坏」**：先备份 `DATA_DIR`，检查对应 JSON 是否完整；不要直接删除全部数据。
- **AI 识别不可用**：在服务器环境变量补齐 `AI_BASE_URL`、`AI_MODEL`、`AI_API_KEY`，或继续使用示例 / 人工录入。
