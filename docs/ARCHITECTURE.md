# QY Player Mobile — 技术架构与设计方案

本文档定义了 **QY Player Mobile**（基于 React Native / Expo 体系打造的跨平台移动端媒体播放器）的完整技术架构、模块划分与核心技术方案。

---

## 一、 系统架构总览

采用高内聚、低耦合的分层架构模型，UI 视图层与底层音视频平台驱动完全解耦，核心业务算法与桌面端保持逻辑一致。

```mermaid
flowchart TD
    subgraph UI_Layer [表现层 (Presentation Layer)]
        Screens[Screens: Home / MediaLibrary / Detail / VideoPlayer / MusicPlayer]
        Components[Components: MediaCard / PlayerControls / MiniPlayer / LrcView]
        Gestures[Gesture System: Brightness / Volume / Seek / Double-Tap]
    end

    subgraph State_Layer [状态管理层 (State Management - Zustand)]
        AuthStore[AuthStore: 多服务器配置 / Token / 当前活跃源]
        MediaStore[MediaStore: 媒体库视图 / 分类项 / 搜索]
        VideoStore[VideoPlaybackStore: 播放状态 / 进度 / 季集上下文 / 画质]
        MusicStore[MusicPlaybackStore: 队列 / 播放模式 / 频谱与当前曲]
    end

    subgraph Core_Layer [核心业务逻辑 (Isomorphic Core)]
        ResumeResolver[ResumeResolver: 30s/90% 续播判定纯函数]
        LrcParser[LrcParser: 逐行/逐字歌词解析与二分行匹配]
        AutoNext[AutoNext: 自然播放完切集决策]
        Types[Unified Types: MediaRef / MediaContext / ItemSummary]
    end

    subgraph Services_Layer [服务与持久化层 (Services & Storage)]
        API[API Client: JellyfinClient / EmbyClient (Axios)]
        Storage[Storage Engine: MMKV (KV配置) + SQLite (离线历史/元数据)]
        Cache[Image/Media Cache Manager]
    end

    subgraph Platform_Layer [原生能力与驱动层 (Platform Drivers)]
        VideoDriver[Video Engine: react-native-video (ExoPlayer / Media3)]
        AudioDriver[Audio Engine: react-native-track-player (Foreground Service + MediaSession)]
        SystemBridge[System APIs: Orientation / PiP / KeepAwake / Network]
    end

    UI_Layer --> State_Layer
    State_Layer --> Core_Layer
    State_Layer --> Services_Layer
    State_Layer --> Platform_Layer
    Services_Layer --> Platform_Layer
```

---

## 二、 核心技术选型

| 模块 | 选型 | 决策理由 |
| :--- | :--- | :--- |
| **基础底座** | Expo (Prebuild / Config Plugin 架构) | 兼顾快速开发与完全的原生扩展能力，原生层依赖以插件形式受控生成，维护成本低 |
| **开发语言** | TypeScript 5+ (严格模式) | 保证类型安全，与桌面端 `qy-player` 共享数据模型与契约定义 |
| **状态管理** | Zustand 5+ | 轻量高效、无需 Provider 嵌套，支持组件外直接访问与修改，天然适合媒体播放心跳 |
| **网络层** | Axios | 支持拦截器、CancelToken，统一处理 Jellyfin/Emby 请求头与认证参数 |
| **视频播放** | `react-native-video` (基于 Media3 / ExoPlayer) | Android 原生首选媒体库，支持 HLS/DASH/MKV、多音轨、内嵌字幕及硬件加速解码 |
| **音频播放** | `react-native-track-player` | 具备工业级后台保活能力，开箱即用支持 Android `MediaSession`、锁屏控制器与通知栏控制 |
| **离线与配置持久化** | `react-native-mmkv` + `expo-sqlite` | MMKV 用于极速存取 Token 与最后播放进度；SQLite 用于海量媒体元数据与离线缓存索引 |
| **手势交互** | `react-native-gesture-handler` + `react-native-reanimated` | 跑在 UI 线程上的高性能手势系统，保证音量/亮度/Seek 滑动在 60/120fps 下零掉帧 |
| **导航框架** | `@react-navigation/native-stack` + `@react-navigation/bottom-tabs` | 原生平台导航栈体验，支持流畅的手势滑动返回 |

