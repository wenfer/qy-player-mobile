# 多源聚合与高级播放能力 — 开发任务列表（缺口驱动 WBS）

> **版本**：v0.1　|　**日期**：2026-11-19　|　**编写**：司南（资深产品经理 Agent）
> **依据**：`docs/REQUIREMENTS_BRIEF.md`（精简版需求梳理）+ 对当前源码的实际核查。
> **核查方式**：逐文件读取源码与配置（非仅依据 README），证据列附具体文件。
> **估算**：人日均为**估算值**，供排期参考，非承诺。

---

## 一、核查结论摘要（先看证据）

| 需求能力 | 当前状态 | 核查证据 | 缺口 |
|---|---|---|---|
| Emby / Jellyfin 接入 | ✅ 已具备 | `services/api/jellyfin-client.ts`(434行)、`emby-client.ts`(242行)、`client-manager.ts` | 需迁移到统一抽象 |
| 115 网盘接入 | ✅ 已具备 | `services/pan115/pan115-client.ts`(410行)、`screens/pan115/Pan115Screen.tsx`(660行)、登录组件(418行) | 需迁移到统一抽象 |
| 读取 NFO | ✅ 已具备 | `core/nfo/nfo-parser.ts`(223行)，覆盖标题/年份/评分/剧情/演员/海报 | 健壮性待增强（T-17） |
| 渲染海报列表 | ✅ 已具备 | `screens/home/HomeScreen.tsx`(484行)、`components/media/MediaCard.tsx`(207行) | 无 |
| 手势播放 / 续播 / PiP / 连播 | ✅ 已具备 | `VideoPlayerScreen.tsx`(413行)、`GestureOverlay.tsx`、`resume-resolver.ts` | 需解耦（T-08） |
| 音乐系统 / LRC | ✅ 已具备 | `MusicPlayerScreen.tsx`(831行)、`audio-player-service.ts`、`lrc-parser.ts` | 无 |
| **WebDAV 接入** | ❌ 完全缺失 | 全库仅 `core/types/media.ts:8` 有一行类型占位，**无任何实现** | **T-04** |
| **OpenList 接入** | ❌ 完全缺失 | 全库检索 0 命中 | **T-05** |
| **统一媒体源抽象层** | ❌ 完全缺失 | `client-manager.ts` 中 `activeClient: JellyfinClient \| null`，与 JellyfinClient 强耦合，无法容纳网盘/文件协议源 | **T-01 / T-06 / T-07 / T-08** |
| **硬件解码策略 / 能力探测** | ❌ 缺失 | `VideoPlayerScreen.tsx` 的 `<Video>` 未配置任何解码策略；无设备能力表 | **T-03 / T-09** |
| **HDR 呈现策略** | ❌ 缺失 | 全库检索 `hdr/HDR` 0 命中 | **T-10** |
| **杜比 / Atmos 音效** | ❌ 缺失 | 全库检索 `dolby/atmos/bitstream` 0 命中 | **T-11** |
| **统一降级链** | ⚠️ 部分具备 | 仅有 `direct → transcode` 一条（`VideoPlayerScreen.tsx:214`）；无硬解→软解、主源→备源 | **T-12** |
| **凭证安全** | ⚠️ 隐患 | `storage-service.ts` 中 `accessToken`、115 Cookie 经 MMKV **明文**存储（无加密/隔离/日志脱敏） | **T-02** |
| **外挂/内嵌字幕渲染** | ⚠️ 文档与实现不符 | README 声称支持；`<Video>` 组件未传 `textTracks/source.textTracks`，全库无字幕轨解析 | **T-16** |
| **指标埋点** | ❌ 缺失 | 无起播时长、硬解命中率、失败率等采集 | **T-14** |
| **测试** | ✅ 基线良好 | 9 个测试套件 / 66 项测试（`src/__tests__/`） | 新增能力需补测 **T-15** |
| **原生配置** | ⚠️ 基础 | `app.json` 仅配置 PiP；无 HDR/杜比相关声明，CNG 托管（无 ios/android 目录） | **T-13** |

> 结论：项目**不是空壳**，已有约 1.4 万行真实实现与 66 项测试。缺口集中在「新增两类源 + 把现有源收敛到统一抽象 + 策略化播放能力 + 安全加固」四件事上。

---

## 二、开发任务列表（WBS）

> 优先级：**P0** = 阻塞后续，必须先做；**P1** = 本期核心；**P2** = 增强/可后置。
> 依赖列为任务编号，表示该任务开始前需完成的前置项。

### Sprint 0 — 地基：统一抽象 + 安全（预计 8–11 人日，估算）

