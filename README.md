# 美味予你

美味予你，和家人一起决定每一餐。从 AI 搭配、分类选菜到采购、做饭和核对消耗，所有选择围绕同一餐保存。底部导航为「今天、菜谱、食材、我的」。

使用 Taro + React + TypeScript，只构建微信小程序。应用通过你自己的 HTTPS Node 服务保存共享空间、图片和用餐记录；服务端使用微信登录 `code` 换取身份，可选用兼容 OpenAI 协议的视觉模型完成真实图片识别。

## 微信开发者工具运行

在仓库根目录（包含 `package.json` 的目录）打开 PowerShell 或其他终端，使用 Node.js 24 执行：

```sh
npm ci
```

先在本地配置 AppID 和服务地址（仅写入被 Git 忽略的文件）：

```powershell
$env:WECHAT_APP_ID = '填写你的小程序AppID'
$env:TARO_APP_API_BASE = 'https://你的API域名'
npm run configure:wechat
```

然后启动编译：

```sh
npm run dev:weapp
```

等待 `Compiled successfully`，保持终端运行，再在微信开发者工具中导入仓库根目录。构建会生成 `dist/weapp/app.json` 及页面文件，修改源码后自动重新编译。只想构建一次时，执行 `npm run build:weapp`。

`project.config.json` 的 `miniprogramRoot` 应保持 `dist/weapp/`。`dist/` 不提交到 Git，新拉取的代码需要先编译。不要将 `miniprogramRoot` 改为空来绕过缺失产物的报错，详见 [找不到 app.json 的排查](docs/deployment.md#找不到-distweappappjson)。

## 运行依赖

- 微信小程序 AppID。
- 部署在阿里云服务器上的 `server/` 服务（1Panel 面板 + Docker），提供 HTTPS API；部署步骤见 [自建服务模式](docs/server.md)。
- 服务端环境变量中的微信 AppSecret、`SESSION_SECRET`，以及可选的视觉模型配置。
- 微信后台合法域名：API 域名、阿里云 OSS 域名（如果使用 OSS 存图）和 Open-Meteo 天气域名。

没有配置 `TARO_APP_API_BASE` 时小程序无法连接共享空间，会在启动页提示稍后重试。

## 已实现

- 微信登录身份、共享空间创建与切换、一次性邀请、成员角色及个人偏好。
- 首页打开小桃对话，支持文字、拍照、继续上次对话和发起本餐。
- 家人同时点菜，菜单按菜品合并并显示点菜的人。发起人或管理员可以在清单里一次定下菜单。
- 菜谱包含图片、菜名、类别、描述和做法。小桃起草描述和做法，家人可编辑后保存。
- 食材页和小桃共用一张清单，按名称记录「家里有」或「已用完」。吃过一餐后可以直接记入历史。
- 过敏原、不吃的食材和别名由餐桌统一维护。服务端校验点菜及确认菜单，历史使用当餐菜谱快照。
- 共享空间邀请分享、菜品分享、创建者转让和成员退出。
- 阿里云 OSS 图片存储（可选）与未被引用图片的自动清理。
- 全站图标使用 [Lucide](https://lucide.dev/)（ISC），构建前栅格化为透明 PNG，兼容微信小程序的图片组件。
- 六种加载与完成动效使用 SVG 绘制稿生成小程序素材，运行 `node scripts/generate-motion.cjs` 可重新生成素材。

## 验证

```sh
npm run typecheck
npm test
npm run build:weapp
npm run format:check
```

`npm test` 验证权限、邀请、版本冲突、禁忌、库存事务、防重、推荐、转盘、服务端鉴权 / 文件存储 / OSS / AI 额度与配置保护。`npm run check` 会依次执行类型检查、业务测试和微信构建。页面交互在微信开发者工具和真机中测试，清单见 [本地开发说明](docs/deployment.md#小程序交互验收)；服务端相关的验收清单见 [自建服务模式](docs/server.md#上线前验收)。

微信开发者工具启用 CLI 后，可在构建完成后运行 `npm run test:ux`。脚本使用隔离项目和模拟模型，检查小桃对话、共享菜单、食材状态和菜谱编辑。[微信界面自动化](docs/deployment.md#微信界面自动化)

## 本地配置与排查

构建会从示例模板生成被 Git 忽略的本地 `project.config.json`，保留已有设置。真实 AppID 和服务地址只保存在本地，不提交到仓库。旧版已经填写 AppID 的用户，更新前请按 [保留本地配置](docs/deployment.md#从旧版保留本地配置) 备份并恢复。

完整步骤见 [本机微信开发说明](docs/deployment.md)。服务端配置见 [自建服务模式](docs/server.md)。

## 代码与设计

- `src/pages/`：原生页面入口；`src/features/`：页面功能；`src/components/`：共享分类、菜单与表单。
- `src/domain/`：业务规则。
- `src/services/`：服务端客户端、天气和图片。
- `server/`：可自托管的 Node.js 服务（身份、共享空间、图片、可选视觉识别和清理任务）。
- `scripts/generate-icons.cjs`：从 `lucide-static` 生成 PNG 图标，修改图标清单后运行 `npm run icons`。
- `test/`：业务规则、服务端及配置保护测试。
- [实现说明](docs/architecture.md) · [素材来源](docs/assets.md)
- [业务、架构与体验改进方案](docs/improvement-plan.md)：原始评审、当前实施进度及验收边界。
- [编码代理指引](CLAUDE.md)：统一维护项目约定与交付要求。

每个独立功能分别提交，生成产物、依赖与私有配置不进入 Git。

发布 API 后运行 `npm run server:verify`，确认图片助手与当前小程序使用同一版接口，再发布小程序。图片和文字统一使用助手任务，不提供旧识图接口回退。
