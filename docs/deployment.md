# 本机微信小程序开发

在自己的电脑上安装 Node.js 24 和微信开发者工具即可开发。本机运行 Taro 编译，微信开发者工具读取编译产物；不需要云电脑，也不需要开通微信云开发。

默认使用本地存储，可体验菜品、示例成员协作、点菜、推荐规则、转盘、库存和采购流程。真实跨设备同步和真实 AI 识别需要后端服务，当前本地模式不提供这些能力。

## 本地配置

仓库只保留 `project.config.example.json` 模板，AppID 为 `touristappid`。`npm run build:weapp` 或 `npm run dev:weapp` 会在配置缺失时生成本地 `project.config.json`，已有配置保持原样。真实 AppID 只填在这个被 Git 忽略的文件中，或通过下文的配置脚本写入，不提交到仓库。

```json
{
  "miniprogramRoot": "dist/weapp/"
}
```

以上只展示路径字段，保留文件中的其他设置。导入微信开发者工具时选择仓库根目录。

## 找不到 dist/weapp/app.json

项目使用 Taro 源码，`src/app.config.ts` 经微信构建后才会生成 `dist/weapp/app.json`。`dist/` 是被 Git 忽略的本地产物，仅修改 AppID 或运行 H5 构建不会生成它。报错中的 `miniprogramRoot: "dist/weapp/"` 本身正确，保持这个值。

在含有 `package.json`、`project.config.json` 的仓库根目录打开 PowerShell，确认使用 Node.js 24，然后执行：

```powershell
npm ci
npm run build:weapp
Test-Path .\dist\weapp\app.json
```

构建成功后，最后一条应输出 `True`。回到微信开发者工具重新编译，导入目录选仓库根目录，不是 `src/`、`dist/h5/`，也不是 `dist/weapp/`。若仍提示缺少文件，检查开发者工具中的项目路径是否就是刚才执行构建的仓库。

日常开发可以改用 `npm run dev:weapp`，等待首次 `Compiled successfully` 后再打开项目，并保持终端运行，之后修改源码会自动重新构建。构建失败时先处理终端中的第一处错误，开发者工具不会代替 Taro 编译 TypeScript / React 源码。

Windows 的 PowerShell 不使用 `WECHAT_APP_ID=... npm run ...` 这种 shell 赋值方式。需要运行配置脚本时使用以下写法，或直接编辑已被 Git 忽略的本地 `project.config.json`：

```powershell
$env:WECHAT_APP_ID = '填写你的小程序AppID'
npm run configure:wechat
npm run build:weapp
```

`cloudfunctionRoot` 用来指定供开发者工具上传部署的云函数源码目录。本地模式不使用云函数，无需这个字段，可以直接删除；也不需要云环境 ID 或云电脑。不要设置 `TARO_APP_CLOUD_ENV`；如果之前设置过，清除该环境变量及本地 `config/environment.local.json` 中的 `cloudEnv`，再重新构建。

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

## 可选后端代码

仓库中的云端代码当前不启用，本地启动不需要安装或部署云函数。保留的接入说明见 [可选云端接入](cloud-optional.md)。
