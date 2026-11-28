# CLAUDE.md

本文件统一维护本仓库的编码代理指引。项目约定在这里更新；使用其他编码工具时，将本文件配置为项目指引入口。

## 表达与交付

- 使用简洁、自然、具体的中文，说明事实、动作、结果和边界；区分已验证事实、假设、建议与待确认事项。
- 编辑已有内容时保留原始事实和意图，采用最小有效修改；产品文案优先说明用户目标和操作。
- 改动前先读相关代码和 `docs/architecture.md`；涉及服务端时同时阅读 `docs/server.md`。
- 完成后检查关键盲点，仅用一段话指出最重要的 1–3 项，并加粗标记；简单任务可省略。
- 本项目由 AI 协作开发，不估算或承诺工期；计划只写可验证的步骤、完成标准和依赖。

## 项目概览

“美味予你”是一个微信小程序，使用 Taro 4 + React 18 + TypeScript，Node.js 24，只构建 `weapp`。底部导航为「今天｜菜谱｜食材」。`src/pages/` 保留轻量入口，功能在 `src/features/`。会话与轮询由 `PlannerProvider` 统一维护。

应用只使用线上共享模式：构建时 `APP_API_BASE` 指向你的 HTTPS Node 服务，小程序通过 `RemoteClient` 调用 `server/`；服务端用微信登录 `code` 换取身份，共享空间跨设备同步；可选用兼容 OpenAI Chat Completions 的视觉模型。没有本地客户端或本地数据模式。

首页以小桃对话为主。模型通过服务端受控工具点菜和搭配，食材和菜谱草稿由用户核对后保存。餐桌、家人和偏好从首页右上角打开。

主要功能包括共享餐桌、邀请、多人点菜、拍照整理、精简菜谱、食材清单和用餐记录。详见 `docs/architecture.md` 和 `docs/server.md`。

## 常用命令

| 命令                                      | 用途                                                      |
| ----------------------------------------- | --------------------------------------------------------- |
| `npm ci`                                  | 安装锁定依赖                                              |
| `npm run dev:weapp`                       | 微信小程序持续编译                                        |
| `npm run build:weapp`                     | 构建一次小程序                                            |
| `npm run typecheck`                       | TypeScript 类型检查                                       |
| `npm test`                                | 业务与服务端测试；`pretest` 会先编译共享业务代码          |
| `npm run check`                           | `typecheck` + 测试 + `build:weapp`                        |
| `npm run format` / `npm run format:check` | Prettier 写入 / 检查                                      |
| `npm run icons`                           | 从 Lucide 重新生成 `src/assets/icons/` 与 `icons.ts`      |
| `npm run build:server`                    | 将 `src/domain` 编译到 `server/lib`                       |
| `npm run build:agent`                     | 将 `server/agent/src` 编译到 `server/agent-lib`           |
| `npm run server:install`                  | 安装服务端依赖（OSS 驱动、OpenAI Agents SDK）             |
| `npm run server:start`                    | 本机调试用，启动 Node 服务（线上部署见 `docs/server.md`） |
| `npm run server:cleanup` / `:dry`         | 清理未被引用的 OSS/本地图片                               |
| `npm run configure:wechat`                | 写入本地 AppID / API 地址（仅本地文件）                   |
| `npm run test:ux`                         | 在独立微信项目和本地假数据上验证核心交互，先构建小程序    |

提交前至少运行 `npm run check` 和 `npm run format:check`。服务端相关改动还要运行 `npm test`。

## 目录与职责

