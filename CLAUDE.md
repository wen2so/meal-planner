@AGENTS.md

# CLAUDE.md

以上 `AGENTS.md` 是本仓库的共享规范，以下只补充 Claude Code 的工作方式。

## 项目速览

- 微信小程序：Taro 4 + React 18 + TypeScript，Node.js 24，只构建 `weapp`。
- 只使用线上共享模式：`APP_API_BASE` 指向自建 HTTPS Node 服务，客户端通过 `RemoteClient` 调用 `server/`。
- 入口：`src/pages/index/index.tsx`；页面在 `src/features/`，规则在 `src/domain/`，客户端在 `src/services/`，服务端在 `server/`。
- 界面图标统一使用 Lucide；生成器为 `scripts/generate-icons.cjs`，产物为 `src/assets/icons/` 与 `src/assets/icons.ts`。

## 每次改动前

1. 先读相关代码和 `docs/architecture.md`；涉及服务端时读 `docs/server.md`。
2. 修改后运行：

```sh
npm run check
npm run format:check
```

3. 涉及服务端或图标时额外确认：
   - `npm test` 会通过 `pretest` 执行 `npm run build:server`，确保 `server/lib` 是最新的。
   - 改图标清单后运行 `npm run icons`，提交 PNG 与 `icons.ts`；不要手改 `icons.ts`。
   - 不要把 AppSecret、`SESSION_SECRET`、AI key 或真实服务端配置写进模板、日志或提交。

## Claude 专属约定

- **直接在主分支工作**：用户明确要求过不要创建分支，直接在主分支编辑和提交。
- **按小功能点提交**：一个提交只做一件事；提交说明用 `feat:` / `fix:` / `docs:` / `chore:` 前缀。提交前检查 `git diff --cached`，不要夹带生成的 `dist/`、`node_modules/`、`server/data/`、本地配置或密钥。
- **不要伪造验收**：当前环境无法运行微信开发者工具、真实服务器或真机；没有实际跑过的功能要明确说“未在真实环境验收”，并指向 `docs/server.md#上线前验收`。
- **用户可见文案用中文**；代码标识符、类型和注释中的技术名词保留英文。
- **复用共享原语**：按钮、链接、标签、空状态、表单优先用 `src/components/ui.tsx`；图标用 `Icon`，不要在 `<Text>` 里嵌 `<Icon>` / `<View>` / `<Tag>`。
- **服务端安全**：身份只来自微信 `code` 换取并哈希的 `openid`；客户端不得直接访问服务器数据目录；视觉模型输出必须当作待确认初稿。
- **界面不要出现开发文案**：不显示“自建服务 / 云端 / 同步 / 服务地址 / 环境变量”等词，使用用户能理解的生活化表达。
- **提交前检查分支**：如果用户没有特别要求，保持在主分支；不要自行 push、开 PR 或合并。

## 快速定位

- 业务动作：`src/domain/index.ts`、`src/domain/inventory.ts`
- 服务端客户端：`src/services/client.ts`、`src/services/remote.ts`、`src/services/session.ts`
- 服务端：`server/index.js`、`handler.js`、`auth.js`、`store.js`、`storage.js`、`vision.js`
- 页面：`src/features/*.tsx`
- 配置：`config/index.ts`、`scripts/configure-wechat.cjs`、`scripts/prepare-wechat.cjs`
- 测试：`test/*.test.ts`（服务端测试在 `test/api.test.ts`）

## 常用文档

- [实现说明](docs/architecture.md)
- [自建服务模式](docs/server.md)
- [本机开发与验收](docs/deployment.md)
- [验证记录](docs/validation.md)
