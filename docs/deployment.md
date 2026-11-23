# 本机微信小程序开发

在自己的电脑上安装 Node.js 24 和微信开发者工具即可开发。本机运行 Taro 编译，微信开发者工具读取编译产物。

应用依赖你自己的 HTTPS Node 服务：微信登录、共享空间、图片和用餐记录都保存在服务端。部署自建服务和配置服务地址的步骤见 [自建服务模式](server.md)。

本次改版包含配套 API 变更，正式联调时先更新 API，再发布小程序。新版页面在完成版本握手后才允许保存，避免旧接口忽略最终菜单或库存版本。仅查看本地候选界面可使用下文的隔离自动化，不连接正式餐桌。

## 本地配置

仓库只保留 `project.config.example.json` 模板，AppID 为 `touristappid`。`npm run build:weapp` 或 `npm run dev:weapp` 会在配置缺失时生成本地 `project.config.json`，已有配置保持原样。真实 AppID 只填在这个被 Git 忽略的文件中，或通过下文的配置脚本写入，不提交到仓库。

```json
{
  "miniprogramRoot": "dist/weapp/"
}
```

以上只展示路径字段，保留文件中的其他设置。导入微信开发者工具时选择仓库根目录。

## 找不到 dist/weapp/app.json

项目使用 Taro 源码，`src/app.config.ts` 经微信构建后才会生成 `dist/weapp/app.json`。`dist/` 是被 Git 忽略的本地产物，仅修改 AppID 不会生成它。报错中的 `miniprogramRoot: "dist/weapp/"` 本身正确，保持这个值。

在含有 `package.json`、`project.config.json` 的仓库根目录打开 PowerShell，确认使用 Node.js 24，然后执行：

```powershell
npm ci
npm run build:weapp
Test-Path .\dist\weapp\app.json
```

构建成功后，最后一条应输出 `True`。回到微信开发者工具重新编译，导入目录选仓库根目录，不是 `src/` 或 `dist/weapp/`。若仍提示缺少文件，检查开发者工具中的项目路径是否就是刚才执行构建的仓库。

日常开发可以改用 `npm run dev:weapp`，等待首次 `Compiled successfully` 后再打开项目，并保持终端运行，之后修改源码会自动重新构建。构建失败时先处理终端中的第一处错误，开发者工具不会代替 Taro 编译 TypeScript / React 源码。

Windows 的 PowerShell 不使用 `WECHAT_APP_ID=... npm run ...` 这种 shell 赋值方式。需要运行配置脚本时使用以下写法，或直接编辑已被 Git 忽略的本地 `project.config.json`：

```powershell
$env:WECHAT_APP_ID = '填写你的小程序AppID'
npm run configure:wechat
npm run build:weapp
```

需要启用自建服务共享时，再设置 `TARO_APP_API_BASE`（你的 HTTPS API 地址）。配置脚本会把地址写入被 Git 忽略的 `config/environment.local.json`，不会修改模板或提交真实配置。随后按 [自建服务模式](server.md) 部署 `server/`。

```powershell
$env:TARO_APP_API_BASE = 'https://api.example.com'
npm run configure:wechat
npm run build:weapp
```