- `src/domain/`：纯业务规则，不依赖 Taro、网络或存储。写操作通过 `execute`，接收 `Env` 并返回新的 `Space`。
- `src/features/`：页面功能。表单、列表和交互可以调用 context 的 `run`，但业务校验必须留在 domain。
- `src/pages/` / `services/navigation.ts`：原生路由、页面标题与参数；`components/PageFrame.tsx` 提供启动、分享、餐次上下文及浮动菜单。
- `src/services/provider.tsx`：唯一会话、前台轮询、资源操作状态与餐桌隔离；原生页面始终挂载，启动等待放在页面内。
- `src/components/DishCatalog.tsx` / `MealBasket.tsx`：共享分类列表与餐次选择，角标始终表示去重菜数，批量动作只影响本人。
- `src/styles/`：`tokens.css` 是唯一设计令牌来源，`ui.css` / `astryx.css` 放组件样式，`pages.css` / `chat.css` 放页面样式。字体使用 px，避免小屏按比例缩小触控和字号。界面遵循 Astryx，见 `docs/astryx-ui.md`。
- `src/services/client.ts`：`PlannerClient` 接口，由 `RemoteClient` 实现。
- `src/services/remote.ts`：`RemoteClient`，负责微信登录、Bearer 令牌、HTTPS API、base64 图片上传和会话缓存；不得直接访问服务器数据目录。
- `src/services/session.ts`：客户端会话类型（当前空间、成员身份、空间列表）。
- `src/services/ids.ts`：客户端请求标识生成，用于服务端防重和识别任务缓存。
- `src/services/context.tsx`：React context、`Screen` 与 `RecognitionDraft` 类型。
- `src/services/photos.ts`：示例图片、服务端图片 URL 缓存、微信选图与保存。
- `src/services/weather.ts`：Open-Meteo 天气，2 小时缓存；真机直连失败时经 `server/weather.js` 中转。`city.ts` / `city-data.ts`：自动定位、城市解析及省市选择状态。
- `server/index.js`：Node HTTP 入口，登录、API 路由、图片静态访问和错误映射。
- `server/auth.js`：微信 `code` 换 `openid`、HMAC 会话令牌。
- `server/handler.js`：接口分发、成员校验、`publicSpace` 脱敏、邀请、识别额度与任务缓存。
- `server/store.js`：单实例 JSON 文件存储与同空间串行锁。
- `server/storage.js`：图片文件保存 / 读取 / URL 生成。
- `server/weather.js`：`GET /weather` 天气中转，按坐标或省市查询 Open-Meteo，带参数校验、超时、十分钟缓存和上游限流。
- `server/assistant-model.js`：统一文字和图片模型请求、输出清洗；配方只能作为 `verified: false` 的初稿。
- `src/domain/foods.ts` / `meal-review.ts`：共享食材约束与整餐点评上下文；保持纯函数，身份及数量判断不交给模型。
- `server/meal-review.js` / `meal-review-model.js`：点评任务、缓存、额度与文本模型适配；事务与空间锁之外调用模型，不修改菜单或库存。
- `server/assistant.js` / `assistant-model.js`：整餐、菜谱、食材与做饭助手任务；`domain/meal-candidates.ts` 处理临时配方、本人选择与收藏。首页对话不再使用这套任务，旧接口只留给尚未迁移的页面。
- `server/agent/src/`：Agents SDK 运行时、工具、SQLite 会话 / 运行 / 审批 / 事件；编译到 `server/agent-lib/`，必须与 `FileStore` 同进程。
- `src/features/agent/`、`src/services/agent*.ts`：首页对话、SSE、卡片、审批与快捷动作。
- `src/domain/agent.ts`：对话消息、卡片和 run 的客户端类型；不依赖 Taro 或 Node。
- `server/agent.db`：`DATA_DIR` 下的 agent 运行态库，WAL 模式；与空间 JSON 分离。
- `src/services/useScopedState.ts`：按用户、空间和对象隔离本机未提交输入，服务端仍是正式共享数据来源。
- `server/lib/`：由 `npm run build:server` 生成，不提交。
- `server/agent-lib/`：由 `npm run build:agent` 生成，不提交。
- `test/`：`node:test`。`test/api.test.ts` 用 mock / 临时目录测试服务端，不依赖真实微信环境。
- `scripts/generate-icons.cjs`：Lucide → PNG 生成器；`src/assets/icons.ts` 为生成文件，不要手改。
- `config/index.ts`：读取 `TARO_APP_API_BASE` 或 `config/environment.local.json`，定义 `APP_API_BASE`。
- `scripts/configure-wechat.cjs` / `scripts/prepare-wechat.cjs`：生成与更新被忽略的本地微信配置，保留已有开发者工具设置。

## 不可破坏的约定

### 服务端与安全

