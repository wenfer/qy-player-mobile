# QY-PLAYER 功能矩阵文档 (Feature Matrix)

> **应用版本**：`26.50.02`（遵循 `YY.WW.NN` 版本规范）  
> **技术栈**：Expo SDK 58 (`~58.1.1`) · React Native `0.88.1` · TypeScript `6.0` · Zustand `5.0` · `expo-secure-store` + AEAD · MMKV · React Native Video `6.19.3` · React Native Track Player `4.1.2`

本文档基于 `src/` 源码实现整理，列举 **QY-PLAYER** 当前实际保留并持续演进的核心功能模块。

---

## 1. 多源媒体聚合与统一契约

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **统一媒体源架构** | 单一契约多源聚合 | 定义 `IMediaSourceProvider`、`UnifiedMediaItem`、`UnifiedStreamInfo` 契约，统一管理 Emby/Jellyfin、WebDAV、OpenList、115 | `src/services/media-source/media-source-manager.ts`<br>`src/services/media-source/types.ts` |
| **Jellyfin / Emby** | 私有影音库直连 | 服务器类型自动嗅探（`server-detector`）、HTTP/HTTPS 与端口规范化、鉴权与播放会话心跳 | `src/services/api/jellyfin-client.ts`<br>`src/services/api/emby-client.ts`<br>`src/services/api/client-manager.ts` |
| **115 云盘挂载** | 扫码登录与目录/直链 | 115 扫码/Cookie 登录持久化、目录浏览、直链解析与请求头透传，并已接入统一搜索 Provider | `src/screens/pan115/Pan115Screen.tsx`<br>`src/services/pan115/pan115-client.ts`<br>`src/services/media-source/providers/pan115-provider.ts` |
| **WebDAV / OpenList** | 远程存储挂载 | WebDAV RFC 4918 `PROPFIND` 浏览与 Basic Auth；OpenList / AList Token 对接与直链播放 | `src/services/webdav/webdav-client.ts`<br>`src/services/openlist/openlist-client.ts` |
| **本地视频库** | 本地文件导入播放 | 选取并导入设备本地视频，展示大小与格式标签并经统一播放管线直接起播 | `src/components/media/LocalMediaModal.tsx`<br>`src/services/playback/local-video-helper.ts` |
| **NFO 元数据刮削** | 挂载源元信息增强 | 解析 `.nfo` 标题、简介、年份、评分、演职员，支持 XML 实体解码与海报优先配置 | `src/core/nfo/nfo-parser.ts`<br>`src/services/storage/nfo-settings.ts` |
| **便捷连接发现** | 局域网扫描 & 扫码 | 局域网常见端口探测（支持自定义子网前缀）及二维码扫描快速填址 | `src/services/discovery/lan-discovery.ts`<br>`src/components/auth/LanDiscoveryModal.tsx`<br>`src/components/auth/QRScannerModal.tsx` |

---

## 2. 放映首页、片库与跨源搜索

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **放映首页 (`HomeTab`)** | 跨源继续观看流 | 展示「继续观看」、「下一集（Next Up 去重）」、「最近添加」、合集及各媒体库分区，支持下拉刷新与无服务器引导 | `src/screens/home/HomeScreen.tsx` |
| **片库 (`LibrariesTab`)** | 三态视图与筛选 | 海报网格 / 宽屏横图 / 图文列表切换；名称、最近添加、评分、上映排序；类型/年代/状态/评分多维过滤 | `src/screens/library/LibrariesScreen.tsx`<br>`src/services/api/library-filter-helper.ts` |
| **片库排版定制** | 网格密度与角标开关 | 自定义海报网格列数与分辨率/评分/年份角标显示 | `src/services/storage/library-layout-store.ts` |
| **批量与快捷操作** | 多选 & 长按面板 | 批量标记已看、收藏、加入片单或离线下载；长按卡片弹出上下文操作面板 | `src/components/media/MediaQuickActionModal.tsx` |
| **跨源全局搜索** | 多源聚合检索 | 并发检索 Jellyfin/Emby、WebDAV、OpenList、115 等已接入媒体源，保留最近 10 条本地搜索历史 | `src/components/media/GlobalSearchModal.tsx` |

