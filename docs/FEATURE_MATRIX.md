# QY-PLAYER 功能矩阵文档 (Feature Matrix)

> **应用版本**：`26.48.27`（遵循 `YY.WW.NN` 版本规范）  
> **技术栈**：Expo SDK 57 (`~57.0.33`) · React Native `0.86.3` · TypeScript `6.0` · Zustand `5.0` · MMKV · React Native Video `6.19.3` · React Native Track Player `4.1.2` · Reanimated `4.5.1`

本文档基于 `src/` 源码实现整理，完整列举 **QY-PLAYER** 的全部功能模块与核心特性。

---

## 1. 多源媒体聚合与连接认证

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **统一媒体源架构** | 五源统一抽象 | 定义 `IMediaSourceProvider`、`UnifiedMediaItem`、`UnifiedStreamInfo` 标准契约，多源共用底层播放器 | `src/services/media-source/media-source-manager.ts`<br>`src/services/media-source/types.ts` |
| **Jellyfin / Emby** | 私有影音库直连 | 支持服务器类型自动嗅探（`server-detector`）、HTTP/HTTPS 与端口规范化、用户鉴权与会话心跳 | `src/services/api/jellyfin-client.ts`<br>`src/services/api/emby-client.ts`<br>`src/services/api/client-manager.ts` |
| **115 云盘挂载** | 扫码登录与目录浏览 | 支持 115 官方扫码/Cookie 登录持久化、目录面包屑与递归浏览、视频直链（pickcode）秒播与请求头透传 | `src/screens/pan115/Pan115Screen.tsx`<br>`src/services/pan115/pan115-client.ts`<br>`src/stores/pan115-store.ts` |
| **WebDAV 存储** | RFC 4918 直连 | 完整解析 `PROPFIND` XML 目录结构，支持 Basic Auth 认证、远程媒体列表浏览与直链播放 | `src/services/webdav/webdav-client.ts`<br>`src/services/media-source/providers/webdav-provider.ts` |
| **OpenList / AList** | 目录聚合对接 | 对接 REST API，支持 Token 认证、目录浏览、文件搜索与原始流直接播放 | `src/services/openlist/openlist-client.ts`<br>`src/services/media-source/providers/openlist-provider.ts` |
| **本地视频库** | 本地文件导入播放 | 支持从设备选取并导入本地视频文件，展示文件大小、年份等元信息并直接调用播放器 | `src/components/media/LocalMediaModal.tsx`<br>`src/services/storage/local-media-store.ts`<br>`src/services/playback/local-video-helper.ts` |
| **NFO 元数据刮削** | 本地/挂载源刮削增强 | 解析 `.nfo` 文件（标题、原名、年份、评分、演员、简介），支持 XML 实体解码，可配置「启用 NFO 刮削」与「优先 NFO 海报」 | `src/core/nfo/nfo-parser.ts`<br>`src/services/storage/nfo-settings.ts` |
| **便捷连接发现** | 局域网扫描 & 扫码 | 一键探测常见局域网 IP 与端口（支持自定义子网前缀）；支持相机扫描服务器二维码自动填充地址 | `src/services/discovery/lan-discovery.ts`<br>`src/components/auth/LanDiscoveryModal.tsx`<br>`src/components/auth/QRScannerModal.tsx` |
| **多源与服务器管理** | 多档案漫游与切换 | 支持保存多个服务器与自定义挂载源，提供全局「统一媒体源中心」与服务器切换弹窗，支持自动重连 | `src/components/media-source/UnifiedSourceManagerModal.tsx`<br>`src/components/auth/ServerSwitcherModal.tsx`<br>`src/stores/auth-store.ts` |

---