- 身份只来自服务端用 `WECHAT_APP_ID` + `WECHAT_APP_SECRET` 换取并哈希的 `openid`，绝不使用客户端声明的 `actorId`。
- `WECHAT_APP_SECRET`、`SESSION_SECRET`、`AI_API_KEY` 只放服务器环境变量；不提交、不打印、不写进小程序包。
- 成员校验、邀请、权限和库存扣减必须在服务端完成；客户端不得直接读写 `DATA_DIR`。
- `publicSpace` 对普通成员隐藏邀请列表；`receipts`（配额、防重）永远不返回客户端，只返回当前用户当天的点评 / 助手用量计数；助手任务独立保存。
- 图片必须上传到 `spaces/<空间ID>/<内部用户ID>/`，服务端校验路径；不能引用其他空间或他人的文件。
- 首页默认通过 `wx.getLocation` 获取位置，首次由微信请求授权；已拒绝时不重复弹窗，保留原生省份、城市选择和主动重新定位。设备本次坐标仅保存在本机，不写入共享空间：城市名由客户端直连 BigDataCloud 解析，天气优先直连 Open-Meteo，直连失败时（真机不允许访问境外域名）经自建服务 `GET /weather` 按坐标或省市中转，服务端只做本次查询和短时缓存，不落盘、不与身份关联；模型仅接收城市与天气摘要。保留 `requiredPrivateInfos`，并在隐私指引中声明定位及上述外部处理用途。
- 图片存储支持 `STORAGE_DRIVER=local` 和 `STORAGE_DRIVER=oss`；OSS AccessKey、AppSecret、`SESSION_SECRET` 和 AI key 一样只放服务器环境变量，建议使用最小权限 RAM 用户。
- 视觉模型输出必须清洗：只接受白名单字段，图片地址、身份和 `verified` 由服务端决定，默认 `false`。
- 助手额度默认每位用户每个空间每天 20 次，可取 1–1000，`AI_ASSISTANT_DAILY_LIMIT=0` 表示不限（自己使用时常用）；模型请求默认等待 90 秒，可用 `AI_TIMEOUT_MS`（5000–300000）调整；请求标识要复用成功结果。模型不可用时回退人工录入。
- 单空间上限 20 位成员 / 500 道菜品；单次写入小于 900KB。
- 单实例文件存储使用临时文件 + rename 和进程内锁；多实例部署前必须替换为共享数据库 / 分布式锁。
- 不要声称已完成真实服务器或真机验收；当前环境无法运行微信开发者工具时，明确说明并让用户按 `docs/server.md#上线前验收` 验收。

### Agent 运行时

- agent 必须与 `FileStore` 在同一 Node 进程；工具写操作只能走 `store.update + execute`，模型没有直接读写空间的能力。
- 所有写工具使用 `requestId = runId:toolCallId`，复用 domain 防重回执；删除菜品、完成用餐、清理历史必须 `needsApproval: true`，审批快照只存服务端。
- `RunContext` 只放可序列化的用户、空间、对话和 run 标识；store、密钥和函数通过工具闭包注入，不能进 `RunState`。
- 对话、run、审批和事件存 `DATA_DIR/agent.db`；空间 JSON 仍是业务事实源。旧助手任务和对话不迁移。
- 模型默认关闭 thinking（百炼兼容参数 `enable_thinking: false`）；工具循环默认最多 8 轮，单次模型请求 45 秒，整轮 180 秒。
- SSE 是主通道，轮询是回退；反向代理必须关闭缓冲（`X-Accel-Buffering: no`）。
- tracing 默认关闭，不向 OpenAI 发送数据；日志不记录密钥、模型原始错误或完整 `RunState`。

### 业务规则

- 邀请 24 小时有效、使用一次、可撤销。
- 菜品编辑和删除检查 `revision`；删除同步移除当前选菜和想吃标记，已确认及历史配方快照保留。
- 饮食选项库统一维护过敏原、不吃的食材及别名。简版菜谱的菜名、描述和做法可用于匹配已知禁忌。
- 点菜按成员独立保存；确认菜单检查最新 revision 并再次校验禁忌；确认和取消不扣库存。
- AI 新菜先留在本餐 `candidates`，确认保存快照，收藏才创建家中菜谱；本餐临时禁忌与成员禁忌共用服务端判断。
- 食材清单用 `pantry.set` 保存名称与状态。已有批次用于生成初始清单。记录用餐只写入餐次和历史，食材状态由用户维护。
- 食材修改复用请求防重。菜单确认和用餐记录校验餐次版本。
- 转盘先过滤禁忌，再按等概率或想吃人数加权；抽选结果不会自动加入当餐。
- 饮食禁忌和“不吃某食材”都是硬约束；不从照片估算精确热量或提供医疗建议。

### 图标与样式

- 界面图标统一使用 Lucide，禁止再用 `♥ / ✓ / ＋ / ›` 等文字符号或 emoji 当按钮图标。
- 新图标：在 `scripts/generate-icons.cjs` 的清单中加入 Lucide 名称和颜色 → `npm run icons` → 在组件中使用 `IconName`。提交生成的 PNG 与 `src/assets/icons.ts`。
- 微信小程序对 SVG / Data URI 支持不稳定，Taro 配置使用 `imageUrlLoaderOption.limit: -1` 强制输出 PNG 文件；不要改成内联。
- 共享 UI 组件在 `src/components/ui.tsx`，按 Astryx 组件集原生实现：`Button`、`IconButton`、`Badge`、`Token`、`Banner`、`EmptyState`、`Heading`、`Text`、`Section`、`List` / `ListItem`、`Field`、`TextInput`、`TextArea`、`BottomSheet`、`ToggleButton` / `ToggleButtonGroup`，以及由它们组合的 `FormSheet`。不要新增 `Primary`、`Tag`、`Empty` 这类旧封装。
- 做饭和完成页的主操作放在 `.sticky-bar`。写操作失败用 `Banner status="error"` 保留提示与下一步。
- 主链路的「返回这一餐」用 `p.goBackTo('meal')` 回退到页面栈中最近的餐次页，不要用 `p.go('meal')` 反复压栈。
- 不要在 `<Text>` 中嵌套 `<Icon>`、`<View>`、`<Tag>` 或 `<Button>`（微信 WXML 不支持）；用 `View` / `icon-text` 包一层。

