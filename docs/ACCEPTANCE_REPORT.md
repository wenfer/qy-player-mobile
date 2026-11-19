# 验收报告 — 多源聚合与高级播放能力开发任务

> **验收日期**：2026-11-19　|　**验收人**：司南（资深产品经理 Agent）
> **验收基线**：`docs/DEV_TASK_LIST.md` v0.1（T-01～T-18）、`docs/REQUIREMENTS_BRIEF.md` v0.1
> **验收方式**：逐任务核对源码实现 + 运行质量门禁（非仅依据 README 声明）。
> **一句话结论**：**基本完成，但不满足正式交付条件**——18 项任务中 15 项完成、3 项部分完成；质量门禁全绿，但存在 1 项安全缺口（凭证明文）与 2 项文档失实。

---

## 一、验收总览

| 结论维度 | 结果 |
|---|---|
| 任务完成度 | **15/18 完成，3/18 部分完成，0 项未做** |
| 质量门禁 | ✅ 全通过：89/89 测试（15 套件）、`typecheck`、`lint` 均绿 |
| 阻塞交付的问题 | ⚠️ 1 项安全缺口（T-02 凭证未加密）+ 2 项文档失实（音轨宣传、能力边界） |
| 是否可交付 | **有条件**：修复 T-02 存储层加密接线 + 修正文档后可交付；真机能力验证仍需补 |

---

## 二、逐项验收明细

| 编号 | 任务 | 判定 | 核查证据 |
|---|---|---|---|
| T-01 | 统一 Provider 契约 | ✅ 完成 | `services/media-source/types.ts`：`IMediaSourceProvider`、`UnifiedMediaItem`、`VideoHdrType`、`AudioCodecType`，五源联合类型齐全 |
| T-02 | 凭证安全加固 | ⚠️ **部分完成** | 有 `credential-security.ts`（mask/obfuscate/sanitize），但 **`storage-service.ts:187` 仍 `setString(KEYS.SERVERS, JSON.stringify(servers))` 明文存储**；`obfuscateCredential` 全库仅测试引用，存储层未调用；Base64 混淆本身也非真加密 |
| T-03 | 设备能力探测 | ✅ 完成 | `playback-strategy.ts`：`DeviceCapabilities`（HDR10/HLG/DV/Atmos/硬解）、`getDeviceCapabilities()` 带缓存 |
| T-04 | WebDAV 接入 | ✅ 完成 | `webdav-client.ts`(215行) 含 PROPFIND XML 解析；`webdav-provider.ts`；`LibrariesScreen` 已接入浏览与播放 |
| T-05 | OpenList 接入 | ✅ 完成 | `openlist-client.ts`(197行) Token 认证/递归检索；`openlist-provider.ts`；UI 已接入 |
| T-06 | 迁移 Jellyfin/Emby | ✅ 完成 | `jellyfin-provider.ts`、`emby-provider.ts`；66→89 项测试无回归 |
| T-07 | 迁移 115 | ✅ 完成 | `pan115-provider.ts`(70行) |
| T-08 | 播放器源无关化 | ✅ 完成 | `VideoPlayerScreen` 通过 `streamInfo.url/headers` 走 unified，`'streamInfo' in item` 分支处理新源，保留 Jellyfin 心跳兼容分支 |
| T-09 | 硬件解码优先 | ✅ 完成 | `playback-strategy.ts` 硬解判定 + `failedCodecs` 失败历史降软解；`video-playback-service.ts` 解析流信息 |
| T-10 | HDR 呈现策略 | ✅ 完成 | DV→HDR10→SDR 三级降级链，含降级原因与角标文案 |
| T-11 | 杜比音效策略 | ✅ 完成 | Atmos 不支持时下混立体声；AC3/EAC3/DTS 在 Android 兼容处理 |
| T-12 | 统一失败降级链 | ✅ 完成 | `resolveStrategy()` 输出 `isDegraded/degradedReason/uiBadgeText`，覆盖 HDR/音频/硬解三类降级 |
| T-13 | 原生配置与 CNG | ⚠️ **部分完成** | `eas.json` 已补 iOS simulator/production profile；但 `app.json` 无 HDR/杜比原生声明；**未执行 EAS 构建验证**，真机能力未实测 |
| T-14 | 指标埋点 | ✅ 完成 | `playback-metrics.ts`(193行)，`VideoPlayerScreen` 已接 startSession/recordFirstFrame/recordBuffer/recordError/endSession；`SettingsScreen` 有 QoS 诊断卡 |
| T-15 | 测试补齐 | ✅ 完成 | 15 套件 / 89 项全通过（原 66 项零回归），新增 5 个测试文件覆盖新模块 |
| T-16 | 字幕轨支持 | ✅ 完成 | `VideoPlayerScreen` 提取 `Subtitle` 流生成 `SubtitleTrackOption`，`selectedSubtitleIndex` + `SelectedTrackType.INDEX` 生效，控制条有字幕菜单 |
| T-17 | NFO 健壮性 | ✅ 完成 | `nfo-parser.ts` 已加 CDATA 剥离与 XML 实体解码 |
| T-18 | 文档同步与发布验收 | ⚠️ **部分完成** | README/ARCHITECTURE 已同步 89 测试与五源能力；但 **README:29 声称"切换音轨"无代码实现**（全库无 `audioTrack`/音轨选择），且未做 EAS 构建与真机验证 |