## 2. 首页、媒体库与全局搜索

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **首页聚合视图** | 个性化推荐流 | 展示「继续观看」、「下一集（Next Up 自动去重）」、「最近添加」、「合集（BoxSet）」及各媒体库分区；支持下拉刷新 | `src/screens/home/HomeScreen.tsx` |
| **媒体库三态视图** | 海报 / 横图 / 列表 | 支持「海报网格（Poster）」、「宽屏横图（Backdrop）」与「列表（List）」三种视图切换并持久化 | `src/screens/library/LibrariesScreen.tsx` |
| **片库排版定制** | 网格密度与角标开关 | 支持自定义海报网格列数（`PosterGridColumns`），独立控制「分辨率角标」、「评分角标」、「出品年份」显示 | `src/services/storage/library-layout-store.ts` |
| **多维排序与筛选** | 服务端 + 客户端联合过滤 | 排序：名称、最近添加、评分、最新上映（支持升/降序）；筛选：类型标签（动作/科幻/剧情等）、观看状态（全部/未播/已播/收藏）、年代区间、最低评分（7.0+ ~ 9.0） | `src/services/api/library-filter-helper.ts` |
| **批量操作模式** | 多选批量处理 | 媒体库支持进入批量选择模式（自动隐藏底部导航栏与 MiniPlayer），支持批量标记已看、收藏、加入列表或下载 | `src/screens/library/LibrariesScreen.tsx` |
| **长按快捷操作** | 卡片上下文菜单 | 长按任意媒体卡片弹出快捷操作面板：立即播放、查看详情、已看/未看切换、收藏切换、离线下载、加入播放列表、清除进度 | `src/components/media/MediaQuickActionModal.tsx` |
| **跨源全局搜索** | 多源聚合检索 | 同时检索 Jellyfin/Emby 与已挂载的 WebDAV、OpenList、115 等统一源，按源图标标识结果，支持最近 10 条本地搜索历史 | `src/components/media/GlobalSearchModal.tsx` |

---

## 3. 影视详情与元数据联动

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **剧集与分季管理** | 分季切换与正/倒序 | 支持剧集多季切换、集数网格/列表视图、正序/倒序排列；平板等宽屏设备（≥580px）自动启用左右分栏布局 | `src/screens/media/MediaDetailScreen.tsx` |
| **多版本媒体优选** | 智能推荐 + 手动切换 | 展示同一影片的多个片源版本（分辨率、编码、动态范围、码率），支持按「画质优先 / 低延迟优先 / 均衡」自动排序推荐 | `src/services/playback/smart-version-selector.ts`<br>`src/services/playback/media-spec-helper.ts` |
| **演职员与作品集** | 演员主页弹窗 | 展示导演与演员阵容，点击任意演职员可查看其参演的其他影视作品并直接跳转 | `src/components/media/ActorFilmographyModal.tsx` |
| **合集与相似推荐** | BoxSet & Similar | 支持合集（BoxSet）内影片列表展示，以及「相似影片」横向推荐 | `src/screens/media/MediaDetailScreen.tsx` |
| **豆瓣数据联动** | 评分与短评抓取 | 根据片名/年份/IMDb 自动清洗标题并匹配豆瓣条目，展示豆瓣评分、评价人数、短评与原文跳转 | `src/services/sync/douban-service.ts` |
| **Trakt 进度同步** | Scrobble 自动上报 | 配置 Client ID 与 Access Token 后，支持账号校验与观影进度实时同步（Scrobble）至 Trakt | `src/services/sync/trakt-service.ts`<br>`src/services/storage/sync-settings.ts` |
| **离线下载与书签** | 整季/单集下载 & 书签 | 支持电影单集下载与剧集「整季批量加入下载队列」；详情页直接展示已保存的时间点书签 | `src/services/playback/season-download-helper.ts`<br>`src/services/storage/bookmark-store.ts` |

---