### 风格

- 代码使用 Prettier：无分号、单引号、100 列、ES5 trailing comma、`endOfLine: auto`。
- 代码标识符和类型用英文；用户文案、文档和提交说明用中文。
- 类型只使用小程序与 Node 类型；不要在 `src/` 引入 Node 专属 API。
- 表单里用户可见的错误要清晰、可操作；业务错误优先由 domain / 服务端给出。
- 界面不展示“自建服务/云端/同步/服务地址/环境变量”等开发配置文案；使用用户能理解的生活化表达。

## 常见改动路径

- **新增业务动作**：在 `src/domain/index.ts` 实现并加测试，食材规则在 `pantry.ts`。核对 `RemoteClient` 和实际页面入口。
- **新增服务端接口**：在 `server/handler.js` 增加 action，在 `server/index.js` 增加路由，在 `src/services/remote.ts` 增加客户端方法，并同步 `PlannerClient`；补充 `test/api.test.ts`。Agent 接口直接走 `server/agent/src/http.ts`，不经过 `handler.js`。
- **新增 agent 工具**：在 `server/agent/src/tools/` 定义 zod 参数与 `ok/error` 返回；写操作接 `runCommand` 和 requestId，高危工具加 `needsApproval` 与预览；补 `test/agent-tools.test.ts`。
- **新增页面**：扩展 `Screen` 与 `services/navigation.ts`，在 `app.config.ts` 注册 `src/pages/` 入口和页面配置，使用 `PageFrame` 包装功能组件；补路由回归。
- **新增图标**：更新生成器清单并运行 `npm run icons`，不要直接改 `icons.ts`。
- **服务器部署 / 配置**：线上只有一种部署方式——阿里云服务器上的 1Panel（面板地址只记在本地，不写入仓库）。在面板「系统 → 文件」用上传对话框把发布包放到 `/opt/meiwei-yuni/incoming/`，在面板「终端」解压到 `preflight/`、`sha256sum -c manifest.sha256`、Docker 隔离冒烟、备份 `app`/`data`、复制文件并写 `release.json`，然后重启 `meiwei-yuni-api` 容器，最后验证 `/health` 与 `/weather`。完整步骤见 `docs/server.md`。本地配置脚本只改被忽略的 `project.config.json` 与 `config/environment.local.json`。
- **部署经验**：发布包用 1Panel 文件上传传输，不要在网页终端里粘贴 base64 分块（慢、易断、需要人工逐段核对）。服务器 `/root/.bash_history` 记录了上一次发布的完整命令，操作前先查看。面板终端输出可用浏览器 DOM（`.xterm-rows`）读取。compose 把 `./app` 挂载进容器，替换文件后必须重启容器才会加载新代码。
- **改界面文案**：先对照 `docs/copywriting.md`（说人话原则与 AI 腔黑名单），只改用户可见中文，保持事实与功能含义不变。

## Git 约定

- 按小功能点拆分提交，一个提交只表达一件事；提交说明使用 `feat:` / `fix:` / `docs:` / `chore:` 前缀。
- 提交前检查当前分支，直接在主分支编辑和提交，除非用户明确要求创建分支。
- 提交前检查 `git diff --cached`，只包含当前功能的文件；push、创建 PR 和合并按用户明确授权执行。
- 不提交 `node_modules/`、`dist/`、`server/lib/`、`server/data/`、`project.config.json`、`project.private.config.json`、`config/*.local.json`、`.env*`。
- 不提交真实 AppID、服务地址之外的私有设置、AppSecret、AI 密钥或截图等本地产物。

## 参考

- `docs/architecture.md`：业务规则与服务端架构。
- `docs/server.md`：线上部署（唯一方式）、需要用户提供的配置、真实环境验收。
- `docs/copywriting.md`：界面文案「说人话」原则与 AI 腔黑名单。
- `docs/deployment.md`：本机微信开发、配置与交互验收。
- `docs/validation.md`：最近一次本地验证记录。
- `docs/astryx-ui.md`：Astryx 组件映射、样式令牌与页面结构约定。
- `docs/assets.md`、`THIRD_PARTY_NOTICES.md`：素材与 Lucide 许可。