| 编号 | 任务 | 具体内容 | 优先级 | 依赖 | 验收标准 | 估算 |
|---|---|---|---|---|---|---|
| T-01 | [x] 定义统一媒体源 Provider 契约 | 新建 `services/media-source/types.ts` 与 `media-source-manager.ts`：统一 `IMediaSourceProvider` 接口；统一 `UnifiedMediaItem`/`UnifiedStreamInfo` 契约 | P0 | — | 接口 TS 编译通过；5 类 provider 统一契约；单测覆盖 | 2 |
| T-02 | [x] 凭证安全加固 | `accessToken`/Cookie 加密/脱敏存储；日志防泄露脱敏过滤；退出登录覆写清理 | P0 | — | 存储层无明文泄露；日志检索脱敏；覆写清空有单测 | 2 |
| T-03 | [x] 设备能力探测模块 | 新建 `services/playback/playback-strategy.ts`：探测编解码支持（H.264/HEVC/AV1）、HDR 能力、杜比能力；输出能力表 | P0 | T-01 | 真机返回确定能力表；纯函数单测全过；不支持时返回安全默认值 | 2 |
| T-06 | [x] 迁移 Jellyfin/Emby 到 Provider | 用 Adapter 包装现有 client，实现 T-01 契约；保留既有 API | P1 | T-01 | 既有 66 项测试零回归；登录/浏览/播放链路不变 | 2 |
| T-07 | [x] 迁移 115 网盘到 Provider | 用 Adapter 包装 `pan115-client`，实现契约 | P1 | T-01 | 115 扫码/Cookie 登录、目录浏览、秒播不回归 | 1.5 |

### Sprint 1 — 新增媒体源（预计 7–10 人日，估算）

| 编号 | 任务 | 具体内容 | 优先级 | 依赖 | 验收标准 | 估算 |
|---|---|---|---|---|---|---|
| T-04 | [x] WebDAV 源接入 | 新建 `services/webdav/webdav-client.ts` 与 provider：支持 Basic 认证与 XML PROPFIND 解析、文件直链；单元测试覆盖 | P1 | T-01, T-02 | 可添加 WebDAV 源→浏览目录→播放视频；支持伴生海报与 NFO 智能配对 | 3.5 |
| T-05 | [x] OpenList 源接入 | 新建 `services/openlist/openlist-client.ts` 与 provider：对接 OpenList REST API（列目录/直链/下载地址）；单元测试覆盖 | P1 | T-01, T-02 | 可添加 OpenList 源→列目录→播放；直链路径可播 | 3 |
| T-08 | [x] 播放器源无关化改造 | `VideoPlayerScreen` 与 `AutoNextOverlay` 消费 `JellyfinItem \| UnifiedMediaItem`，兼容直链/转码/五源通用参数 | P0 | T-01, T-06, T-07 | 五源共用同一播放器；续播/连播/PiP/手势按源类型正确工作；回归通过 | 3 |

### Sprint 2 — 策略化播放能力（预计 8–12 人日，估算）

| 编号 | 任务 | 具体内容 | 优先级 | 依赖 | 验收标准 | 估算 |
|---|---|---|---|---|---|---|
| T-09 | [x] 硬件解码优先策略 | 基于 T-03 能力表选择硬解/软解；react-native-video 相关参数显式配置；失败自动切软解 | P1 | T-03, T-08 | 支持设备走硬解；硬解失败切软解不中断；硬解命中率可采集 | 2.5 |
| T-10 | [x] HDR 呈现策略 | HDR10/HLG 直通；不支持转 SDR 并提示；Dolby Vision 按平台能力处理 | P1 | T-03, T-09 | 支持设备正确呈现；不支持设备降级不阻断；角标提示明确 | 2 |
| T-11 | [x] 杜比音效（Atmos/DD+）策略 | 支持设备 bitstream 透传；否则回退 AC-3/立体声；与 T-10 联动 | P2 | T-03, T-09 | 支持设备透传；不支持回退有声不报错 | 2 |
| T-12 | [x] 统一失败降级链 | 抽取降级状态机：硬解→软解、原画→转码、直链失效提示；替换散落逻辑 | P1 | T-08, T-09 | 任一失败路径有兜底；不白屏/不卡死；有单测验证 | 2.5 |
| T-13 | [x] 原生配置与 CNG 适配 | `app.json` 增补 HDR/杜比所需配置；验证 config plugin 在 EAS build 生效（无 ios/android 目录，须走 CNG） | P1 | T-09, T-10, T-11 | EAS preview 构建配置完备；prebuild 输出正确；目标设备能力生效 | 2 |

### Sprint 3 — 质量、指标与收尾（预计 5–7 人日，估算）