界面图标来自 [Lucide](https://lucide.dev/)，构建前会由 `scripts/generate-icons.cjs` 生成透明 PNG。修改图标清单后执行：

```sh
npm run icons
```

生成结果位于 `src/assets/icons/`，需要一起提交；日常构建不依赖图标生成工具。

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

## 小程序交互验收

通过微信开发者工具或真机检查以下流程：

- 首次打开能连接共享空间；修改菜品、库存后关闭并重新打开，数据仍在。
- 不同微信成员分别点菜、修改个人偏好；普通成员不能管理空间权限。
- 确认菜单只保存菜谱快照；完成做饭时按实际消耗扣库存，余量不足时整次操作失败，重复提交不会重复扣减。
- 拍照和相册选图后进入 AI 初稿或人工确认，确认保存后照片可再次查看；示例入口须标明示例初稿。
- 标签输入中已选项和输入框在同一区域，常用项只显示尚未添加的内容；按完成键或加号生成，保存时未添加的文字也会计入；无法识别的饮食限制有可见警示。
- 首页的待核对卡片能进入队列；补充饮食资料或核对配方后卡片消失；识别和点评显示当天剩余次数，用完时给出手动录入或明天再试的路径。
- 日期已过的餐次有提醒，可改到今天或取消；转盘候选超过 20 道时可换一批，长菜名在转盘里仍可读。
- 首页默认定位获取城市；拒绝授权后可在城市入口选择省份和城市，主动重新定位才引导打开权限设置。
- 检查 Lucide 图标在返回、下拉、搜索、心形、勾选、评分和导航处的大小与对齐，不出现文字符号图标。
- 从菜品详情分享卡片打开后能定位到对应菜品；共享空间页的邀请分享能带出昵称确认。
- 转盘结果与选中的菜品一致，抽选后主动点击才加入当餐。
- 下拉刷新能更新空间数据；断网提示保留上次内容并可重试。
- 录入菜品使用独立长编辑页；返回后草稿可恢复，保存成功或明确放弃后清理。食材名称、数量和单位直接编辑，分类与标签可展开。
- 「一起选菜」的禁忌菜不可选；菜篮角标表示大家所选的去重菜数，空菜单显示 0。连续点菜留在当前位置，清空本人选择保留家人选择，发起人整理最终菜单。
- 已有进行中餐次时，推荐页可以明确选择「加入这餐」或「新的一餐」；换一批和换一道生效。
- 库存批次可以修改名称、位置和保质期，也可以丢弃；首页会提示已过期食材；完成用餐时可以选择只记录、不扣库存。
- 确认菜单后可进入做饭模式勾选步骤；历史记录按月分组。
- 邀请分享先显示空间名称和昵称表单；已加入或邀请失效时有明确提示。
- 正文与辅助文字在系统字体放大后仍可读；主要按钮和心形、勾选、选菜按钮容易点中。
- 检查胶囊位置、底部安全区、弹窗表单和手机键盘遮挡。

城市逆解析由客户端直连 `https://api.bigdatacloud.net`；天气优先直连 `https://api.open-meteo.com` 和 `https://geocoding-api.open-meteo.com`，直连失败时自动改由自建服务 `GET /weather` 中转（该域名已在 request 合法域名中）。本地开发已在 `project.config.json` 中关闭合法域名校验（`setting.urlCheck` 为 `false`），无需在微信后台配置。真机预览或正式发布时，只需把自建 API 域名加入 request 合法域名；`api.bigdatacloud.net` 通常无法加入，此时真机城市名显示「当前位置」，天气仍可用（需先部署含 `GET /weather` 的服务端并允许其出网，自检步骤见 [部署文档](server.md#天气中转自检与真机验收)）。天气不可用时仍按季节、偏好和库存推荐。

首页默认调用 `wx.getLocation`，首次由微信询问授权；已拒绝时自动流程安静回退，手动调整使用微信原生省市列表。BigDataCloud 客户端逆解析只接收用户设备本次取得的坐标，按其 [使用要求](https://www.bigdatacloud.com/docs/article/why-is-reverse-geocoding-api-free) 不从服务器代理、不发送历史坐标；Open-Meteo 根据坐标获取天气，直连不可用时经自建服务按本次坐标或所选城市查询，服务端只做本次查询与十分钟缓存，不落盘、不与身份关联。坐标仅存本机，不写入共享空间，AI 仅接收城市和天气摘要。`app.json` 已声明 `requiredPrivateInfos: ["getLocation"]` 和位置用途；正式发布前，微信公众平台《用户隐私保护指引》需声明定位、城市解析与天气服务的外部处理用途。未配置合法域名或定位失败时，保留手动省市选择与无天气推荐。

## 微信界面自动化

安装微信开发者工具，在工具安全设置中启用 CLI/HTTP 调用。仓库已锁定 `miniprogram-automator`；先完成本地 AppID/API 构建配置，再运行：

```powershell
npm run build:weapp
$env:WECHAT_CLI = 'D:/Program Files (x86)/Tencent/微信web开发者工具/cli.bat'
npm run test:ux
```

脚本用官方 CLI 打开独立临时项目，并将 API 替换成本机随机端口。微信登录、餐桌和模型使用隔离数据，结束时关闭测试项目。开发者工具拒绝游客 AppID 时，可设置 `UX_APPID_FROM_PROJECT=1` 使用项目已有的 AppID 打开同一份隔离构建。

结果默认写入系统临时目录 `meiwei-ux-evidence`，包含界面截图、`report.json`，失败时写入 `failure.log`；可用 `UX_OUTPUT_DIR` 指定输出目录。端口冲突时设置 `UX_AUTO_PORT`。模拟模型仅验证流程、解析和数据变化，不代表真实识别或搭配质量。

每次发布前补充 320、375、390、430 宽度及大字号检查：分类栏、长菜名、搜索恢复、底部菜单、原生 tabBar、安全区和键盘；至少使用一台 iOS 和一台 Android 真机、两名真实成员，覆盖断网返回、分享冷启动、多人确认冲突、相册与定位授权。将设备、基础库、真实模型和结果记录到 [验证记录](validation.md)。

## 图片助手发布检查

项目只使用新的 `/api/assistant/start` 与 `/api/assistant/get`，不回退旧识图接口。先构建并发布当前 API，再运行 `npm run server:verify`；目标来自 `TARO_APP_API_BASE` 或本机配置。检查 `/health` 返回 `apiVersion: 2` 和 `assistant.images` 能力后，再发布小程序。健康检查通过表示接口版本已同步，图片识别质量仍以真实模型调用为准。服务尚未同步时保留输入并显示服务未就绪提示。

## Agent 首页本地检查

1. `npm run build:agent`，确认 `server/agent-lib/src/` 生成；服务端依赖需要 `npm run server:install`。
2. 配好 `AI_BASE_URL`、`AI_API_KEY`、`AI_AGENT_MODEL` 与 `AGENT_ENABLED=1`，启动 `npm run server:start`；`GET /health` 的 `features` 应包含 `agent.v1`。
3. 首页空状态不调用模型；点“还缺什么”应直接出卡片。
4. 发一条只读问题，确认 SSE 先出 `step` 再出 `token`，最终 `completed`；断网重连后从 `Last-Event-ID` 续上。
5. 让模型加一道菜，确认回执卡和空间刷新；重复发送同一 `clientRequestId` 不产生第二条用户消息。
6. 触发“完成用餐”，确认审批卡出现；点“先不扣”库存不变，点“确认扣减”只扣一次。
7. 真机检查输入框键盘遮挡、底部安全区、SSE 弱网重连、1Panel 反代是否关闭缓冲（`curl -N`）。