## 4. 视频播放引擎与音画策略

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **播放策略与降级** | 硬解优先与转码兜底 | 优先硬件直接解码（H.264/HEVC/AV1），遇到异常自动降级为转码流；顶部实时展示策略角标 | `src/services/playback/playback-strategy.ts`<br>`src/services/playback/video-playback-service.ts` |
| **HDR 与杜比视听** | 动态范围 & 声道适配 | 自动探测 HDR10、HLG、Dolby Vision（不兼容设备平滑映射至 SDR）；支持杜比全景声/多声道直通、空间音频、低音增强（关闭/+3dB/+6dB）与立体声回退 | `src/services/playback/playback-strategy.ts`<br>`src/services/storage/audio-settings.ts` |
| **画质与码率档位** | 6 档清晰度切换 | 支持「原始画质（直链无损）」、「1080P 10M」、「1080P 6M」、「720P 4M」、「720P 2M」、「480P 1M」动态切换 | `src/services/playback/quality-preset-helper.ts` |
| **缓冲策略预设** | 4 档预载配置 | 提供「均衡模式（15~50s）」、「4K 原盘极速预载（60~180s）」、「弱网秒开（5~20s）」、「极客大容量缓存（120~300s）」 | `src/services/storage/buffer-settings.ts` |
| **视频滤镜调色** | 5 种画面滤镜 | 内置「标准原画」、「暖色护眼」、「暗场增强」、「鲜艳通透」、「经典黑白」滤镜叠加层并持久化 | `src/services/playback/video-filter-helper.ts`<br>`src/services/storage/video-filter-store.ts` |
| **画面与方向控制** | 比例 / 镜像 / 旋转 | 支持画面填充模式（`contain` / `cover` / `stretch`）、画面水平镜像翻转、横竖屏锁定/切换 | `src/screens/player/VideoPlayerScreen.tsx`<br>`src/components/player/PlayerControls.tsx` |
| **断点续播与倍速** | 智能续播 & 倍速记忆 | 播放 <10s 从头起播，>90% 标记完播，其余区间精准断点续播；支持多档倍速调节与「记住上次倍速」 | `src/core/resume/resume-resolver.ts`<br>`src/services/playback/resume-seek-helper.ts`<br>`src/services/storage/playback-settings.ts` |
| **片头片尾与连播** | 智能跳过与倒计时 | 支持自定义片头/片尾跳过时长（0~150s）、自动跳过片头/片尾开关，以及剧集剩余时间自动弹出下一集连播倒计时浮层（3~15s） | `src/services/storage/skip-settings.ts`<br>`src/components/player/AutoNextOverlay.tsx` |
| **睡眠定时与听剧** | 定时停止 & 后台音频 | 支持「15/30/45/60/90 分钟」或「播完当前集」自动停止播放；支持后台音频模式 | `src/services/storage/sleep-timer-store.ts` |

---

## 5. 字幕、弹幕、章节与辅助工具

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **智能音轨/字幕记忆** | 按剧集/片源记忆偏好 | 支持按首选语言（自动/中/英/日/韩）智能匹配音轨与字幕，并记忆用户手动切换过的音轨与字幕选择 | `src/services/playback/track-matcher.ts`<br>`src/services/storage/track-memory-store.ts` |
| **双语字幕系统** | 主/副双字幕独立渲染 | 支持同时加载主字幕与副字幕轨，内置 SRT 解析器与双语叠加层，支持独立调节字幕时间轴延迟（±秒） | `src/components/player/DualSubtitleOverlay.tsx`<br>`src/services/playback/srt-parser.ts` |
| **字幕样式定制** | 外观全面可调 | 支持字号（14/18/22/26）、距底距离（12/24/44）、透明度（100%/85%/70%）及「随视频画面缩放」 | `src/services/storage/subtitle-settings.ts` |
| **在线与本地字幕** | 搜索下载 & 文件导入 | 支持按语言（简中/繁中/英文）搜索并下载服务端远程字幕；支持从本地文件选择器导入 `.srt`/`.ass`/`.vtt` 等外挂字幕 | `src/components/player/OnlineSubtitleModal.tsx`<br>`src/services/playback/local-subtitle-helper.ts` |
| **实时弹幕系统** | 在线弹幕抓取与渲染 | 支持滚动、顶部、底部弹幕渲染；可调节透明度（0.2~1.0）、字号（12~20）、速度、显示区域（1/4、1/2、3/4、全屏）、屏蔽顶底弹幕与时间偏移（±30s） | `src/components/player/DanmakuOverlay.tsx`<br>`src/services/danmaku/danmaku-service.ts`<br>`src/services/danmaku/danmaku-types.ts` |
| **章节与高光书签** | 章节跳转 & 书签打点 | 支持内嵌章节抽屉列表与上/下一章快速跳转；支持播放中一键打点添加时间书签并随时回跳 | `src/components/player/ChapterDrawer.tsx`<br>`src/components/player/BookmarkDrawer.tsx`<br>`src/services/playback/chapter-helper.ts` |
| **A-B 区间复读** | 片段循环与微调 | 支持设置 A 点与 B 点开启区间循环播放，支持 A/B 点时间微调与一键清除 | `src/services/playback/ab-repeat-helper.ts` |
| **Trickplay 缩略图** | 进度条拖动预览 | 拖动进度条时实时解析并展示对应时间点的视频缩略图雪碧图预览 | `src/services/playback/trickplay-helper.ts` |

