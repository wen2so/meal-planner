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

`cloudfunctionRoot` 用来指定供开发者工具上传部署的云函数源码目录。本地模式不使用云函数，无需这个字段，可以直接删除；也不需要云环境 ID 或云电脑。

旧的 `TARO_APP_CLOUD_ENV`、根目录 `.env` 中对应配置和 `config/environment.local.json` 都可以删除。应用不读取这些配置，遗留文件不会影响启动；原本地配置文件仍被 Git 忽略，避免误提交，不会自动删除其中的个人内容。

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

- 首次打开出现明确的本地体验标识；修改菜品、库存后关闭并重新打开，数据仍在。
- 切换成员分别点菜、修改个人偏好；普通成员不能管理空间权限。
- 确认菜单只保存菜谱快照；完成做饭时按实际消耗扣库存，余量不足时整次操作失败，重复提交不会重复扣减。
- 拍照和相册选图后进入人工填写，确认保存后照片可再次查看；示例入口须显示示例初稿。
- 转盘结果与选中的菜品一致，抽选后主动点击才加入当餐。
- 检查胶囊位置、底部安全区、弹窗表单和手机键盘遮挡。

天气请求使用 `https://api.open-meteo.com` 和 `https://geocoding-api.open-meteo.com`，需按微信后台要求配置请求合法域名；天气不可用时仍按季节、偏好和库存推荐。