---

## 3. 统一详情页与元数据联动

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **跨源统一详情页** | Jellyfin 与挂载源统一 | 通过 `adaptUnifiedMediaToDetailItem` 与 `resolveDetailBackground` 让 WebDAV/OpenList/115 条目与媒体库共享同一详情视图与断点续播 | `src/screens/media/MediaDetailScreen.tsx`<br>`src/screens/media/media-detail-adapter.ts`<br>`src/screens/media/media-detail-background.ts` |
| **分季分集与分栏** | 选集与宽屏布局 | 支持多季切换、正倒序与网格/列表切换；宽屏设备（≥580px）左右分栏显示 | `src/screens/media/components/EpisodesSection.tsx` |
| **多版本智能优选** | 偏好排序 + 手动切换 | 依据画质优先 / 低延迟优先 / 均衡策略排序推荐并支持手动切换片源版本 | `src/services/playback/smart-version-selector.ts`<br>`src/services/playback/media-spec-helper.ts` |
| **演职员与合集推荐** | 作品集与 BoxSet | 点击演职员浏览同库作品；支持 BoxSet 合集与相似影片推荐 | `src/components/media/ActorFilmographyModal.tsx`<br>`src/screens/media/components/BoxSetCollectionSection.tsx` |
| **Trakt 进度同步** | Scrobble 自动上报 | 支持 Trakt 账号校验，在起播、暂停、停播及完播时自动同步观影进度（Pro） | `src/services/sync/trakt-service.ts`<br>`src/services/storage/sync-settings.ts` |
| **离线缓存与书签** | 整季/单集下载 & 书签 | 支持电影与剧集整季/单集离线队列下载（Pro），详情页直接从已保存书签时间点起播 | `src/services/playback/season-download-helper.ts`<br>`src/services/storage/bookmark-store.ts` |

---

## 4. 视频播放引擎与无头会话控制

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **统一播放管线** | 5 类源单一入口收敛 | 服务端、离线缓存、本地视频、115 与统一挂载源经 `PlayMediaRequest` 统一进入 `VideoPlayerScreen` | `src/services/playback/playable-media.ts`<br>`src/navigation/RootNavigator.tsx` |
| **无头播放控制器** | 元数据、流控与容错分离 | 剥离 UI 的播放流配置、历史记录构建与直连失败自动切兼容转码决策；生命周期独立封装于 `usePlaybackLifecycle` | `src/services/playback/playback-session-controller.ts`<br>`src/screens/player/usePlaybackLifecycle.ts` |
| **清晰度与缓冲档位** | 6 档码率 + 4 档预载 | 支持原始画质直连及 1080P/720P/480P 转码切换（Pro），配套 4 档缓冲预载策略与纯听剧省电模式（Pro） | `src/services/playback/quality-preset-helper.ts`<br>`src/services/storage/buffer-settings.ts` |
| **音轨与声道偏好** | 低音增强与语言匹配 | 支持首选音轨语言匹配、低音增强（关闭/+3dB/+6dB）与按剧集记住手动选择 | `src/services/playback/track-matcher.ts`<br>`src/services/storage/audio-settings.ts` |
| **断点续播与连播** | 智能续播 & 跳过片头尾 | 30s~90% 区间精准续播，支持片头/片尾跳过、剧集结尾倒计时连播、睡眠定时与倍速记忆 | `src/core/resume/resume-resolver.ts`<br>`src/services/playback/resume-seek-helper.ts`<br>`src/services/storage/skip-settings.ts` |

---

