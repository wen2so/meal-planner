# 视觉素材

主色、留白、卡片和四个底部导航延续评审原型，产品名称统一为“美味予你”。菜品摄影作为明确标识的本地示例和缺省示意图，来自 Unsplash 的以下图片：

- `https://images.unsplash.com/photo-1547592180-85f173990554`：三文鱼与时蔬拼盘。
- `https://images.unsplash.com/photo-1512621776951-a57141f2eefd`：蔬菜碗。
- `https://images.unsplash.com/photo-1547592166-23ac45744acd`：浓汤。
- `https://images.unsplash.com/photo-1511690743698-d9d85f2fbf38`：牛油果沙拉。

界面图标使用 [Lucide](https://lucide.dev/)（ISC 许可，许可文本见 [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)），由 `scripts/generate-icons.cjs` 从 `lucide-static` 生成高分辨率透明 PNG，位于 `src/assets/icons/`，通过微信小程序的图片组件加载。修改图标清单后运行 `npm run icons`；日常构建不需要图标生成工具，也不依赖小程序对 SVG 或 Data URI 的兼容性。

用户录入菜品可以替换示例照片，新建的共享空间不会自动添加示例菜品和库存。
