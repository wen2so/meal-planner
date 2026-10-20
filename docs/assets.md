# 视觉素材

主色、留白、卡片和四个底部导航延续评审原型，产品名称统一为“美味予你”。菜品摄影作为明确标识的本地示例和缺省示意图，来自 Unsplash 的以下图片：

- `https://images.unsplash.com/photo-1547592180-85f173990554`：三文鱼与时蔬拼盘。
- `https://images.unsplash.com/photo-1512621776951-a57141f2eefd`：蔬菜碗。
- `https://images.unsplash.com/photo-1547592166-23ac45744acd`：浓汤。
- `https://images.unsplash.com/photo-1511690743698-d9d85f2fbf38`：牛油果沙拉。

界面图标由 `scripts/generate-icons.cjs` 中的 SVG 路径绘制，导出为三倍尺寸透明 PNG，便于微信小程序和 H5 使用。执行该脚本需要 Chromium，可通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定其位置。

用户录入菜品可以替换示例照片。云端新空间不自动创建任何示例成员、菜品或库存。