---

## 6. 交互手势、画中画、投屏与快捷键

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **全手势交互层** | 滑动 / 双击 / 长按 / 锁屏 | 左/右边缘纵向滑动调节系统亮度与媒体音量（支持左手模式反转）；横向滑动触发带目标时间与偏移量的 Seek HUD（4档灵敏度）；左右双击快进/退（5/10/15/30s），中央双击播放/暂停；长按触发 1.5x~3.0x 倍速快进；支持防误触屏幕锁 | `src/components/player/GestureOverlay.tsx`<br>`src/services/playback/gesture-helper.ts`<br>`src/services/storage/gesture-settings.ts` |
| **双模式画中画** | 系统原生 PiP + 应用内悬浮窗 | 支持 Android/iOS 系统级原生 PiP；同时提供应用内可拖拽、松手自动吸边的悬浮小窗播放器（支持暂停/恢复、回全屏展开、关闭与进度同步） | `src/components/player/FloatingPiPPlayer.tsx`<br>`src/stores/pip-store.ts` |
| **投屏与外部播放器** | AirPlay / DLNA & 7 款播放器 | 提供 AirPlay 隔空播放指引与 DLNA 流地址分享；支持一键调起 **Infuse、VidHub、SenPlayer、Outplayer、VLC、nPlayer、MX Player** 播放或导出直链 | `src/components/player/CastModal.tsx`<br>`src/components/player/ExternalPlayerModal.tsx`<br>`src/services/playback/external-player-helper.ts` |
| **键盘与遥控器** | 外接键盘 / TV D-Pad | 完整支持 Space（播/停）、方向键（快进退/音量）、M（静音）、F（全屏/PiP）、`[`/`]`/`R`（倍速）、C（字幕）、A（音轨）、L（锁屏）、S（极客看板）、D（弹幕）、B（书签）及遥控器 OK/Back 键 | `src/services/playback/keyboard-shortcuts.ts`<br>`src/components/player/KeyboardShortcutsModal.tsx` |
| **极客数据看板** | Stats for Nerds | 实时展示播放模式（直连/转码）、分辨率、视频/音频编码、码率、帧率、缓冲状态及设备解码诊断信息 | `src/components/player/StatsForNerdsModal.tsx` |

---