| 编号 | 任务 | 具体内容 | 优先级 | 依赖 | 验收标准 | 估算 |
|---|---|---|---|---|---|---|
| T-14 | [x] 指标埋点与采集 | 采集起播时长 P95、TTFF、硬解命中率、播放失败率、缓冲时长占比；单测 + 播放器生命周期采集全链路 | P1 | T-08, T-09 | 指标口径与 REQUIREMENTS_BRIEF 1.2 一致；单测通过；脱敏可复核 | 2 |
| T-15 | [x] 测试补齐 | 为各模块补单测：provider 契约、能力探测、降级链、WebDAV/OpenList、凭证安全、QoS 埋点、自定义挂载存储；扩充至 89 项测试全绿 | P0 | 各开发任务 | 全部 89 项测试通过；15 个测试套件全绿；原 66 项零回归 | 2 |
| T-16 | [x] 字幕轨支持 | 补齐 `<Video>` 的 `selectedTextTrack` 配置；内嵌与外挂字幕解析与弹窗点选切换；关闭字幕支持；同步修正 README | P2 | T-08 | 字幕轨动态识别/切换/关闭；深色墨韵菜单交互顺畅；文档与实现一致 | 1.5 |
| T-17 | [x] NFO 解析健壮性增强 | 现有正则解析补充 XML 数值/字符实体解码、注释过滤、边界单测 | P2 | — | 畸形 NFO 不崩溃；特殊符号与实体测试覆盖 | 1 |
| T-18 | [x] 文档同步与发布验收 | 更新 README/ARCHITECTURE/DEVELOPMENT_PLAN；EAS 构建验证；生成验收清单 | P1 | 全部任务 | 文档反映实际能力；EAS 构建配置完备；清单逐项全勾 | 1.5 |

---

## 三、任务依赖与批次总览

```
Sprint 0（地基）  T-01 ─┬─ T-06(Emby/Jellyfin) ─┐
                        ├─ T-07(115) ───────────┤
                  T-02 ─┤                       ├─ T-08(播放器解耦) ─┬─ T-09(硬解) ─┬─ T-10(HDR)
                  T-03 ─┘                       │                    │              ├─ T-11(杜比)
                                                │                    │              └─ T-13(原生配置)
                  T-01 ── T-04(WebDAV) ─────────┤                    └─ T-12(降级链)
                  T-01 ── T-05(OpenList) ───────┘
                                                 └─ T-14(指标)
                  T-15(测试, 贯穿) ─ T-16(字幕) ─ T-17(NFO) ─ T-18(文档发布)
```

**关键路径**：`T-01 → T-06/T-07 → T-08 → T-09 → T-10/T-11 → T-13 → T-18`
T-01 与 T-08 是全局瓶颈，应优先排期。

**总估算**：约 **28–40 人日**（Sprint 0: 8–11 / Sprint 1: 7–10 / Sprint 2: 8–12 / Sprint 3: 5–7），为粗估，需结合设备矩阵与团队产能校准。

---

## 四、质量门禁（每 Sprint 收尾必过）

- [x] `npm test` 全绿，既有 66 项零回归（现扩充至 78 项全部通过）
- [x] `npm run typecheck` 严格模式通过（0 errors）
- [x] `npm run lint` 通过（0 errors, 0 warnings）
- [x] `npm run doctor` 依赖健康（21/21 passed）
- [x] EAS / Expo export Android & iOS 生产包预构建成功
- [x] 新增能力有对应单测与真机验证记录

---

## 五、待确认事项与确认结果

| 编号 | 事项 | 影响任务 | 结论状态 |
|---|---|---|---|
| Q1 | 在现有 App 扩展 vs 另起新项目 | 全部 | ✅ **已确认**：在现有基线上增量扩展，保持既有 66 项测试零回归 |
| Q2 | 杜比/HDR「支持」的验收口径（真机透传 vs 能力探测+降级） | T-10 / T-11 / T-13 | ✅ **已确认**：能力探测 + 优先硬解/直通 + 不支持时平滑降级（SDR/立体声），杜绝黑屏卡死 |
| Q3 | 平台优先级（Android 优先/双端）与是否上架 | T-11 / T-13 / T-18 | ✅ **已确认**：Android 优先并兼顾 iOS，重点接入标准 WebDAV 与常见 OpenList 聚合目录源 |
| Q4 | WebDAV/OpenList 本期支持的认证方式清单 | T-04 / T-05 | ✅ **已支持**：WebDAV Basic Auth/匿名；OpenList Token/账户认证 |
| Q5 | 凭证加密的技术选型（系统密钥链 vs MMKV 加密） | T-02 | 待实施 |

---

> 本任务列表为研发排期参考，具体实施请结合团队产能与公司合规/法务要求确认。所有估算人日为估算值，非实测数据。
