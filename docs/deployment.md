# 微信云端接入

本地体验已可独立运行。云端代码已实现，并通过使用内存存储及模拟视觉服务的接口测试；尚未在真实微信 AppID、云环境和模型服务中部署验收。

## 配置与构建

在微信公众平台注册自己的小程序，创建关联的微信云开发环境。AppID 和云环境 ID 可以用于公开配置；模型密钥只放入云函数环境变量。

```sh
npm ci
WECHAT_APP_ID=wx你的AppID TARO_APP_CLOUD_ENV=你的云环境ID npm run configure:wechat
npm run build:weapp
npm run build:cloud
npm ci --prefix cloudfunctions/api
```

仓库只保留 AppID 为 `touristappid` 的 `project.config.example.json` 模板。微信构建会在本地配置缺失时生成 `project.config.json`，已有配置保持原样。配置脚本校验格式后更新本地文件中的 AppID，以及 `config/environment.local.json` 中的云环境 ID；这两个文件均被 Git 忽略，真实 AppID 不提交到仓库。也可以仅通过 `TARO_APP_CLOUD_ENV=环境ID npm run build:weapp` 指定构建配置。未指定云环境时运行本地模式；H5 始终运行本地模式。

在微信开发者工具中导入仓库根目录。`miniprogramRoot` 指向 `dist/weapp/`，`cloudfunctionRoot` 指向 `cloudfunctions/`。不要直接将 H5 文件上传为小程序。

## 从旧版保留本地配置

旧版曾跟踪 `project.config.json`。如果已经在旧版文件中填写 AppID 或调整开发者工具设置，请先在仓库外备份，再拉取更新，最后恢复为本地配置。PowerShell 中在仓库根目录执行：

```powershell
Copy-Item .\project.config.json ..\meiwei-yuni.project.config.backup.json
git restore -- project.config.json
git pull --ff-only
Copy-Item ..\meiwei-yuni.project.config.backup.json .\project.config.json
git check-ignore project.config.json
```

最后一条应输出 `project.config.json`，表示恢复的配置已被忽略。后续编译不会覆盖它；备份也放在仓库外。

## 数据库与文件

1. 在目标云环境创建集合 `spaces`，选择“仅管理端可读写”。客户端通过 `api` 云函数访问，不能直连数据库修改成员或库存。
2. 云存储保持“仅创建者可读写”。客户端上传到 `spaces/<空间ID>/<内部用户ID>/`；云函数校验空间权限和文件归属后，为共享菜品生成临时图片 URL。
3. 右键 `cloudfunctions/api`，上传并部署，选择云端安装依赖。上传前必须运行 `npm run build:cloud`，生成的 `lib/` 不提交到 Git。
4. 云函数运行时选择 Node.js 18 或以上，支持内置 `fetch`；将超时配置为 60 秒。视觉请求本身在 25 秒时取消。
5. 允许天气与城市搜索请求域名 `https://api.open-meteo.com`、`https://geocoding-api.open-meteo.com`，并按微信后台要求填写实际图片处理用途。天气失败时退回季节、偏好和库存推荐。

云函数从 `getWXContext().OPENID` 派生内部用户 ID，不接收客户端声明的身份。微信号、昵称都不用于鉴权。首次云端登录创建空空间，未导入本地体验中的示例菜品、示例成员或示例库存。

## 视觉服务

在 **云函数环境变量** 中配置：

| 名称          | 内容                                                                    |
| ------------- | ----------------------------------------------------------------------- |
| `AI_BASE_URL` | 兼容 OpenAI Chat Completions 协议的 HTTPS API 根地址，通常以 `/v1` 结尾 |
| `AI_MODEL`    | 供应商支持图片输入的模型名                                              |
| `AI_API_KEY`  | 供应商密钥，仅在云函数设置中输入                                        |

模型需支持 `image_url` 的 JPEG / PNG / WebP Data URL 输入。不同服务的模型名、配额和计费由供应商决定，切换服务后应先用一张图片验证兼容性。

图片限制 6MB；每位用户在每个空间每天最多 20 次模型请求。成功的同一请求标识复用结果；额度和任务状态在数据库事务中更新。模型结果不执行工具操作，不能自行保存菜品，且 `verified` 永远保持 `false`，直到用户核对确认。

## 上线前的真实环境验收

- 两个真实微信用户通过邀请加入同一空间，核对空间隔离、角色和 12 秒前台同步。
- 两人分别点菜，确认不会覆盖彼此的选择；移除成员后，该账号不能读取旧空间。
- 上传自己的照片，确认另一名空间成员能够查看保存后的菜品图。
- 核对三类图片输入、模型不可用、额度限制与失败重试；不应自动写入菜单。
- 完成采购和做饭，重复点击不会重复入库、不会重复消耗，库存不足时应阻止扣减。
- 验证真实设备的状态栏、胶囊、安全区、相机/相册授权与分享卡片。

这些检查依赖后续提供的微信配置，本次本地和浏览器验证不替代它们。

## 初版的数据边界

当前一个共享空间保存在一个文档中，所有修改在该文档的数据库事务内完成，适合小规模家庭使用。单空间上限 20 位成员、500 道菜品，云端写入另有限制 900KB，以留出调用响应空间。历史快照、库存流水和防重记录会增长；达到上限时应先备份，并将实体拆分为独立集合后迁移。此限制不会通过清除防重记录来绕过。