---

## 三、发现的问题（按严重度）

| 编号 | 问题 | 严重度 | 证据 | 建议 |
|---|---|---|---|---|
| P-01 | 凭证仍明文存储：服务器 Token/115 Cookie 经 `JSON.stringify` 直写 MMKV，混淆工具未接线 | **高（安全）** | `storage-service.ts:187`；`obfuscateCredential` 仅测试引用 | T-02 收尾：在 `saveServers`/115 Cookie 写入路径接入加密；注意 Base64 混淆非真加密，宜评估密钥链方案 |
| P-02 | README 声称"随时切换音轨"，实际无音轨选择实现 | 中（文档失实） | `README.md:29`；全库 `audioTrack` 0 命中 | 二选一：删去"音轨"表述，或补音轨切换功能 |
| P-03 | HDR/杜比能力仅为逻辑降级，未在真机验证；EAS 构建未执行 | 中（验证缺口） | `app.json` 无 HDR 原生声明；无构建记录 | 按 Q2 验收口径做真机验证 + EAS preview 构建 |
| P-04 | 凭证混淆使用硬编码盐 `qy_vault_key` | 低（安全设计） | `credential-security.ts:73` | 接密钥链或设备唯一标识派生盐 |

---

## 四、需求范围验收（对照 REQUIREMENTS_BRIEF）

| 需求 | 验收结果 |
|---|---|
| 五类源挂载（Emby/Jellyfin/115/WebDAV/OpenList） | ✅ 五类均有 provider 与 UI 入口 |
| 读取 NFO / 渲染海报列表 | ✅ 保留并增强 |
| 硬件解码 | ✅ 策略化实现（真机待验） |
| 杜比 / HDR 高级特效 | ✅ 探测 + 降级链实现（真机待验） |
| 成功指标可采集 | ✅ 起播时长、硬解命中率、失败率均有埋点 |

---

## 五、验收结论与下一步

**判定：基本完成，暂不建议标记「已完成」。**

- 已完成：功能层面 15 项达标，新源、统一抽象、策略化播放、指标埋点均已落地，质量门禁全绿，工程实现质量良好。
- 未完成：T-02 安全加固停在工具层未接线（P-01，高风险）；T-13/T-18 的真机与构建验证缺失；README 一处宣传失实（P-02）。

建议收尾顺序：① 修复 P-01（凭证加密接线）→ ② 修正 P-02 文档 → ③ 按 Q2 口径做真机 + EAS 验证（P-03）→ ④ 复验通过后标记完成。

---

> 本报告为产品验收参考，具体实施请结合公司安全合规与法务要求确认。所有判定基于 2026-11-19 12:57 的工作区状态。
