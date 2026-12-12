# QY Player Mobile — 技术架构与设计方案

本文档定义了 **QY Player Mobile**（基于 React Native / Expo 体系打造的私有媒体终端）的完整技术架构、模块划分与核心实现。全局架构约束见根目录 [`PRODUCT_CONSTITUTION.md`](../PRODUCT_CONSTITUTION.md)。

---

## 一、 系统架构总览

采用高内聚、低耦合的分层架构模型：表现层只负责交互与渲染；媒体源接入统一遵循 `IMediaSourceProvider` / `UnifiedMediaItem` 契约；播放控制、进度续播、音轨/字幕匹配和状态恢复由无头控制器与领域门面承担；凭证由硬件密钥库（Keychain / Keystore）保护。

```mermaid
flowchart TD
    subgraph UI_Layer [表现层 (Presentation Layer)]
        Nav["4 Tab 主导航: 放映 HomeTab / 片库 LibrariesTab / 音乐 MusicTab / 设置 SettingsTab"]
        Screens["Screens: HomeScreen / LibrariesScreen / MediaDetailScreen / VideoPlayerScreen / MusicScreen / MusicPlayerScreen / SettingsScreen"]
        Hooks["Screen Hooks: usePlaybackLifecycle / usePlaybackTracks / useMusicLibrary"]
    end

    subgraph State_Layer [状态领域层 (Domain Facades - Zustand)]
        Domains["src/stores/domains/: source-domain / playback-domain / library-domain / app-domain"]
    end

    subgraph Core_Layer [核心业务逻辑与无头控制器 (Core & Headless Controllers)]
        SourceContract["IMediaSourceProvider & UnifiedMediaItem (media-source-manager.ts)"]
        PlaybackCtrl["playback-session-controller.ts / playable-media.ts / resume-resolver.ts / track-matcher.ts"]
        DetailAdapter["media-detail-adapter.ts & media-detail-background.ts"]
        LrcAndNfo["lrc-parser.ts / nfo-parser.ts"]
    end

    subgraph Services_Layer [服务、安全与持久化层 (Services & Storage)]
        API["API & Mount Clients: JellyfinClient / EmbyClient / WebDAV / OpenList / Pan115 / Subsonic"]
        Vault["Security Vault: secure-vault.ts (expo-secure-store) + credential-security.ts (enc3 AEAD)"]
        Storage["Storage: storage-service.ts (react-native-mmkv + AsyncStorage 降级水合)"]
    end

    subgraph Platform_Layer [原生能力与驱动层 (Platform Drivers)]
        VideoDriver["Video Engine: react-native-video (Media3 / ExoPlayer / AVPlayer)"]
        AudioDriver["Audio Engine: react-native-track-player (Foreground Service + MediaSession)"]
        SystemBridge["System APIs: ScreenOrientation / PiP / KeepAwake / Brightness / NetInfo"]
    end

    UI_Layer --> Hooks
    Hooks --> State_Layer
    Hooks --> Core_Layer
    State_Layer --> Services_Layer
    Core_Layer --> Services_Layer
    Services_Layer --> Platform_Layer
```

---

## 二、 核心技术选型