## 7. 沉浸式音乐系统

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **多源曲库浏览** | Emby / Subsonic / 洛雪音源 | 支持切换 Emby/Jellyfin 音乐库、导入 Subsonic 服务器与洛雪（LX）自定义音源脚本，按歌曲、专辑、歌手分类浏览与远程搜索 | `src/screens/music/MusicScreen.tsx`<br>`src/services/music-source/subsonic-client.ts`<br>`src/services/music-source/lx-music-source.ts`<br>`src/components/music/ImportMusicSourceModal.tsx` |
| **后台服务与播控** | Foreground Service | 基于 `react-native-track-player` 实现后台持续播放、Android 前台服务保活与系统锁屏/控制中心媒体信息及切歌控制 | `src/services/playback/track-player-service.ts`<br>`src/services/playback/audio-player-service.ts`<br>`src/stores/music-player-store.ts` |
| **全局迷你播放栏** | 悬浮 MiniPlayer | 常驻底部导航栏上方，展示专辑封面、歌名/歌手、实时进度条及播放/暂停/下一曲快捷控制 | `src/components/player/MiniPlayer.tsx` |
| **全屏音乐播放器** | 频谱 / 黑胶 / 歌词三视图 | 1. **频谱视图**：动态音频频谱可视化；<br>2. **黑胶视图**：Reanimated UI 线程驱动的黑胶唱片旋转动效；<br>3. **歌词视图**：毫秒级 LRC 歌词解析、当前行居中自动滚动与点击歌词跳转；<br>支持单曲循环、列表循环、随机播放及实时播放队列抽屉 | `src/screens/music/MusicPlayerScreen.tsx`<br>`src/components/music/AudioSpectrumVisualizer.tsx`<br>`src/core/lrc/lrc-parser.ts` |

---

## 8. 个人中心、离线下载与系统安全

| 功能模块 | 功能特性 | 能力说明 | 核心源码 |
| :--- | :--- | :--- | :--- |
| **个人中心（我的）** | 个人资产与快捷入口 | 展示当前服务器/挂载源/115 状态摘要，提供观看历史、播放列表、离线下载、本地视频与音乐馆快捷入口及最近观看记录 | `src/screens/profile/ProfileScreen.tsx` |
| **观看历史与播放列表** | 历史追溯 & 自定义片单 | 记录跨源观影进度与时间并支持一键续播或清空；支持创建、管理自定义播放列表并随时向片单增删影片 | `src/components/media/WatchHistoryModal.tsx`<br>`src/components/media/PlaylistCenterModal.tsx`<br>`src/components/media/AddToPlaylistModal.tsx` |
| **离线下载中心** | 任务队列与离线优先 | 支持下载进度追踪、暂停/删除、已用空间统计；在有离线缓存时点击播放自动优先使用本地离线文件，免流量消耗 | `src/components/media/DownloadCenterModal.tsx`<br>`src/services/storage/download-store.ts` |
| **4 分区系统设置** | 源与存储 / 播放音画 / 片库排版 / 诊断关于 | 集中管理服务器与挂载源、NFO 刮削、音轨/字幕/智能选源偏好、片库网格与角标、快捷键查看、缓存清理与版本信息 | `src/screens/settings/SettingsScreen.tsx`<br>`src/screens/settings/settings-tabs.ts` |
| **外观主题与毛玻璃** | 浅色 / 深色 / 跟随系统 | 支持三模式主题切换；采用 `expo-blur` 实现悬浮毛玻璃底部导航栏与 Apple HIG 风格卡片布局 | `src/services/storage/theme-store.ts`<br>`src/theme/colors.ts`<br>`src/navigation/MainTabNavigator.tsx` |
| **网络保护与测速** | 蜂窝拦截 & 服务器 Ping | 实时监测 WiFi/蜂窝网络状态，移动网络起播前弹窗拦截提示（支持本次允许/关闭提醒）；支持服务器延迟检测 | `src/services/network/network-service.ts`<br>`src/components/common/CellularWarningModal.tsx`<br>`src/services/network/server-ping.ts` |
| **QoS 指标与安全审计** | 全链路监控 & 凭证加密 | 采集起播耗时（TTFF）、P95 延迟、缓冲频次、硬解命中率与失败率；使用动态设备盐（Dynamic Device Vault Salt）加密存储密码/Token/Cookie，支持 IP 脱敏展示 | `src/services/metrics/playback-metrics.ts`<br>`src/services/storage/credential-security.ts`<br>`src/services/api/url-helper.ts` |

---

## 9. 商业授权与免费 / Pro 功能分层矩阵（双端统一契约）