## 5. 字幕、章节与高光书签

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **轨道管理与记忆** | 智能匹配 & 按剧集记忆 | `usePlaybackTracks` 统一处理音轨/字幕合并、语言偏好匹配与按剧集记录手动选择 | `src/screens/player/usePlaybackTracks.ts`<br>`src/services/storage/track-memory-store.ts` |
| **双语字幕系统** | 主/副字幕叠层渲染 | 支持同时加载主/副字幕轨（Pro）及本地字幕导入，支持字幕时间轴延迟调节（±秒）与外观定制 | `src/components/player/DualSubtitleOverlay.tsx`<br>`src/services/playback/srt-parser.ts`<br>`src/services/storage/subtitle-settings.ts` |
| **在线与本地字幕** | 搜索下载 & 本地导入 | 支持在播放器内检索服务端远程字幕（Pro），并能导入本地 `.srt`/`.ass`/`.vtt` 字幕文件 | `src/components/player/OnlineSubtitleModal.tsx`<br>`src/services/playback/local-subtitle-helper.ts` |
| **章节、书签与预览** | 章节列表 & Trickplay | 支持内嵌章节跳转、播放书签打点以及进度条拖动 Trickplay 缩略图预览 | `src/components/player/controls/PlayerSelectionPanels.tsx`<br>`src/components/player/BookmarkDrawer.tsx`<br>`src/services/playback/chapter-helper.ts`<br>`src/services/playback/trickplay-helper.ts` |

---

## 6. 触控手势、画中画、外部播放器与快捷键

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **全手势交互层** | 滑动 / 双击 / 长按 / 锁屏 | 左/右边缘纵向调节亮度与音量（支持反转），横向滑动 Seek，左右双击快进退、中央双击播停、长按倍速及防误触锁屏 | `src/components/player/GestureOverlay.tsx`<br>`src/services/playback/gesture-helper.ts`<br>`src/services/storage/gesture-settings.ts` |
| **双模式画中画** | 原生 PiP + 应用内小窗 | 支持系统原生画中画，并提供可拖拽、贴边吸附的应用内悬浮小窗播放器 | `src/components/player/FloatingPiPPlayer.tsx`<br>`src/stores/pip-store.ts` |
| **外部播放器联动** | 7 款第三方播放器拉起 | 支持一键调起 Infuse、VidHub、SenPlayer、Outplayer、VLC、nPlayer、MX Player 或复制直链 | `src/components/player/ExternalPlayerModal.tsx`<br>`src/services/playback/external-player-helper.ts` |
| **键盘 / 极客看板** | 快捷键与 Stats for Nerds | 支持外接键盘与遥控器快捷键；Stats for Nerds 实时展示播放模式、编码规格、码率、缓冲与 TTFF | `src/services/playback/keyboard-shortcuts.ts`<br>`src/components/player/StatsForNerdsModal.tsx` |

---

## 7. 私有音乐系统与 LX 扩展音源（Pro）

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **多源曲库 (`MusicTab`)** | Emby / Subsonic / 本地免费 | 支持 Emby/Jellyfin 音乐库、Subsonic/Navidrome 服务器与本地音频扫描/缓存播放（全部免费可用） | `src/screens/music/MusicScreen.tsx`<br>`src/screens/music/useMusicLibrary.ts`<br>`src/services/music-source/subsonic-client.ts`<br>`src/services/music-source/local-music-scanner.ts` |
| **LX 扩展音源** | Pro 专属 + 懒加载沙箱 | 导入洛雪（LX）自定义音源脚本并支持链接更新与多平台搜索；`LxScriptSandboxWebView` 仅在 Pro 用户实际启用 LX 音源时懒加载 | `src/services/music-source/lx-music-source.ts`<br>`src/components/music/LxScriptSandboxWebView.tsx`<br>`src/components/music/ImportMusicSourceModal.tsx` |
| **后台服务与播控** | Foreground Service | 基于 `react-native-track-player` 实现后台持续播放、Android 前台保活及锁屏/通知栏控制 | `src/services/playback/track-player-service.ts`<br>`src/services/playback/audio-player-service.ts`<br>`src/stores/music-player-store.ts` |
| **迷你栏与全屏播放器** | 黑胶 & LRC 双视图 | 底部悬浮 `MiniPlayer`；全屏播放器提供**黑胶唱片视图**与毫秒级 **LRC 歌词滚动跳转视图**及播放队列抽屉 | `src/components/player/MiniPlayer.tsx`<br>`src/screens/music/MusicPlayerScreen.tsx`<br>`src/core/lrc/lrc-parser.ts` |

---

