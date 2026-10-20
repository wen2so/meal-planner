# 美味予你

美味予你，与你一起发现每一餐的美好。支持多人共享菜单、拍照识菜、一起点菜和趣味转盘，并结合天气、季节、口味偏好与食材库存智能推荐菜品，让选菜、做饭和分享美味变得简单又有趣。

使用 Taro + React + TypeScript，一套页面编译微信小程序与 H5；CloudBase 云函数负责正式身份、共享数据与图片识别。界面按已评审的暖白、深绿原型实现。

![美味予你实际页面](docs/screenshots/overview.png)

## 本地体验

需要 Node.js 24（见 `.node-version`）。

```sh
npm ci
npm run dev:h5
```

打开命令输出的开发地址，建议使用手机尺寸查看。无需微信 AppID 或模型密钥，首次运行载入明确标识的示例菜品、成员和库存，修改自动保存在当前设备；刷新后继续使用。共享空间内可以切换示例成员，验证各自的选择与权限。

本地模式不提供真实微信登录、跨设备同步或真实图片识别。示例识别使用预置初稿；自己的照片可以进入人工录入。云端模式的登录、同步、图片上传与视觉接口已经实现，但仍需配置后做真实微信环境验收。

## 已实现

- 共享空间创建与切换、一次性邀请、成员角色及个人偏好。
- 菜品手动录入、照片录入、搜索分类、编辑版本检查、归档和想吃清单。
- 成品照片、菜谱截图与食材照片的确认流程；可配置的后端视觉服务、请求复用和每日额度。
- 当餐成员、独立点菜、菜单确认、调整与取消、配方快照。
- 天气、时令、饮食偏好、临期食材、近期重复与库存约束推荐。
- 等概率 / 加权转盘，候选与结果记录，主动加入当餐。
- 批次库存、日期提醒、盘点、库存变动流水。
- 按菜品份数汇总缺料、实际采购确认入库。
- 做完后核对消耗、原子扣减、防重复提交、评价和历史回看。
- 旧品牌存储迁移、异常数据保留与恢复入口、当前空间备份导出。

## 验证

```sh
npm run typecheck
npm test
npm run build:weapp
npm run build:h5
npm run test:e2e
npm run format:check
```

`npm test` 会先编译共享业务规则，再验证权限、邀请、版本冲突、禁忌、库存事务、防重、推荐与接口边界。浏览器测试覆盖从推荐到实际消耗的闭环、菜品维护、照片确认、成员切换、转盘及数据恢复。首次运行浏览器测试如缺少 Chromium，执行 `npx playwright install chromium`；已有系统 Chromium 会自动复用。

## 微信接入

```sh
WECHAT_APP_ID=wx你的AppID TARO_APP_CLOUD_ENV=你的云环境ID npm run configure:wechat
npm run build:weapp
npm run build:cloud
npm ci --prefix cloudfunctions/api
```

在微信开发者工具中导入仓库根目录。构建会从示例模板生成被 Git 忽略的本地 `project.config.json`，保留已有设置。真实 AppID 只保存在本地，模型密钥只在云函数环境变量中设置，不提交到仓库。旧版已经填写 AppID 的用户，更新前请按 [保留本地配置](docs/deployment.md#从旧版保留本地配置) 备份并恢复。

完整步骤及尚需真机验收的项目见 [微信云端接入](docs/deployment.md)。

## 代码与设计

- `src/features/`：页面功能。
- `src/domain/`：本地与云端共用的业务规则。
- `src/services/`：持久存储、云调用、天气和图片。
- `cloudfunctions/api/`：微信身份、数据库事务和视觉接口。
- `test/`：规则与接口测试；`test/e2e/`：浏览器流程测试。
- [实现说明](docs/architecture.md) · [素材来源](docs/assets.md)

每个独立功能分别提交，生成产物、依赖、私有配置与密钥不进入 Git。
