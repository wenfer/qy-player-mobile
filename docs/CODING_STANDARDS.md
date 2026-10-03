# QY Player Mobile — 开发规范与协同指南

本规范规定了 **QY Player Mobile** 项目的工程组织、编码风格、组件拆分及协同流程，所有代码贡献者需严格遵守。

---

## 一、 TypeScript 与代码风格规范

1. **类型安全第一**：
   * 严禁在业务逻辑中出现 `any` 类型。必须定义明确的接口（Interface）或类型别名（Type Alias）。对于无法预知的服务端返回，使用 `unknown` 并配合 Type Guard 校验。
   * 必须通过 `tsc --noEmit` 严格模式编译，禁止忽略类型警告。

2. **目录划分契约**：
   * `src/core/`：**严禁引用任何 UI 库或 React 组件**。必须保持为纯函数、纯算法与公共类型（如续播算法、LRC 解析器、时间转换）。确保这部分代码具备 100% 单元测试覆盖率。
   * `src/services/`：封装数据源与底层原生能力（API 客户端、MMKV 存储、Audio/Video 驱动），向外暴露 Promise 或 Observable 接口。
   * `src/stores/`：全局状态只存**真正需要跨屏幕共享的数据**（如用户凭证、当前播放曲目、播放队列）。局部界面的临时展开收起状态一律使用 `useState`。
   * `src/screens/`：容器层，负责聚合 Store、调用 Service，不编写复杂的底层样式细节。
   * `src/components/`：纯展示组件（Dumb Components），通过 props 接收数据与回调，保持无状态或自闭环。

3. **命名与文件规范**：
   * 文件命名：React 组件及 Hook 文件使用 PascalCase（如 `MediaCard.tsx`、`usePlayerControls.ts`）；通用工具函数使用 kebab-case（如 `resume-resolver.ts`）。
   * 环境变量与敏感信息：严禁将服务端密码、真实 Token 提交至 Git 仓库。

---

## 二、 移动端性能与手势规范

1. **手势必须跑在 UI 线程**：
   * 所有频繁触发的手势动画（包括滑动手势调节亮度、音量、Seek 进度、缩放）必须使用 `react-native-reanimated` 的 Worklet 函数或直接绑定原生属性，**严禁将手势高频坐标通过 setState 回传到 JS 线程**，避免因 JS 线程被解码阻塞导致手势卡顿。

2. **长列表渲染优化**：
   * 媒体库长列表一律使用高性能虚拟化列表（如 `@shopify/flash-list` 或配置好 `windowSize`/`maxToRenderPerBatch` 的 `FlatList`）。
   * 图片组件必须指定固定宽高比例（AspectRatio），并配置内存缓存淘汰策略。

3. **播放心跳与定时器清理**：
   * 视频播放页面、音频播放组件销毁（Unmount）时，必须显式调用 `clearInterval` 或取消心跳订阅，严禁发生后台幽灵请求。

---

## 三、 日志与安全脱敏规范

1. **严禁在日志中输出明文凭证**：
   * 打印 API 请求时，必须过滤 `X-Emby-Token`、`Pw` 字段；
   * 在展示诊断信息时，IP 地址及局域网域名只输出前两位网段脱敏（如 `192.168.***.***`）。

2. **错误捕获分级**：
   * 播放流媒体 404/500：提示“媒体资源暂时无法播放”，并提供“重试”或“切换转码”入口，严禁让播放器进入假死转圈状态。

---

## 四、 Git 工作流与提交规范

1. **分支管理**：
   * `main`：生产主分支，受保护，仅接受 PR 合并，必须通过 CI 校验。
   * `develop`：日常开发集成分支。
   * `feature/*`：功能开发分支。
   * `fix/*`：缺陷修复分支。

2. **Conventional Commits 提交格式**：
   ```
   <type>(<scope>): <subject>
   ```
   * `feat`：新功能（如 `feat(player): 支持全屏水平滑动手势 Seek`）
   * `fix`：缺陷修复（如 `fix(auth): 修复 Emby 服务器登录缺少 PlaySessionId 问题`）
   * `perf`：性能优化（如 `perf(list): 接入 FlashList 优化海报墙滑动帧率`）
   * `refactor`：重构（如 `refactor(lrc): 提取逐字歌词二分检索公共算法`）
   * `docs`：文档更新