> 移动端与桌面端共用同一套多产品激活服务端与 Ed25519 离线验签协议，当前处于**策略同步与待接入阶段**（客户端授权模块待落地）。

### 9.1 商业与设备策略

- **商业模式**：免费基础版（Free）+ Pro 付费全解锁（默认一次性永久买断 `exp: null`，协议前向兼容限时/订阅 `exp: unix_sec`）。
- **产品标识**：`productId = "qy-player"`（桌面端与移动端共用同一产品 ID 及同一对 Ed25519 公私钥）。
- **设备席位**：单激活码默认支持最多 **6 台设备**（`maxDevices = 6`），桌面端与移动端共享席位，支持客户端自助解绑与网页自助门户踢出旧设备换机；通过 `platform` 字段区分 `linux | win32 | darwin | android | ios`。
- **免费版底线原则**：保证完整好用的基础影音/音乐播放器体验，不做水印、弹窗倒计时等破坏基础播放的限制。

### 9.2 免费基础版（Free）能力边界

- 本地视频/音频基础播放、倍速调节、断点续播、基础单轨字幕、LRC 歌词显示、基础片库扫描与搜索。
- 最多添加 **1 个** Jellyfin / Emby 媒体服务器（`FREE_MAX_SERVERS = 1`）。

### 9.3 Pro 付费全解锁功能矩阵（18 项 `FeatureId` 映射）

> 激活一次 Pro 授权即解锁全部特性；移动端保持同一套 `FeatureId` 语义，并按移动端特性完成映射与门控接入。

| 分类 | `FeatureId` | 策略定义 | 移动端现状与对应模块 |
| :--- | :--- | :--- | :--- |
| **影视增强** | `unlimited-servers` | 无限媒体服务器（突破免费版 1 个 Jellyfin/Emby 上限） | **已实现多服务器**（`auth-store.ts`、`ServerSwitcherModal.tsx`），待接入 `FREE_MAX_SERVERS = 1` 门控 |
| **影视增强** | `dual-subtitles` | 双语副字幕（主/副字幕同时加载与延迟微调） | **已实现**（`DualSubtitleOverlay.tsx`、`PlayerControls.tsx`） |
| **影视增强** | `online-subtitles` | 在线字幕搜索与下载 | **已实现**（`OnlineSubtitleModal.tsx`） |
| **影视增强** | `danmaku` | 实时弹幕（在线匹配与本地 XML/JSON 弹幕导入） | **已实现在线弹幕**（`DanmakuOverlay.tsx`、`danmaku-service.ts`）；本地弹幕导入按需补充 |
| **影视增强** | `audio-only` | 纯听剧省电模式 | **已支持后台音频模式**（`VideoPlayerScreen.tsx`），可映射为纯听剧省电开关 |
| **影视增强** | `quality-switch` | 动态清晰度切换（直连原画与多档转码切换） | **已实现**（`quality-preset-helper.ts`） |
| **影视增强** | `dlna-cast` | DLNA 局域网投屏 | **已实现投屏入口**（`CastModal.tsx`） |
| **影视增强** | `trakt-sync` | Trakt 观影同步 | **已实现**（`trakt-service.ts`、`sync-settings.ts`） |
| **影视增强** | `custom-shortcuts` | 高级自定义快捷键 / 移动端对应自定义手势 | **已实现手势设置与快捷键**（`gesture-settings.ts`、`keyboard-shortcuts.ts`） |
| **音乐增强** | `audio-fx` | 参量均衡器（EQ）、声场音效与 ReplayGain | **已实现空间音频与低音增强**（`audio-settings.ts`）；参量 EQ / ReplayGain 可按需扩展 |
| **音乐增强** | `desk-lyrics` | 桌面悬浮歌词 / 移动端悬浮歌词 | **待实现**（当前为全屏 LRC 歌词，移动端可扩展全局悬浮歌词或标记端侧差异） |
| **音乐增强** | `music-spectrum` | 高帧率音频频谱 / 离线精准频谱 | **已实现频谱可视化**（`AudioSpectrumVisualizer.tsx`） |
| **音乐增强** | `compact-mode` | 精简迷你浮窗 / 移动端小窗模式 | **已实现**（`FloatingPiPPlayer.tsx`、`MiniPlayer.tsx`） |
| **音乐增强** | `subsonic-and-custom-music` | Subsonic / Navidrome 与自定义音源 | **已实现**（`subsonic-client.ts`、`lx-music-source.ts`、`ImportMusicSourceModal.tsx`） |
| **库管理与效率** | `remote-mounts` | 远程网盘与 WebDAV 挂载（WebDAV / OpenList / 115） | **已实现**（`webdav-client.ts`、`openlist-client.ts`、`pan115-client.ts`） |
| **库管理与效率** | `metadata-editor` | NFO 元数据编辑器 | **已实现 NFO 解析刮削**（`nfo-parser.ts`）；编辑写回能力按需扩展 |
| **库管理与效率** | `offline-downloads` | 离线缓存下载中心 | **已实现**（`DownloadCenterModal.tsx`、`download-store.ts`） |
| **库管理与效率** | `safe-delete` | 两阶段安全删除 | **待实现**（后续库管理删除操作可接入两阶段确认与门控） |

