# Astryx 界面系统

本项目界面按 Astryx 设计系统重建，主题为官方 **matcha**（`@astryxdesign/theme-matcha@0.7.17`）的浅色值。

Astryx 官方组件是 React DOM + StyleX 的 Web 组件，不能直接运行在微信小程序的 WXML 运行时里；官方 `@astryxdesign/core` 要求 React 19，而当前 Taro 4.3 的 React 渲染器要求 React 18。故这里按 Astryx 的组件名称、props、变体和 matcha 设计令牌，在 Taro 组件与 WXSS 上做了原生实现；主题包只作为令牌来源，不进入小程序依赖。

## 主题

- 颜色：`#f0f0e0` 米绿底色、白色表面、`#3e481d` 深橄榄强调色、`#5a6b2a` 次级文字、`#dce3ce` 边框。
- 间距：matcha 的 1.5× 刻度（3 / 6 / 9 / 12 / 18 / 24 / 30 / 36 / 42 / 48 …px）。
- 圆角：`6 / 12 / 18 / 42px`，对话气泡与输入框为 `28px`，按钮为胶囊。
- 字体：正文 `DM Sans` → 系统中文字体；标题 `Playwrite US Trad` → Georgia / Songti SC / Noto Serif / SimSun 衬线回退。Astryx 不加载字体文件，本项目也没有为小程序打包字体。
- 动效：fast 125ms、medium 300ms，`--ease-standard` / `--ease-entrance` / `--ease-exit`。

## 组件

组件在 `src/components/ui.tsx`，名称与 Astryx 对齐：

- `Button`：`variant="primary" | "secondary" | "ghost" | "destructive"`，`size="sm" | "md"`，支持 `icon`、`block`、`isDisabled`、`openType`。
- `IconButton`：只有图标，`label` 即无障碍名称。
- `Badge`、`Token`：状态与短标签；不要用 Badge 表示普通元数据。
- `Banner`：常驻提示，`status` 必填，动作放在 `endContent`。
- `EmptyState`：插画 + 标题 + 说明 + `actions`。
- `Heading`：`level` 决定文档层级，视觉由类型刻度决定。
- `Text`：`type="body" | "large" | "label" | "supporting" | "display-*"`，`tone`、`weight` 控制强调。
- `Section`：页面区域容器；标题用 `Heading`，成组内容用 `List`。
- `List` / `ListItem`：密排信息用行 + 分隔线，不逐项套卡片。
- `Card`：只用于自包含的小部件。
- `Field`、`TextInput`、`TextArea`：受控输入与校验状态。
- `BottomSheet`：底部面板；`FormSheet` 是由它和表单组件组合出的应用级表单面板。
- `ToggleButton` / `ToggleButtonGroup`：筛选胶囊与互斥分段。
- `Avatar`：成员首字头像。
- `ChatMessage` / `ChatMessageBubble` / `ChatSystemMessage`：小桃对话的消息结构。
- `ChatToolCalls`：折叠展示本次运行调用过的工具，步骤来自服务端 `step` 事件；重新打开对话时回放已保存的运行事件。

## 小桃对话

- 顶部上下文行显示当前餐次；右侧的胶囊图标开始新对话。
- “新对话”清空当前屏幕并让下一条消息创建新的服务端会话；旧会话仍保留在服务端记录里，不在界面上展示。
- 工具调用显示工具名称、进行中 / 完成状态；工具结果继续用业务卡片呈现，不把模型原始输出直接暴露。

## 样式

- `src/styles/tokens.css`：唯一的令牌来源（颜色、间距、圆角、阴影、动效、字号）。
- `src/styles/ui.css`：重置、布局工具与底层组件样式。
- `src/styles/astryx.css`：Astryx 组件的样式补充（Text、Heading、List、Toggle、TextInput 等）。
- `src/styles/pages.css`：页面区域与插图。
- `src/styles/chat.css`：对话布局。

规则：

- 页面与组件只引用 `var(--token)`，不写死颜色、字号、间距和圆角。
- 颜色用语义令牌：`--color-accent`、`--color-text-secondary`、`--color-border` 等；状态色只用于状态。
- 圆角用 `--radius-element`（控件）、`--radius-container`（容器）、`--radius-page`（页面级面板）、`--radius-chat`（对话气泡与输入框）。
- 阴影只在浮于页面之上的元素使用：`--shadow-med`（浮条）、`--shadow-high`（底部面板）。
- 动效使用 `--duration-fast` / `--duration-medium` 与 `--ease-*`；高频交互不加可感知延迟。
- Canvas、`Switch`、`showModal` 等必须传色值的接口从 `src/services/theme.ts` 取与令牌一致的值。

## 页面结构

- 每个区域先定框架：页面标题行、内容、主操作；一个区域只有一个主操作。
- 密集数据（菜品、成员、记录、设置项）用 `List` 行，不用一排卡片。
- 只有自包含的小部件使用 `Card` 样式；页面分区用 `Section`。
- 插图只出现在欢迎、空状态和偏好页。
- 加载、空数据、错误与禁用状态都使用对应组件：`FoodMotion` / `EmptyState` / `Banner` / 组件的 `isDisabled`。