## 8. 个人资产、离线管理与系统安全

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **4 Tab 整合与个人中枢** | 设置内嵌个人资产 hub | 取消独立个人页，将当前服务器概览、Pro 授权、观看历史、自定义片单、离线下载与本地视频收口至设置页 `SettingsPersonalHubSection` | `src/navigation/MainTabNavigator.tsx`<br>`src/screens/settings/SettingsScreen.tsx`<br>`src/screens/settings/components/SettingsPersonalHubSection.tsx` |
| **领域状态门面** | 4 大领域聚合 | 通过 `sourceDomain`、`playbackDomain`、`libraryDomain`、`appDomain` 统一收拢底层 stores 与初始化入口 | `src/stores/domains/source-domain.ts`<br>`src/stores/domains/playback-domain.ts`<br>`src/stores/domains/library-domain.ts`<br>`src/stores/domains/app-domain.ts` |
| **网络保护与测速** | 蜂窝拦截 & Ping 探测 | 起播前检测蜂窝网络弹窗提示；提供服务器连通性与延迟测试 | `src/services/network/network-service.ts`<br>`src/components/common/CellularWarningModal.tsx`<br>`src/services/network/server-ping.ts` |
| **硬件密钥库与 AEAD** | Keychain/Keystore + `enc3:` | 32 字节主密钥存放在系统 `expo-secure-store`，使用 `tweetnacl.secretbox`（XSalsa20-Poly1305）加密存储密码、Token 与 115 Cookie | `src/services/storage/secure-vault.ts`<br>`src/services/storage/credential-security.ts`<br>`src/services/storage/storage-service.ts` |
| **QoS 真实指标采集** | 全链路播放诊断 | 采集真实起播耗时（TTFF）、P95 延迟、缓冲频次与失败率用于设置页诊断展示 | `src/services/metrics/playback-metrics.ts` |

---

## 9. 商业授权与免费 / Pro 功能分层（9 项 `FeatureId`）

> 激活方式：`lic1.<payload>.<signature>`（Ed25519 离线验签，`productId = "qy-player"`，`maxDevices = 6`）。免费版完整保留基础观影与私有音乐能力，不设置水印或强弹窗干扰。

| 分类 | `FeatureId` | 功能名称 | 说明与对应模块 |
| :--- | :--- | :--- | :--- |
| **库管理** | `unlimited-servers` | 无限媒体服务器 | 突破免费版 `FREE_MAX_SERVERS = 1` 限制（`auth-store.ts`、`ServerSwitcherModal.tsx`） |
| **库管理** | `remote-mounts` | 远程网盘与 WebDAV 挂载 | 解锁 WebDAV / OpenList / 115 挂载与浏览（`UnifiedSourceManagerModal.tsx`、`Pan115Screen.tsx`） |
| **库管理** | `offline-downloads` | 离线缓存下载 | 解锁单集/电影/整季离线下载与离线优先播放（`DownloadCenterModal.tsx`、`download-store.ts`） |
| **影视增强** | `dual-subtitles` | 双语副字幕 | 主/副双字幕叠加渲染与独立延迟调整（`DualSubtitleOverlay.tsx`、`usePlaybackTracks.ts`） |
| **影视增强** | `online-subtitles` | 在线字幕搜索与挂载 | 播放器内检索与挂载服务端远程字幕（`OnlineSubtitleModal.tsx`） |
| **影视增强** | `quality-switch` | 动态清晰度切换 | 原始直连与多档转码分辨率切换（`quality-preset-helper.ts`） |
| **影视增强** | `audio-only` | 纯听剧省电模式 | 视频画面遮罩关闭、仅保留音频后台播放（`VideoPlayerScreen.tsx`） |
| **影视增强** | `trakt-sync` | Trakt 观影同步 | 自动上报观看进度与完播状态（`trakt-service.ts`、`sync-settings.ts`） |
| **音乐增强** | `lx-music-source` | 洛雪（LX）扩展音源 | 外部自定义音源脚本导入、多平台搜索与懒加载沙箱解析（`lx-music-source.ts`、`LxScriptSandboxWebView.tsx`） |

### 客户端参考实现路径
- 授权服务核心：`src/services/license/license-service.ts`
- Ed25519 本地验签：`src/services/license/verifier.ts`
- 功能清单与类型契约：`src/services/license/types.ts`
- 设备机器码生成：`src/services/license/machine-id.ts`
- 授权弹窗界面：`src/components/license/LicenseModal.tsx`