### 9.4 双端共用激活协议与接口规范

- **Token 格式**：`lic1.<base64url(JSON payload)>.<base64url(Ed25519 signature)>`（签名原文严格为 `lic1.<base64url(JSON payload)>`，RFC 4648 base64url 无填充）。
- **Payload 结构**：
  `{ "v": 1, "pid": "qy-player", "lid": "...", "keyHint": "QYP-****-8F2A", "plan": "pro", "features": [], "mid": "<16位小写hex>", "iat": 1764200000, "exp": null, "maxDevices": 6 }`
- **本地验签 4 项规则**：
  1. 使用内置 Ed25519 公钥验签；
  2. 强制校验 `payload.pid === "qy-player"`（防跨产品串用）；
  3. 若 `payload.mid !== ""`，校验与本机 `machineId` 一致；
  4. 若 `payload.exp !== null`，校验未过期且未发生明显系统时间回拨（容差 3600 秒）。
- **机器码规范**：原始设备标识经 `SHA-256("qyp-mid-v1:" + raw.trim().toLowerCase())` 取前 16 位小写 hex；UI 展示短码为 `MID-XXXX-XXXX-XXXX-XXXX`。移动端 Android 建议取 `ANDROID_ID`（或持久化安装 UUID），iOS 使用 Keychain 持久化安装 UUID。
- **双通道与服务端接口**：
  - **在线激活**：`POST /v1/license/activate`（传 `productId, licenseKey, machineId, deviceName, platform, appVersion`），返回 `token` 后客户端必须再次本地验签再持久化。
  - **离线激活**：支持粘贴 `lic1...` 文本或导入 `.lic` 文件，纯本地验签解锁。
  - **本机解绑**：`POST /v1/license/deactivate`（传 `productId, licenseId, machineId`）。
  - **软状态检查**：`GET /v1/license/status?productId=...&licenseId=...&machineId=...`（每 7 天后台静默检查一次；网络异常或超时绝不误锁已激活用户）。
  - **统一错误码**：`INVALID_KEY`、`PRODUCT_MISMATCH`、`LICENSE_REVOKED`、`LICENSE_EXPIRED`、`MAX_DEVICES_REACHED`（HTTP 409，附 `maxDevices: 6`）、`RATE_LIMITED`。

### 9.5 桌面端参考路径

- 服务端立项规格书：`/home/qiuyuan/vscode/qy-player/docs/LICENSE-SERVER-SPEC.md`
- 共享契约与功能清单：`/home/qiuyuan/vscode/qy-player/src/shared/license.ts`
- 客户端 Ed25519 验签参考：`/home/qiuyuan/vscode/qy-player/src/main/modules/license/verifier.ts`
- 本地测试发码 CLI：`/home/qiuyuan/vscode/qy-player/scripts/license-keygen.mjs`

