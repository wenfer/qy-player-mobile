# QY Player Mobile (秋月流媒体移动客户端)

[![Expo SDK 57](https://img.shields.io/badge/Expo-SDK%2057-000020.svg?style=flat&logo=expo)](https://expo.dev)
[![React Native 0.86](https://img.shields.io/badge/React%20Native-0.86.3-61DAFB.svg?style=flat&logo=react)](https://reactnative.dev)
[![TypeScript 6](https://img.shields.io/badge/TypeScript-Strict-3178C6.svg?style=flat&logo=typescript)](https://www.typescriptlang.org)
[![Tests](https://img.shields.io/badge/Tests-66%2F66%20Passing-success.svg?style=flat&logo=jest)](https://jestjs.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

一款基于 Expo SDK 57 与 React Native 架构打造的高性能多媒体跨平台移动端客户端，原生支持 Jellyfin 与 Emby 媒体服务器。集成了影视原画/转码全手势播放、黑胶唱机动态音乐与毫秒级 LRC 歌词同步、画中画（PiP）、移动蜂窝流量保护与多服务器无缝漫游。

---

## 核心特性

### 1. 影视流媒体全能播放 (Milestone M2)
- **精准断点续播**：遵循纯业务决策规则（播放进度 < 10 秒从头起播，> 90% 标记完播，其余区间精准无损断点跳转）。
- **原画直链 / 服务端转码流一键切换**：支持原始媒体容器格式直接透传播放，以及通过 Jellyfin 实时 HLS 转码流（兼容特殊音频或弱网场景）。
- **专业级交互手势层**：
  - 左屏纵向滑动：无级调节系统级屏幕亮度；
  - 右屏纵向滑动：无级调节媒体播放音量；
  - 水平横向滑动：带目标时间戳与偏移量的快进/后退交互 HUD；
  - 左右侧双击：±10 秒快进/后退；中央双击：即时暂停/播放；
  - 屏幕长按：触发 **2.0X 倍速快进**，松手平滑恢复预设播放速率。
- **片尾智能连播**：正片播放至剩余 15 秒区间内，自动弹出下一集倒计时浮层，支持一键连播或取消。
- **画中画与异形屏安全区适配**：支持系统级原生画中画（PiP）浮窗，横屏沉浸式全屏自动避让 iPhone 灵动岛/刘海与各类 Android 打孔屏。

### 2. 沉浸式音乐系统 (Milestone M3)
- **前台保活与远程控制**：集成 `react-native-track-player` 守护前台服务（Foreground Service），在后台锁屏、系统控制中心提供封面、歌名与切歌/进度控制。
- **全局底部浮动迷你栏（MiniPlayer）**：常驻底栏上方，提供专辑微缩缩略图、歌名艺术家、流线型播放进度与即时切歌操作。
- **全屏黑胶播放器**：
  - 基于 React Native Reanimated UI 线程黑胶唱片平滑无损旋转与唱针动态搭放动效；
  - 毫秒级 LRC 歌词实时平滑居中滚动同步，支持点选任意行歌词立即 Seek 跳转；
  - 实时歌曲列表抽屉弹层，支持单曲循环、列表循环与随机播放。

### 3. 服务连接与多账号漫游 (Milestone M1)
- **智能连接嗅探**：支持局域网 IP / 远程域名手动录入或摄像头扫码直连，自动探测 `http/https` 协议与 `8096/8920/443` 端口。
- **多服务器档案存储**：支持保存多个服务器与用户 Token，提供快速切换弹窗，冷启动 500ms 内静默自动重连恢复。
- **流媒体大厅海报墙**：主页智能聚合继续观看、最新入库与全景影视库大厅（横向胶囊分类 + 双列网格瀑布流展示）。

### 4. 115 网盘直连与 NFO 刮削影视大厅
- **双模自动登录**：支持 115 App 官方二维码扫码授权（无需抓包），同时支持手动粘贴并持久化存储 Cookie（UID/CID/SEID），二次启动静默验证保持登录态。
- **目录递归与文件流直解**：支持浏览 115 网盘目录与子文件夹面包屑导航。
- **自动读取与解析 NFO 刮削元数据**：自动读取同级目录下的 `movie.nfo`、`tvshow.nfo`、`*.nfo` XML 文件以及配对海报（`poster.jpg`/`folder.jpg`），直接解析并结构化呈现中文片名、原名、出品年份、IMDb/豆瓣评分、演职员表与剧情长文。
- **原画无损秒播**：点击影视海报卡片，直接调用 115 直链提取接口，无缝接驳至全局手势播放器，畅享原画播放与画中画功能。

### 5. 系统集成与网络保护 (Milestone M4)
- **移动流量串流保护**：实时监听 WiFi / 蜂窝状态，播放前拦截并提示流量消耗，支持「本次允许」与「永久关闭提醒」。
- **存储与缓存管控**：支持一键清理本地磁盘与图片内存缓存，释放移动设备存储空间。

---

## 技术栈

| 模块 | 技术选型 | 说明 |
| :--- | :--- | :--- |
| **运行时** | Expo SDK 57 (~57.0.26) / React Native 0.86.3 | 支持新架构 Fabric 与 TurboModule |
| **语言** | TypeScript 6.0 (Strict Mode) | 全链路严格类型约束 |
| **状态管理** | Zustand 5.0 | 极简轻量、高效解耦的单例状态机 |
| **本地存储** | MMKV (react-native-mmkv) | 高性能键值存储，集成 AsyncStorage/Memory 无缝回退 |
| **视频播放** | react-native-video 6.19.3 | 支持 ExoPlayer / AVPlayer 原生视频内核与 PiP |
| **音频服务** | react-native-track-player 4.1.2 | Android Foreground Service / iOS RemoteCommand |
| **动效框架** | react-native-reanimated 4.5.1 | UI 线程 60fps 硬件加速动效 |
| **图片渲染** | expo-image 57.0.5 | 高性能图片渲染，集成智能内存与磁盘二级缓存 |
| **自动化测试**| Jest 29 + ts-jest | 100% 通过 9 个测试套件，66 项独立单元测试 |

---

## 快速上手

### 1. 安装依赖
本项目推荐使用 `npm` 或 `pnpm`：
```bash
npm install
```

### 2. 启动开发服务器
```bash
npm run start
# 或直接启动对应平台开发模式
npm run android
npm run ios
```

### 3. 代码质量与自动化验证
在提交任何代码或发布前，请确保通过以下全量质量流水线：
```bash
# 1. 运行全部单元测试 (7 Suites / 60 Tests)
npm test

# 2. 静态严格类型检查
npm run typecheck

# 3. 运行 Expo ESLint
npm run lint

# 4. 运行 Expo Doctor 依赖与配置健康诊断 (21 Checks)
npm run doctor
```

---

## 打包与发布 (EAS Build)

项目已完整配置 [`eas.json`](file:///Users/admin/vscode/qy-player-mobile/eas.json) 与 [`app.json`](file:///Users/admin/vscode/qy-player-mobile/app.json)。

### 构建独立安装包 (Android APK)
无需配置本地复杂的 Android Studio 工具链，直接使用 EAS 云端构建独立 APK 用于真机分发与测试：
```bash
npx eas-cli build --platform android --profile preview
```

### 构建应用商店正式包 (Google Play AAB)
```bash
npx eas-cli build --platform android --profile production
```

### 本地编译开发版 (Development Build)
```bash
# 生成本地原生工程并运行
npx expo run:android
npx expo run:ios
```

---

## 项目结构指南

```
qy-player-mobile/
├── assets/                  # 应用图标、自适应启动图
├── docs/                    # 软件架构、开发规范与验收标准文档
│   ├── ACCEPTANCE_CRITERIA.md
│   ├── ARCHITECTURE.md
│   ├── CODING_STANDARDS.md
│   └── DEVELOPMENT_PLAN.md
├── src/
│   ├── __tests__/           # 自动化测试套件 (60 tests)
│   ├── components/          # 基础与业务组件
│   │   ├── auth/            # 二维码扫描、多服务器切换模态框
│   │   ├── common/          # Toast 浮层、蜂窝警告对话框
│   │   ├── media/           # 海报卡片、封面缩略图组件
│   │   └── player/          # 视频手势层、控制器、片尾连播、迷你音乐栏
│   ├── core/                # 纯函数核心业务算法
│   │   ├── lrc/             # 毫秒级 LRC 歌词解析器与二分查找定位
│   │   └── resume/          # 断点续播纯逻辑决策机
│   ├── navigation/          # 路由与底栏导航定义
│   │   ├── MainTabNavigator.tsx
│   │   └── RootNavigator.tsx
│   ├── screens/             # 页面视图层
│   │   ├── auth/            # 服务器连接与登录页
│   │   ├── home/            # 首页海报墙与媒体胶囊
│   │   ├── library/         # 媒体库大厅分类网格
│   │   ├── media/           # 影视剧集详情页
│   │   ├── music/           # 音乐馆浏览与全屏黑胶播放器
│   │   ├── player/          # 沉浸式横屏视频播放页
│   │   └── settings/        # 系统设置、流量开关与缓存清理
│   ├── services/            # 系统底层服务
│   │   ├── api/             # Jellyfin/Emby HTTP Client 与协议嗅探
│   │   ├── network/         # 蜂窝/WiFi 网络监听与保护
│   │   ├── playback/        # 视频生命周期上报与音频后台服务
│   │   └── storage/         # MMKV 多分区持久化存储
│   └── stores/              # Zustand 全局状态
│       ├── auth-store.ts    # 认证、服务器列表与自动重连状态机
│       └── music-player-store.ts # 播放队列、歌词同步与模式切换
├── app.json                 # Expo 原生插件与权限配置
├── eas.json                 # EAS 云端构建配置
├── package.json
└── tsconfig.json
```

---

## 开源许可证

本项目采用 [MIT 许可证](file:///Users/admin/vscode/qy-player-mobile/LICENSE)。