---

## 三、 核心子系统技术设计

### 1. 视频播放与手势控制子系统

#### (1) 播放器生命周期与手势矩阵
移动端播放器的核心是触屏交互体验。全屏播放器使用手势层覆盖：
* **左半屏垂直滑动手势**：调节屏幕亮度（通过 `expo-brightness`，UI 显示带百分比的亮度条浮层）。
* **右半屏垂直滑动手势**：调节媒体音量（直接操作播放器实例音量或系统音量通道，带音量图标与等级浮层）。
* **全屏水平滑动手势**：快速 Seek。初次触碰记录基准时间，横向滑移距离映射为 `±Δt`，屏幕中央展示 `[目标时间 / 总时长]` 浮窗，手指抬起时真正下发 `seek(targetTime)`。
* **双击屏幕**：
  * 左侧 1/3 区域双击：后退 10 秒；
  * 右侧 1/3 区域双击：快进 10 秒；
  * 中间 1/3 区域双击：播放 / 暂停切换。
* **长按手势**：触发 2.0x 倍速播放，松手恢复原倍速（类似主流视频 App 交互）。

#### (2) 画中画 (PiP) 与屏幕方向自适应
* **画中画**：在 Android 8.0+ 上利用 `react-native-video` 的 `pictureInPicture={true}` 配置，监听应用挂起（`AppState` 变更为 `background`），自动进入系统级画中画小窗。
* **屏幕旋转**：监听加速度传感器与全屏切换事件。进入全屏强制锁横屏（`ScreenOrientation.lockAsync(LANDSCAPE)`），点击退出全屏恢复竖屏。

---

### 2. 音频后台播放与系统级媒体控制

桌面端依赖 Node.js 进程常驻出声，而移动端（尤其 Android）系统后台休眠策略极度严格。
* **Foreground Service (前台服务)**：
  音频播放器必须启动 Android 前台通知服务，将自身优先级提升，防止被系统 OOM Killer 杀掉。
* **MediaSession 与通知栏控制器**：
  与系统 `MediaSessionCompat` 对齐，向系统通知栏、锁屏界面暴露标准操作：
  * 播放/暂停、上一曲、下一曲、滑动进度条；
  * 锁屏封面绘制（实时加载 `coverUrl` 并下发 Bitmap 到 Notification）；
  * 监听蓝牙耳机线控按键（单击暂停/恢复、双击下一曲、三击上一曲）。
* **音频焦点管理 (Audio Focus)**：
  配置 `DuckOthers` 或短暂停顿。当系统导航播报或来电打断时自动暂停，通话结束后恢复起播。

---

### 3. 数据同步与续播状态机

复用桌面端成熟的算法逻辑：
* **统一断点续播算法**：调用 `resolveSeriesResume` 与 `resolveSingleResume`，保证多端在同一 Jellyfin/Emby 服务器上的观看判定逻辑严密一致：
  * 播放进度 `< 30s` 视为未有效观看，起播位置为 0；
  * 播放进度 `> 90%` 视为已看完；
  * 剧集首页主播放按钮自动指向“最近未看完单集”或“下一集”。
* **服务器播放心跳机制**：
  * 起播时上报：`POST /Sessions/Playing`，建立会话并锁定 `PlaySessionId`；
  * 播放中心跳：每隔 10 秒向 `/Sessions/Playing/Progress` 上报当前 `PositionTicks`、暂停状态；
  * 退出/完成时：向 `/Sessions/Playing/Stopped` 最终同步一次。

---

### 4. 离线缓存与存储架构

* **MMKV 分区设计**：
  * `auth_storage`：存储当前已连接服务器列表、用户 Token、有效会话信息。
  * `player_preferences`：存储全局偏好（默认解码方式、跳过片头开关、播放速度记忆）。
  * `now_playing`：存储最后退出的单曲状态，用于冷启动恢复底部 MiniPlayer。
* **SQLite 离线数据模型**：
  * `watch_history` 表：本地播放历史记录（脱网可用）。
  * `cached_metadata` 表：离线媒体库条目元数据缓存，支持弱网/脱网下的界面秒开。
