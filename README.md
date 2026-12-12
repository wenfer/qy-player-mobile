# QY-PLAYER (秋月流媒体移动客户端)

[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020.svg?style=flat&logo=expo)](https://expo.dev)
[![React Native 0.88](https://img.shields.io/badge/React%20Native-0.88.1-61DAFB.svg?style=flat&logo=react)](https://reactnative.dev)
[![TypeScript 6](https://img.shields.io/badge/TypeScript-Strict-3178C6.svg?style=flat&logo=typescript)](https://www.typescriptlang.org)
[![Tests](https://img.shields.io/badge/Tests-74%2B%20Suites-success.svg?style=flat&logo=jest)](https://jestjs.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

一款基于 Expo SDK 58 与 React Native 架构打造的高性能私人媒体跨平台移动端客户端（自建影视 + 私有音乐），原生支持 **Jellyfin、Emby、115 网盘、WebDAV、OpenList 与 Subsonic/Navidrome** 媒体源。集成全手势影视播放器、外挂/内嵌/双语字幕、QoS 起播指标采集、黑胶唱机动态音乐与毫秒级 LRC 歌词同步、应用内与系统画中画（PiP）、移动蜂窝流量保护与双主题设计。架构演进与需求准入严格遵循 [`PRODUCT_CONSTITUTION.md`](./PRODUCT_CONSTITUTION.md)。

---

## 核心特性

### 1. 五源统一聚合体系 (Unified Media Source)
- **标准契约架构**：统一定义 `IMediaSourceProvider`、`UnifiedMediaItem` 与 `UnifiedStreamInfo` 规范接口，五种源共用底层播放器。
- **Jellyfin / Emby 私有影音库**：支持多服务器档案漫游、HTTP/HTTPS 与端口智能探测、用户鉴权与进度心跳上报。
- **115 云盘直接挂载**：支持 115 官方 App 扫码登录与 Cookie 持久化，支持文件目录递归浏览、直链秒播与画中画。
- **WebDAV 网络存储直连**：完整实现 RFC 4918 PROPFIND XML 解析器与 Basic Auth 认证，支持海报/NFO 智能配对与直链解析。
- **OpenList / AList 目录聚合**：原生对接 REST API，支持 Token 认证、路径递归检索、原始流直接播放。
- **NFO 刮削元数据增强**：支持影视 NFO 刮削解析（标题、原名、出品年代、IMDb/豆瓣评分、演员阵容、简介长文），内置 XML 实体解码与注释过滤。

### 2. 影视流媒体与高级播放策略
- **精准断点续播**：遵循纯业务决策规则（播放进度 < 30 秒从头起播，> 90% 标记完播，其余区间精准断点跳转）。
- **直连失败自动降级**：优先以直连原画起播，遇到真实播放错误自动降级至兼容转码流，杜绝黑屏卡死。
- **字幕与音轨智能记忆**：支持内嵌与外挂/双语字幕轨切换，按剧集维度自动记忆并匹配用户的音轨与字幕偏好。
- **专业级交互手势层**：
  - 左屏纵向滑动：无级调节系统级屏幕亮度；
  - 右屏纵向滑动：无级调节媒体播放音量；
  - 水平横向滑动：带目标时间戳与偏移量的快进/后退交互 HUD；
  - 左右侧双击：±10 秒快进/后退；中央双击：即时暂停/播放；
  - 屏幕长按：触发 **2.0X 倍速快进**，松手平滑恢复预设播放速率。
- **片尾智能连播**：正片播放至剩余 15 秒区间内，自动弹出下一集倒计时浮层，支持一键连播或取消。
- **画中画与异形屏安全区适配**：支持系统级原生画中画（PiP）浮窗，横屏沉浸式全屏自动避让 iPhone 灵动岛/刘海与各类 Android 打孔屏。

### 3. 沉浸式音乐系统
- **私有音乐免费开放**：完整支持 Jellyfin / Emby 音乐库、Subsonic / Navidrome 私有曲库及本地音频扫描管理。
- **洛雪（LX）扩展音源（Pro 特色）**：支持通过 Pro 授权按需懒加载沙盒解析自定义 LX 音源。
- **前台保活与远程控制**：集成 `react-native-track-player` 守护前台服务（Foreground Service），在后台锁屏、系统控制中心提供封面、歌名与切歌/进度控制。
- **全局底部浮动迷你栏（MiniPlayer）与黑胶播放器**：
  - 常驻底栏上方，提供专辑微缩缩略图、歌名艺术家、流线型播放进度与即时切歌操作；
  - 基于 React Native Reanimated UI 线程黑胶唱片平滑无损旋转与唱针动态搭放动效，配合毫秒级 LRC 歌词实时同步与点选 Seek。

### 4. QoS 体验指标与安全审计
- **全链路播放指标监控**：采集首帧渲染耗时（TTFF）、P95 延迟、缓冲频次与缓冲时长占比、硬件解码命中率及播放失败率。
- **凭证安全加固**：使用 `expo-secure-store` 将 32 字节主密钥托管至系统 Keychain / Android Keystore，并结合 `tweetnacl` XSalsa20-Poly1305 AEAD（`enc3:`）加密本地 Token、密码与 Cookie，兼容旧版 `enc:`/`enc2:` 迁移；所有日志输出强制经过安全脱敏过滤器，登出彻底覆写清理。

### 5. 系统集成与网络保护
- **移动流量串流保护**：实时监听 WiFi / 蜂窝状态，播放前拦截并提示流量消耗，支持「本次允许」与「永久关闭提醒」。
- **Apple HIG 视觉设计与毛玻璃材质**：遵循苹果 Human Interface Guidelines 设计规范，采用 System Grouped 浅灰背景（`#F2F4F8`）、纯白圆角分组卡片、Apple 官方系统功能色，结合原生 `expo-blur` 悬浮式毛玻璃 Dock 底部导航栏与微胶囊音乐播放器，影视全屏模式保持沉浸暗色。
- **存储与缓存管控**：支持一键清理本地磁盘与图片内存缓存，释放移动设备存储空间。

---

## 技术栈

| 模块 | 技术选型 | 说明 |
| :--- | :--- | :--- |
| **运行时** | Expo SDK 58 (~58.1.1) / React Native 0.88.1 | 支持新架构 Fabric 与 TurboModule |
| **语言** | TypeScript 6.0 (Strict Mode) | 全链路严格类型约束 |
| **状态管理** | Zustand 5.0 | 极简轻量、高效解耦的状态机 |
| **本地存储** | MMKV (react-native-mmkv 4.3) | 高性能键值存储，集成 AsyncStorage/Memory 无缝回退 |
| **视频播放** | react-native-video 6.19.3 | 支持 ExoPlayer / AVPlayer 原生视频内核与 PiP |
| **音频服务** | react-native-track-player 4.1.2 (pnpm patch) | Android Foreground Service / iOS RemoteCommand |
| **动效框架** | react-native-reanimated 4.7.1 | UI 线程 60fps 硬件加速动效 |
| **图片渲染** | expo-image 58.0 | 高性能图片渲染，集成智能内存与磁盘二级缓存 |
| **自动化测试**| Jest 30 + ts-jest | 74+ 测试套件 / 580+ 单元测试 |

---

## 快速上手

### 1. 安装依赖
本项目使用 **`pnpm`** 管理依赖及 `patches/react-native-track-player.patch` 原生补丁（请勿使用 `npm install`，否则原生音频补丁不会生效）：
```bash
pnpm install
```

### 2. 启动开发服务器
```bash
pnpm start
# 或直接启动对应平台开发模式
pnpm android
pnpm ios
```

### 3. 代码质量与自动化验证
在提交任何代码或发布前，请确保通过以下全量质量流水线：
```bash
# 1. 运行全部单元测试
pnpm test

# 2. 静态严格类型检查
pnpm typecheck

# 3. 运行 Expo ESLint
pnpm lint

# 4. 运行 Expo Doctor 依赖与配置健康诊断
pnpm doctor
```

---

## 打包与发布 (EAS Build)

项目已完整配置 [`eas.json`](./eas.json) 与 [`app.json`](./app.json)。

### 构建独立安装包 (Android APK)
无需配置本地复杂的 Android Studio 工具链，直接使用 EAS 云端构建独立 APK 用于真机分发与测试：
```bash
npx eas-cli build --platform android --profile preview
```

### 构建应用商店正式包 (Google Play AAB)
```bash
npx eas-cli build --platform android --profile production
```

### 构建 iOS 模拟器测试包 (无需苹果开发者证书)
```bash
npx eas-cli build --platform ios --profile preview
```

### 构建 iOS 正式包 (TestFlight / App Store)
```bash
npx eas-cli build --platform ios --profile production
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
│   ├── __tests__/           # 自动化测试套件 (74+ suites)
│   ├── components/          # 基础与业务组件
│   │   ├── auth/            # 二维码扫描、多服务器切换模态框
│   │   ├── common/          # Toast 浮层、蜂窝警告对话框
│   │   ├── media/           # 海报卡片、封面缩略图组件
│   │   └── player/          # 视频手势层、控制器、片尾连播、迷你音乐栏
│   ├── core/                # 纯函数核心业务算法
│   │   ├── lrc/             # 毫秒级 LRC 歌词解析器与二分查找定位
│   │   └── resume/          # 断点续播纯逻辑决策机
│   ├── navigation/          # 4 Tab 底部导航与全局路由定义
│   │   ├── MainTabNavigator.tsx
│   │   └── RootNavigator.tsx
│   ├── screens/             # 页面视图层
│   │   ├── auth/            # 服务器连接与登录页
│   │   ├── home/            # 放映（继续观看、最近更新与聚合入口）
│   │   ├── library/         # 片库浏览与自定义挂载管理
│   │   ├── media/           # 影视剧集详情页
│   │   ├── music/           # 音乐馆浏览与全屏黑胶播放器
│   │   ├── player/          # 沉浸式横屏视频播放页与生命周期 Hook
│   │   └── settings/        # 系统设置、个人中心面板、QoS 诊断与缓存清理
│   ├── services/            # 系统底层服务
│   │   ├── api/             # Jellyfin/Emby HTTP Client 与协议嗅探
│   │   ├── network/         # 蜂窝/WiFi 网络监听与保护
│   │   ├── playback/        # 无 UI 播控控制器、心跳上报与音频服务
│   │   └── storage/         # SecureStore 密钥库 + MMKV 多分区持久化存储
│   └── stores/              # Zustand 全局状态与 4 领域聚合门面
│       ├── domains/         # source / playback / library / app 领域聚合
│       ├── auth-store.ts    # 认证、服务器列表与自动重连状态机
│       └── music-player-store.ts # 播放队列、歌词同步与模式切换
├── app.json                 # Expo 原生插件与权限配置
├── eas.json                 # EAS 云端构建配置
├── package.json
└── tsconfig.json
```

---

## 开源许可证

本项目采用 [MIT 许可证](./LICENSE)。