| 模块 | 选型 | 决策理由 |
| :--- | :--- | :--- |
| **基础底座** | Expo SDK 58 (Prebuild / Config Plugin 架构) | 原生依赖以配置插件受控生成，兼顾快速迭代与完整原生能力 |
| **开发语言** | TypeScript 6+ (严格模式) | 保证类型安全，与统一媒体契约和存储/协议类型强约束对齐 |
| **状态管理** | Zustand 5+ 与 `src/stores/domains/` 领域门面 | 轻量高效、无 Provider 嵌套；通过 `source` / `playback` / `library` / `app` 四大领域聚合底层 store，支持组件外访问 |
| **网络层** | Axios | 统一处理 Jellyfin/Emby 认证头、超时与错误拦截；搭配 `plugins/withCleartextTraffic.js` 兼容私有局域网/DDNS HTTP 媒体服务 |
| **视频播放** | `react-native-video` (Media3 / ExoPlayer / AVPlayer) | 原生首选媒体引擎，支持直链/转码、多音轨、内嵌/外挂字幕与系统画中画 |
| **音频播放** | `react-native-track-player` (含 pnpm patch) | 后台持续播放、Android 前台服务保活、`MediaSession` 与锁屏/线控媒体控制 |
| **安全凭证与持久化** | `expo-secure-store` + `tweetnacl.secretbox` (`enc3:`) + MMKV | 32 字节主密钥存放在系统 Keychain/Keystore，密码/Token/Cookie 采用 XSalsa20-Poly1305 AEAD 加密后写入分区存储（`storage-service.ts`） |
| **手势交互** | `react-native-gesture-handler` + `react-native-reanimated` | UI 线程驱动播放器边缘手势与黑胶动效，保证高刷新率下流畅响应 |
| **导航框架** | `@react-navigation/native-stack` + `@react-navigation/bottom-tabs` | 原生栈导航与 4 栏底部 Tab 架构（无 expo-router） |

---

## 三、 核心子系统设计

### 1. 统一媒体源与跨源播放管线
- **统一源契约**：`JellyfinSourceProvider`、`WebDAVSourceProvider`、`OpenListSourceProvider`、`Pan115SourceProvider` 均实现 `IMediaSourceProvider` 并注册于 `media-source-manager.ts`。
- **统一详情页**：`MediaDetailScreen` 通过 `media-detail-adapter.ts` 与 `media-detail-background.ts` 无差别承载 Jellyfin/Emby 与 WebDAV/OpenList/115 `UnifiedMediaItem`，复用本地续播进度与书签能力。
- **统一播放入口**：`RootNavigator` 将服务端、离线缓存、本地视频、115 网盘与统一挂载源全部收敛至 `PlayMediaRequest`（`playable-media.ts`），经由蜂窝网络检查与 `VideoPlayerScreen` 统一消费。

### 2. 无头视频播放控制架构
- `playback-session-controller.ts`：纯函数解析媒体展示元信息、流地址与质量档位、播放失败直连转转码自动降级决策，以及观看历史记录条目构建。
- `usePlaybackLifecycle.ts`：管理屏幕方向锁定、Android 返回键拦截、后台自动暂停、亮度与系统防休眠状态、`VideoPlaybackService` 与 `playbackMetrics` 会话生命周期。
- `usePlaybackTracks.ts`：管理音轨/字幕抽取与与引擎轨合并、按剧集记忆首选轨（`track-memory-store.ts`）、在线/本地外挂字幕挂载与双语副字幕叠加。

### 3. 私有音乐与 Pro 扩展源隔离
- **私有音乐免费完整可用**：支持 Emby/Jellyfin 音乐库、Subsonic/Navidrome、本地扫描音频与缓存列表，由 `useMusicLibrary.ts` 与 `useMusicStore`（`react-native-track-player`）驱动，全屏播放器提供**黑胶视图**与 **LRC 歌词视图**（`src/core/lrc/lrc-parser.ts`）。
- **LX 音源作为 Pro 特性按需隔离**：`LxScriptSandboxWebView` 仅在用户具备 `lx-music-source` Pro 授权且配置并需要执行 LX 脚本时懒加载，免费用户与未使用场景零 WebView 开销。

### 4. 四栏导航与个人资产收口
- 底部 Tab 收敛为 4 个核心入口：**放映 (`HomeTab`)**、**片库 (`LibrariesTab`)**、**音乐 (`MusicTab`)**、**设置 (`SettingsTab`)**。
- 原个人资产入口（服务器概览、Pro 授权状态、观看历史、片单、离线缓存、本地视频）通过 `SettingsPersonalHubSection` 收口在设置页中统一管理。
