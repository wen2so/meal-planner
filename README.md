# 食刻 · 家庭共享菜单

按照已评审的 12 页原型实现的微信小程序。Taro + React + TypeScript，一套页面编译微信小程序与 H5；CloudBase 云函数负责身份、协作和数据写入。

```sh
npm ci
npm run dev:h5
npm run build:weapp
```

在微信开发者工具中导入仓库目录，编译产物位于 `dist/weapp`。`touristappid` 仅用于无凭据的本地体验；正式部署需要自己的微信 AppID 和云开发环境。不要提交密钥、私人配置或生成产物。

当前开发按独立功能分次提交。每个功能提交包含实现及对应验证。完整部署说明与功能清单会随实现补全。
