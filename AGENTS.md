This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Product Constitution (Mandatory)

Before adding any feature or changing architecture, read and follow [`PRODUCT_CONSTITUTION.md`](./PRODUCT_CONSTITUTION.md):
- Enforce a single `IMediaSourceProvider` / `UnifiedMediaItem` contract (do not branch by source type in UI/navigation).
- Keep playback resume, track matching, history, and error fallback logic in headless controllers rather than screen components.
- Never ship placeholder/simulated UI, hardcoded hardware capability guesses, or fake success paths; pass the 3-question admission gate before adding new scope.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

This repository uses **`pnpm`** (`pnpm-lock.yaml` and `pnpm-workspace.yaml` with `patches/react-native-track-player.patch`). Always use `pnpm install` (not `npm install`) so native patches are applied.

```bash
npx expo install <package>  # resolves SDK-compatible versions
pnpm start                  # start the dev server
pnpm lint                   # lint
pnpm typecheck              # typecheck
pnpm test                   # jest unit tests
pnpm doctor                 # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint, typecheck, and tests before declaring any task done.

## Navigation & Routing

- Use **React Navigation** (`@react-navigation/native`, `@react-navigation/native-stack`, `@react-navigation/bottom-tabs`) defined in `src/navigation/` (`RootNavigator.tsx` and `MainTabNavigator.tsx`). Do not introduce `expo-router` or `src/app/`.
- Screens live in `src/screens/`, reusable UI in `src/components/`, services in `src/services/`, and Zustand stores in `src/stores/`.

## 版本号规范（Versioning Rules）

本项目版本号统一采用 **“年(两位)周(两位)自增编号(两位)”** 规则，后续所有发版、构建打包必须严格遵守如下规范：

### 1. 结构定义：`YY.WW.NN`
- **年 (YY, 2位)**：公历年份后两位（例如 2026 年为 `26`）。
- **周 (WW, 2位)**：ISO-8601 标准自然周序号，固定两位，不足两位前缀补零（`01` ~ `53`，例如第 47 周为 `47`，第 5 周为 `05`）。
- **自增编号 (NN, 2位)**：当周发版序号，固定两位，从 `01` 开始自增（`01` ~ `99`，跨周自动重置为 `01`）。

### 2. 各配置文件映射关系
- **应用展示版本号 (`version`)**：格式为 `YY.WW.NN`（例如：`26.47.01`）。
  - 同步写入：`app.json` (`expo.version`)、`package.json` (`version`)、`src/core/constants/version.ts` (`APP_VERSION`)。
- **Android 构建版本号 (`versionCode`)**：格式为纯数字整数 `YYWWNN`（例如：`264701`）。
  - 写入：`app.json` (`expo.android.versionCode`)。
  - 说明：符合 Android `versionCode` 必须为单调递增 32 位整型的要求（上限 21 亿，`YYWWNN` 约为 26 万，极其安全且天然单调递增）。
- **iOS 构建版本号 (`buildNumber`)**：格式为字符串 `"YYWWNN"`（例如：`"264701"`）。
  - 写入：`app.json` (`expo.ios.buildNumber`)。
- **EAS 配置**：`eas.json` 的 `cli.appVersionSource` 必须设为 `"local"`，确保 EAS 云端构建严格遵从代码仓库 `app.json` 中的本地版本配置。

### 3. 发版操作规范
后续每次发版、构建安装包前，必须执行：
1. **自动推进版本号**：运行 `pnpm run bump-version`（或 `node scripts/bump-version.js`），脚本会自动获取当前 ISO 年周并递增当周序号，同步刷新所有版本配置。
2. **完整校验**：运行 `pnpm typecheck` 与 `pnpm test`，确保 0 错误、0 警告。
3. **打包指令**：再行执行 `eas build` 或本地构建。

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
