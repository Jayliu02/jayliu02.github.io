---
title: '通用轻量数据管理框架'
author: Jay Liu
lang: 'zh-CN'
description: 'LunaFlow 通用轻量数据管理与分析框架的架构、数据契约与演进路线。'
pubDate: 2026-07-24
tags:
  - data workflow
  - architecture
  - Python
---

> 文档状态：基于 2026-07-24 的 `master` 分支代码
> 面向读者：后续开发者、维护者和架构评审者
> 文档边界：描述当前实现，并给出保持轻量的目标框架与演进建议；“建议”不代表已经实现

## 目录

- [1. 文档目标与结论](#1-文档目标与结论)
- [2. 当前系统架构](#2-当前系统架构)
- [3. 数据契约与持久化](#3-数据契约与持久化)
- [4. 数据读写与同步链路](#4-数据读写与同步链路)
- [5. 分析与 AI 能力](#5-分析与-ai-能力)
- [6. 通用轻量框架抽象](#6-通用轻量框架抽象)
- [7. 风险与技术债](#7-风险与技术债)
- [8. 演进路线](#8-演进路线)
- [9. 测试与验收场景](#9-测试与验收场景)
- [10. 运维、配置与扩展指南](#10-运维配置与扩展指南)
- [11. 代码导航与术语](#11-代码导航与术语)

## 1. 文档目标与结论

### 1.1 目标

本文档完成两件事：

1. 以代码为准，说明 LunaFlow 当前如何完成健康记录的本地读写、登录认证、云端同步、周期分析和 AI 调用。
2. 从当前项目中提炼一套可复用的轻量框架，使同类应用可以替换业务模型、存储后端或分析器，而不必引入微服务、消息队列或重型状态管理系统。

### 1.2 核心结论

- LunaFlow 是 **本地优先、云端可选** 的 Next.js 单页应用。浏览器中的 `localStorage` 是当前运行时的主数据源，Supabase 不是每次查询的必经后端。
- `useStore` 是当前应用服务与状态编排中心；`lib/storage.ts`、`lib/sync.ts` 和 `lib/predictions.ts` 分别承担本地持久化、云同步和确定性分析。
- 当前架构适合单用户、小数据量、弱协作的个人记录场景，优势是部署简单、离线可用、服务端成本低。
- 当前同步属于“登录后拉取 + 本地修改后全量 upsert”，尚不是完整的双向同步：删除、冲突、数据版本和失败恢复仍需补齐。
- 推荐的下一步不是重写，而是在现有边界上增加 Repository、运行时校验、删除标记和统一同步状态机。

### 1.3 当前构建基线

2026-07-24 在本地执行 `npm run build` 已通过编译、类型检查、页面数据收集和静态页面生成。构建产物包含：

| 路由           | 类型           | 作用                  |
| -------------- | -------------- | --------------------- |
| `/`            | 静态预渲染     | LunaFlow 单页应用入口 |
| `/_not-found`  | 静态预渲染     | Next.js 缺省错误页    |
| `/api/chat`    | 动态服务端路由 | DeepSeek 健康问答代理 |
| `/api/predict` | 动态服务端路由 | DeepSeek 周期预测代理 |

仓库当前没有自动化测试脚本；`npm run build` 是已有的主要静态验证入口。

## 2. 当前系统架构

### 2.1 技术栈与职责

| 技术                    | 当前职责                                    |
| ----------------------- | ------------------------------------------- |
| Next.js 14 App Router   | 页面入口、根布局、服务端 API 路由和生产构建 |
| React 18 + TypeScript   | 客户端页面、弹窗、状态与领域类型            |
| Tailwind CSS + Radix UI | 页面样式和基础交互组件                      |
| `localStorage`          | 记录、设置、聊天和同步标记的本地持久化      |
| Supabase Auth           | 邮箱密码注册、登录、会话监听                |
| Supabase Postgres + RLS | 已登录用户的可选云端数据副本与访问隔离      |
| `date-fns`              | 日期计算、周期长度与阶段计算                |
| Recharts                | 趋势和统计结果可视化                        |
| DeepSeek API            | 可选健康问答和 AI 周期预测                  |
| Netlify                 | Next.js 构建和部署目标                      |

### 2.2 当前系统分层图

```mermaid
flowchart TB
  subgraph Browser["浏览器 / React 客户端"]
    UI["页面与弹窗<br/>Today / Calendar / Insights / AI / Settings"]
    Store["useStore<br/>应用状态与用例编排"]
    Auth["useAuthProvider<br/>认证状态"]
    Storage["lib/storage.ts<br/>localStorage CRUD"]
    Analysis["lib/predictions.ts<br/>确定性统计与预测"]
    Sync["lib/sync.ts<br/>字段映射与云同步"]
  end

  subgraph NextServer["Next.js 服务端"]
    ChatAPI["POST /api/chat"]
    PredictAPI["POST /api/predict"]
    Limit["内存限流器"]
  end

  subgraph External["外部服务"]
    SupabaseAuth["Supabase Auth"]
    SupabaseDB["Supabase Postgres + RLS"]
    DeepSeek["DeepSeek Chat API"]
  end

  UI --> Store
  UI --> Auth
  Store --> Storage
  Store --> Analysis
  Store --> Sync
  Auth --> SupabaseAuth
  Auth --> SupabaseDB
  Sync --> SupabaseDB
  UI --> ChatAPI
  UI --> PredictAPI
  ChatAPI --> Limit
  PredictAPI --> Limit
  ChatAPI --> DeepSeek
  PredictAPI --> DeepSeek
```

### 2.3 模块职责

| 模块                 | 当前职责                                         | 不承担的职责                   |
| -------------------- | ------------------------------------------------ | ------------------------------ |
| `app/page.tsx`       | 认证 Provider、主页面选择、页面 Store 注入       | URL 路由级页面拆分、数据持久化 |
| `components/pages/*` | 展示、表单交互、调用 Store 或 API                | 直接操作数据库                 |
| `hooks/useStore.ts`  | 加载本地状态、暴露用例、登录拉取、后台推送       | 数据格式校验、复杂冲突解决     |
| `lib/storage.ts`     | `localStorage` 读写、ID/时间戳生成、演示数据     | 云端访问、跨设备一致性         |
| `lib/sync.ts`        | Supabase 行映射、拉取、全量 upsert、简单合并函数 | 删除传播、持久同步队列         |
| `lib/predictions.ts` | 周期、经期、阶段与趋势的纯函数计算               | 数据持久化、医疗诊断           |
| `lib/auth.ts`        | Supabase 会话和昵称管理                          | 业务记录授权规则               |
| `app/api/*`          | 隐藏 DeepSeek 密钥、拼装提示词、请求转发、降级   | 用户认证、持久化聊天记录       |
| Supabase migration   | 表、约束、索引、RLS、更新时间触发器              | 本地数据版本迁移               |

### 2.4 当前页面组织

`app/page.tsx` 使用本地 `currentPage` 状态在五个页面组件之间切换：

- 今日：当前周期状态、记录入口、账号入口和本地迁移提示。
- 日历：按月查看实际经期、预测窗口和每日记录，支持重置某日。
- 趋势：平均周期、平均经期、症状、情绪和疼痛趋势。
- AI：健康问答、上下文共享开关和 AI 预测。
- 设置：默认周期参数、提醒开关、本地数据刷新与清空。

这些页面没有独立 URL；刷新页面后回到默认的“今日”页。这是当前单页轻量实现的明确取舍。

## 3. 数据契约与持久化

### 3.1 领域模型

领域类型集中在 `types/index.ts`。

#### `PeriodLog`

表示一个有起止日期的经期区间：

| 字段                      | 类型/约束                  | 说明                         |
| ------------------------- | -------------------------- | ---------------------------- |
| `id`                      | UUID 字符串                | 客户端生成，跨本地和云端复用 |
| `startDate` / `endDate`   | `YYYY-MM-DD`               | 经期起止日期                 |
| `flowIntensity`           | `light \| medium \| heavy` | 经量级别                     |
| `painLevel`               | `0..10`                    | 疼痛等级                     |
| `symptoms`                | `Symptom[]`                | 症状枚举数组                 |
| `mood`                    | `Mood[]`                   | 情绪枚举数组                 |
| `notes`                   | `string`                   | 自由文本                     |
| `createdAt` / `updatedAt` | ISO 时间戳                 | 创建和最后更新时间           |

#### `DailyLog`

表示某一天的状态记录；本地写入以 `date` 为自然唯一键，同一天再次写入会覆盖已有内容。

| 字段                      | 类型/约束    | 说明               |
| ------------------------- | ------------ | ------------------ |
| `id`                      | UUID 字符串  | 首次创建时生成     |
| `date`                    | `YYYY-MM-DD` | 业务日期           |
| `symptoms` / `mood`       | 枚举数组     | 当日症状与情绪     |
| `painLevel`               | 可选 `0..10` | 当日疼痛           |
| `flowIntensity`           | 可选枚举     | 当日经量           |
| `notes`                   | `string`     | 当日备注           |
| `createdAt` / `updatedAt` | ISO 时间戳   | 创建和最后更新时间 |

#### `AppSettings`

| 字段                    | 默认值  | 当前用途                        |
| ----------------------- | ------- | ------------------------------- |
| `aiContextSharing`      | `false` | 是否向 `/api/chat` 发送周期摘要 |
| `reminderEnabled`       | `false` | UI 设置项，尚未连接通知基础设施 |
| `averageCycleLength`    | `28`    | 本地保存并同步到云端            |
| `averagePeriodDuration` | `5`     | 本地保存并同步到云端            |

注意：当前 `predictNextCycle(periodLogs)` 会从历史记录重新计算平均周期和经期时长，没有读取上述两个设置值。因此设置页中的默认参数尚未参与确定性预测。

#### 派生模型

- `CyclePrediction`：下次经期、排卵日、易孕窗口、平均值和置信度。
- `CyclePhase`：当前阶段、周期第几天和总周期天数。
- `InsightData`：平均值、记录数、常见症状/情绪、疼痛趋势和周期长度历史。
- `ChatSession` / `ChatMessage`：仅保存在浏览器中的单个聊天会话。

派生模型不写入 Supabase；它们由已有记录按需计算或从 AI 接口临时返回。

### 3.2 本地存储

| Key                      | 内容                                             | 生命周期                     |
| ------------------------ | ------------------------------------------------ | ---------------------------- |
| `lunaflow_data`          | `AppStore`：经期、每日记录、设置和 `lastUpdated` | 核心本地数据                 |
| `lunaflow_chat`          | 当前 `ChatSession`                               | 清空聊天或清空本地数据时删除 |
| `lunaflow_seeded`        | 是否已生成演示数据                               | 防止每次空数据加载都重复播种 |
| `lunaflow_has_user_data` | 是否发生过真实用户写入                           | 区分演示数据和用户数据       |
| `lunaflow_last_sync`     | 最近一次成功推送或跳过迁移时间                   | 判断是否需要首次云端迁移     |

当前 `loadStore()` 使用 TypeScript 类型断言和默认值合并读取 JSON，但没有运行时 schema 校验或数据版本号。解析异常会回退为空 Store；字段类型错误则可能继续流入 UI 和分析函数。

首次没有 `lunaflow_data` 且没有 `lunaflow_seeded` 时，应用自动生成三个历史周期作为演示数据。它们不被视为真实用户数据。

### 3.3 云端数据模型

数据库定义位于 `supabase/migrations/20240101_initial_schema.sql`。

| 领域模型             | Supabase 表     | 主键/唯一约束                          | 所有权                      |
| -------------------- | --------------- | -------------------------------------- | --------------------------- |
| `PeriodLog`          | `period_logs`   | `id` UUID 主键                         | `user_id -> auth.users(id)` |
| `DailyLog`           | `daily_logs`    | `id` UUID 主键；`(user_id, date)` 唯一 | `user_id -> auth.users(id)` |
| `AppSettings` + 昵称 | `user_settings` | `user_id` 主键                         | `user_id -> auth.users(id)` |
| `ChatSession`        | 无              | 仅本地                                 | 不上传                      |
| 预测和趋势结果       | 无              | 运行时派生                             | 不持久化                    |

字段映射由 `lib/sync.ts` 完成：

| TypeScript                | PostgreSQL                  |
| ------------------------- | --------------------------- |
| `startDate` / `endDate`   | `start_date` / `end_date`   |
| `flowIntensity`           | `flow_intensity`            |
| `painLevel`               | `pain_level`                |
| `createdAt` / `updatedAt` | `created_at` / `updated_at` |
| `aiContextSharing`        | `ai_context_sharing`        |
| `reminderEnabled`         | `reminder_enabled`          |
| `averageCycleLength`      | `average_cycle_length`      |
| `averagePeriodDuration`   | `average_period_duration`   |

三张表均启用 RLS：

- 记录表允许用户对自己的数据执行 `SELECT`、`INSERT`、`UPDATE`、`DELETE`。
- 设置表允许用户对自己的设置执行 `SELECT`、`INSERT`、`UPDATE`。
- 每条记录通过 `auth.uid() = user_id` 限制访问。
- 数据库触发器在更新时重写 `updated_at`。

## 4. 数据读写与同步链路

### 4.1 本地 CRUD

```mermaid
sequenceDiagram
  actor User as 用户
  participant Page as 页面/弹窗
  participant Store as useStore
  participant Local as lib/storage.ts
  participant Browser as localStorage
  participant Cloud as pushToCloud

  User->>Page: 提交新增/修改/删除
  Page->>Store: 调用业务动作
  Store->>Local: 执行本地 CRUD
  Local->>Browser: 读取并写回 lunaflow_data
  Local->>Browser: 标记 lunaflow_has_user_data
  Store->>Local: refresh / loadStore
  Local-->>Store: 返回最新 AppStore
  Store-->>Page: React 状态刷新
  opt 已登录且 Supabase 已配置
    Store->>Cloud: 后台全量 upsert 当前快照
  end
```

当前写入语义：

| 动作         | 本地行为                                              | 登录后的后台行为                 |
| ------------ | ----------------------------------------------------- | -------------------------------- |
| 新增经期     | 生成 UUID/时间戳，按开始日期排序                      | 全量 upsert 经期、每日记录和设置 |
| 更新经期     | 按 `id` 合并字段，刷新 `updatedAt`                    | 同上                             |
| 删除经期     | 按 `id` 从本地数组移除                                | 只 upsert 剩余项，不删除云端旧行 |
| 写入每日记录 | 同日期存在则覆盖，否则生成新记录                      | 全量 upsert                      |
| 删除每日记录 | 按日期从本地数组移除                                  | 不删除云端旧行                   |
| 重置某日     | 删除该日 `DailyLog`；删除覆盖该日期的整个 `PeriodLog` | 不删除云端旧行                   |
| 更新设置     | 合并部分字段                                          | upsert `user_settings`           |
| 清空本地数据 | 删除核心 Store、聊天、播种和用户数据标记              | 不触发云端清空                   |

“重置某日”删除的是覆盖该日期的整个经期区间，而不是把区间拆分或缩短。这是当前产品语义，维护时不可误认为普通单日删除。

### 4.2 登录与同步

```mermaid
flowchart TD
  Start["Supabase 会话变为已登录"] --> Pull["useStore 调用 pullFromCloud"]
  Pull --> PullFail{"拉取成功？"}
  PullFail -- 否 --> KeepLocal["保留本地状态<br/>结束 syncing"]
  PullFail -- 是 --> Compare{"云端有记录？"}
  Compare -- 否 --> LocalReal{"本地有真实用户数据？"}
  Compare -- 是 --> LocalEligible{"本地为空或仅演示数据？"}
  LocalEligible -- 是 --> Replace["云端记录替换本地记录<br/>设置采用云端值或本地默认"]
  LocalEligible -- 否 --> WaitMigration["保留本地数据<br/>等待迁移选择"]
  LocalReal -- 是 --> WaitMigration
  LocalReal -- 否 --> KeepLocal
  WaitMigration --> Choice{"用户选择"}
  Choice -- 上传 --> Upsert["pushToCloud 全量 upsert"]
  Choice -- 跳过 --> MaybePull["若云端有数据则覆盖本地<br/>记录 last_sync"]
  Replace --> Ready["刷新 Store"]
  Upsert --> Ready
  MaybePull --> Ready
```

当前同步规则可概括为：

1. 未登录或未配置 Supabase 时，应用完全以本地模式运行。
2. 登录后，`useStore` 首先拉取三张表。
3. 本地为空或只有演示数据，且云端有记录时，云端快照覆盖本地记录。
4. 本地有真实用户数据时，不自动覆盖，期望通过迁移弹窗选择上传或跳过。
5. 登录后的每次本地修改都会尝试后台调用 `pushToCloud()`。
6. `pushToCloud()` 对记录和设置执行 upsert，并记录 `lunaflow_last_sync`。

`lib/sync.ts` 还定义了 `fullSyncIfNeeded()`、按 `updatedAt` 合并记录的函数和 `SyncStatus`，但当前 UI 与 `useStore` 没有调用这条完整合并链路。因此它们属于未接入能力，不应作为现有同步保证。

### 4.3 当前一致性模型

当前模型是 **本地立即成功、云端尽力推送**：

- UI 不等待云端写入，因此离线和弱网下仍可快速记录。
- 后台推送失败只写入浏览器控制台，不回滚本地数据。
- 没有持久重试队列；刷新或再次修改前，失败数据可能长期只存在本地。
- upsert 不会删除远端多余行，跨设备重新拉取时，被本地删除的记录可能重新出现。
- 合并以记录 `id` 为单位；没有字段级合并和明确的冲突展示。

这套策略适合单设备优先使用，但不应被描述为强一致或完整离线同步。

## 5. 分析与 AI 能力

### 5.1 确定性分析

`lib/predictions.ts` 使用纯函数从 `PeriodLog[]` 计算：

- 相邻经期开始日期之间的平均周期，过滤小于 14 天或大于 60 天的间隔。
- 经期起止日期之间的平均持续天数，过滤小于 1 天或大于 10 天的记录。
- 下一次经期、估算排卵日和易孕窗口。
- 当前处于经期、卵泡期、排卵窗口或黄体期。
- 常见症状、常见情绪、疼痛趋势和周期长度历史。

置信度只按有效历史记录数量粗分：

- 无记录：`low`
- 1 至 2 条记录：`medium`
- 至少 3 条记录：`high`

确定性分析具有可解释、离线可用、无额外隐私传输的优势，应继续作为默认能力。

### 5.2 `/api/chat`

请求概念结构：

```ts
interface ChatRequest {
  messages?: Array<{
    role: 'user' | 'assistant';
    content: string;
  }>;
  context?: {
    phase?: string;
    dayOfCycle?: number;
    averageCycleLength?: number;
    averagePeriodDuration?: number;
    confidence?: string;
  } | null;
}
```

主要行为：

- 按来源 IP 执行一分钟进程内限流；命中时返回 HTTP 429。
- `aiContextSharing` 关闭时，客户端不发送周期上下文。
- 未配置 `DEEPSEEK_API_KEY` 时返回本地规则回复，HTTP 状态仍为 200。
- DeepSeek 请求失败时也降级为本地规则回复。
- 服务端提示词限制为经期健康与通用自我照护，并要求严重症状时建议就医。
- 聊天历史由客户端保存在 `lunaflow_chat`，不写入 Supabase。

成功响应为 `{ "message": "..." }`；限流响应为 `{ "error": "...", "retryAfter": 60 }`。

### 5.3 `/api/predict`

请求包含经期历史、当前平均值、周期天数和阶段。服务端将数据转换为中文摘要后请求 DeepSeek 返回 JSON。

成功响应期望包含：

```ts
interface AIPredictionResponse {
  nextPeriodStart: string;
  nextPeriodEnd: string;
  predictedCycleLength: number;
  confidence: 'low' | 'medium' | 'high';
  reasoning: string;
}
```

当前路由只从模型文本中提取并解析 JSON，没有逐字段验证上述结构。错误响应包括：

| 情况                                        | HTTP 状态 |
| ------------------------------------------- | --------- |
| 没有经期记录                                | 400       |
| IP 限流                                     | 429       |
| 未配置 API Key                              | 503       |
| DeepSeek 非成功响应、返回格式异常或连接失败 | 502       |

### 5.4 分析原则

建议长期保持以下优先级：

1. **本地确定性分析**：默认启用，结果可解释，可测试。
2. **远端 AI 增强**：用户主动触发，最小化传输上下文，失败不影响核心记录能力。
3. **医疗边界**：所有输出都必须明确不是诊断、治疗或生育保证。

## 6. 通用轻量框架抽象

本节描述建议目标架构，不代表仓库已经完成这些接口。

### 6.1 设计原则

- **本地优先**：写入先落到本地，UI 不依赖网络完成核心操作。
- **远端可选**：认证和云同步是适配器，不进入领域模型。
- **契约先行**：类型、运行时校验、存储 schema 和 API schema 保持一致。
- **单向依赖**：UI 依赖应用服务，应用服务依赖 Repository 接口，领域层不依赖浏览器或 Supabase。
- **确定性优先**：统计和规则分析使用纯函数；AI 只增强，不替代基础能力。
- **显式同步语义**：创建、修改和删除都能形成可重放的变更，失败状态对用户可见。
- **按规模演进**：数据量和同步复杂度未达到阈值前，不引入分布式基础设施。

### 6.2 建议分层

```mermaid
flowchart TB
  UI["UI / API Adapter<br/>页面、表单、图表、Route Handler"]
  App["Application Service / Store<br/>用例编排、状态、权限与错误映射"]
  Domain["Domain<br/>实体、值对象、规则、Analyzer 接口"]
  Repo["Repository Port<br/>CRUD、查询、变更流"]
  Local["Local Adapter<br/>localStorage 或 IndexedDB"]
  Remote["Remote Adapter<br/>Supabase 或其他 API"]
  Sync["Sync Engine<br/>队列、冲突、重试、删除标记"]
  AI["Optional AI Adapter<br/>DeepSeek 或其他模型"]

  UI --> App
  App --> Domain
  App --> Repo
  App --> Sync
  App --> AI
  Repo --> Local
  Sync --> Local
  Sync --> Remote
  AI -.增强结果.-> Domain
```

### 6.3 概念接口

下面的接口用于表达边界，实施时可按 LunaFlow 规模进一步精简。

```ts
type EntityId = string;
type ISODateTime = string;

interface Entity {
  id: EntityId;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

interface Query<T> {
  where?: Partial<T>;
  orderBy?: keyof T;
  direction?: 'asc' | 'desc';
  limit?: number;
}

interface Repository<T extends Entity> {
  list(query?: Query<T>): Promise<T[]>;
  get(id: EntityId): Promise<T | null>;
  put(entity: T): Promise<void>;
  remove(id: EntityId): Promise<void>;
}

interface LocalDataSource<T extends Entity> extends Repository<T> {
  transaction<R>(work: () => Promise<R>): Promise<R>;
  readChanges(after?: string): Promise<Change<T>[]>;
}

interface RemoteDataSource<T extends Entity> extends Repository<T> {
  pushChanges(changes: Change<T>[]): Promise<PushResult>;
  pullChanges(cursor?: string): Promise<PullResult<T>>;
}

type Change<T extends Entity> =
  | { kind: 'upsert'; entity: T; changedAt: ISODateTime }
  | { kind: 'delete'; id: EntityId; changedAt: ISODateTime };

type SyncState =
  | { status: 'idle'; lastSync?: ISODateTime }
  | { status: 'syncing'; pending: number }
  | { status: 'offline'; pending: number }
  | { status: 'conflict'; conflicts: number }
  | { status: 'error'; message: string; retryable: boolean };

interface SyncEngine {
  state(): SyncState;
  sync(): Promise<SyncState>;
  retry(): Promise<SyncState>;
}

interface Analyzer<Input, Output> {
  readonly id: string;
  analyze(input: Input): Output;
}

interface AsyncAnalyzer<Input, Output> {
  readonly id: string;
  analyze(input: Input, signal?: AbortSignal): Promise<Output>;
}
```

建议实现约束：

- Repository 的输入输出使用领域模型，不暴露 PostgreSQL 的 snake_case 行结构。
- 运行时 schema 在数据源边界校验，TypeScript 类型不能替代不可信数据验证。
- 本地删除必须记录 tombstone 或 `delete` 变更，不能只从数组移除。
- SyncEngine 负责重试、游标、冲突和状态；页面只订阅同步状态，不直接组合 Supabase 调用。
- 确定性 `Analyzer` 保持无副作用；远端 AI 使用独立的 `AsyncAnalyzer` 或 Gateway。

### 6.4 通用数据流

1. UI 提交命令，例如 `CreateRecord`、`UpdateRecord` 或 `DeleteRecord`。
2. 应用服务执行业务校验并构造领域实体。
3. Repository 在一个本地事务中写实体和变更记录。
4. Store 立即发布新快照，UI 完成本地反馈。
5. SyncEngine 在有网络和认证时批量推送待处理变更。
6. 远端确认后更新同步游标；失败则保留队列并显示可重试状态。
7. 分析器只读取已验证的领域快照，生成不持久化或可缓存的派生结果。

### 6.5 扩展一种业务记录

以新增 `MedicationLog` 为例：

1. 定义领域模型和运行时 schema，明确自然唯一键与时间语义。
2. 在本地适配器增加集合或对象仓库。
3. 如需云同步，增加数据库表、RLS、行映射和变更处理。
4. 在应用服务暴露新增、修改、删除和查询用例。
5. UI 只调用应用用例，不直接访问存储。
6. 为序列化、CRUD、同步冲突、删除传播和分析输入补测试。

### 6.6 替换存储后端

- `localStorage -> IndexedDB`：保持 Repository 契约不变，只替换 Local Adapter；适用于数据增长、索引查询或原子事务需求。
- `Supabase -> REST/GraphQL`：保持领域模型和 SyncEngine 不变，只替换 Remote Adapter。
- 纯本地发行版：不注册 Remote Adapter，SyncEngine 返回 `idle` 或 `offline`，核心 CRUD 与分析不受影响。

### 6.7 添加分析器

- 输入必须是经过校验的领域快照或专用 DTO。
- 纯函数分析器不得读取网络、当前 UI 状态或持久化层。
- 时间相关分析显式接收 `now`，避免测试结果随系统日期漂移。
- AI 分析器必须支持取消、超时、错误映射和最小化上下文。
- UI 同时展示算法类型、数据量和置信度，不把统计估算描述为事实。

## 7. 风险与技术债

| 优先级 | 当前行为                                             | 影响                                       | 建议                                                    |
| ------ | ---------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------- |
| P0     | `pushToCloud()` 只 upsert，不删除远端旧行            | 删除记录可能在跨设备拉取后重新出现         | 引入 tombstone 或显式远端删除；增加跨设备删除测试       |
| P0     | `resetAllData()` 只清本地且不触发云端删除            | 用户可能误以为所有数据已被删除             | UI 区分“清除此设备”和“删除账户云端数据”                 |
| P0     | `deleteAllData()` 未清除 `lunaflow_last_sync`        | 后续播种、迁移和同步判断可能继承旧状态     | 将本地清理范围写成单一事务并覆盖全部相关 key            |
| P0     | JSON、API 请求和 AI 返回缺少运行时 schema 校验       | 损坏数据或异常模型输出可能进入 UI          | 在存储和 API 边界使用轻量 schema 校验                   |
| P0     | 设置中的默认周期参数未传入 `predictNextCycle()`      | 用户设置与实际预测结果不一致               | 明确“历史优先、设置兜底”的计算契约并补测试              |
| P1     | `fullSyncIfNeeded()`、合并函数和 `SyncStatus` 未接入 | 同步规则分散，代码表达与运行行为不一致     | 删除死代码或由统一 SyncEngine 正式接管                  |
| P1     | 后台同步失败只记录控制台，没有持久重试               | 弱网下云端数据可能长期落后                 | 增加待同步队列、退避重试和用户可见状态                  |
| P1     | `DailyLog` 本地按日期覆盖，远端 upsert 按 `id`       | 多设备同日创建可能触发唯一键冲突           | 统一复合业务键或确保同步前先合并同日记录                |
| P1     | `updatedAt` 客户端生成、数据库更新时又由触发器覆盖   | 客户端与服务端时钟可能导致错误胜出         | 使用服务端版本/游标，或定义明确的时间权威               |
| P1     | 登录迁移判断分布在 TodayPage、Store 和 sync 模块     | 页面时序变化可能绕过迁移提示               | 把登录后决策集中到同步状态机                            |
| P1     | 限流为单进程内 `Map`，路由不要求认证                 | 多实例部署时限流不共享，公开接口可能被滥用 | 小规模先保留；达到调用阈值后改为平台级或共享限流        |
| P1     | localStorage 中保存敏感健康记录且无加密              | 同源 XSS 或共享设备可暴露数据              | 强化 CSP/XSS 防护，说明设备风险；必要时升级加密存储     |
| P2     | 缺少结构化日志、同步指标和错误追踪                   | 线上问题只能依赖用户描述和控制台           | 记录匿名化错误码、同步结果和 API 延迟，禁止上传健康正文 |

## 8. 演进路线

### P0：修正契约和数据语义

目标是在不改变整体架构的前提下消除数据一致性高风险。

- 为本地 Store、API 请求和 AI 预测结果增加运行时校验及 schema 版本。
- 明确设置值作为“无有效历史时的兜底”，并接入预测函数。
- 补齐远端删除传播，区分设备清空与云端彻底删除。
- 统一本地存储 key 清理范围。
- 覆盖 CRUD、日期边界、设置兜底、API 错误和跨设备删除测试。

### P1：建立可替换的数据层

目标是降低 UI、存储和同步之间的耦合。

- 提取领域 Repository 和 Local/Remote Adapter。
- 由统一 SyncEngine 管理拉取、迁移、推送、失败、重试和状态展示。
- 把字段映射限制在 Supabase Adapter 内。
- 为待同步变更建立轻量持久队列，删除使用 tombstone。
- 清理或接入现有未使用的合并函数和状态类型。

### P2：按实际规模增强

只有出现明确需求时再实施：

- 数据量、查询或事务需求超出 localStorage 时迁移至 IndexedDB。
- 多设备冲突频繁时增加服务端版本、增量游标和冲突记录。
- 分析类型增多时引入可注册 Analyzer，而不是把逻辑继续堆入单个文件。
- AI 调用量增长后增加共享限流、超时、审计指标和成本控制。

当前规模不建议引入：

- 独立微服务拆分；
- Kafka、RabbitMQ 等消息基础设施；
- CQRS/Event Sourcing 全套架构；
- 仅为替换 `useStore` 而引入大型状态管理框架；
- 需要长期运维但没有明确用户收益的数据平台。

## 9. 测试与验收场景

下表同时标注当前行为和目标验收标准，便于区分事实与规划。

| 场景                               | 当前行为                             | 目标验收标准                                            |
| ---------------------------------- | ------------------------------------ | ------------------------------------------------------- |
| 首次启动                           | 自动生成三条演示经期数据             | 数据结构通过校验；明确标记为样例，不阻止云端覆盖        |
| 离线 CRUD                          | 本地立即生效，刷新后仍存在           | 新增、更新、按日覆盖和删除均可持久化；同步队列保留待办  |
| 登录且云端为空                     | 本地真实数据保留，等待迁移或后续推送 | 不丢本地数据；用户明确选择是否上传                      |
| 登录且云端有数据、本地为空或仅样例 | 云端覆盖本地                         | 记录、设置和同步状态一次性落地，不出现混合中间态        |
| 本地迁移                           | 全量 upsert 本地快照                 | 成功后更新游标；部分失败可重试且不误报成功              |
| 跨设备删除                         | 当前删除不会移除远端行，可能复现     | 删除变更上传，另一设备同步后记录保持删除                |
| 同步失败                           | 保留本地数据，只写控制台             | 显示非阻塞错误；持久保存待同步变更并支持重试            |
| AI 未配置                          | Chat 返回本地回复；Predict 返回 503  | UI 明确区分本地建议和 AI 预测，核心记录功能不受影响     |
| API 异常输入                       | 主要依赖 TypeScript 断言，校验不足   | 返回稳定 4xx 错误结构，不调用模型，不泄露内部错误       |
| AI 异常输出                        | Predict 尝试提取 JSON，失败返回 502  | schema 校验拒绝缺字段、非法日期、非法置信度和超范围数字 |
| 同日每日记录                       | 本地覆盖同日期记录                   | 本地和远端使用一致业务键，多设备不会产生唯一键冲突      |
| 设置参与预测                       | 当前两个平均值设置不参与确定性预测   | 无有效历史时使用设置；有足够历史时按文档规则计算        |
| 重置某日                           | 删除当日记录及覆盖该日的整个经期区间 | UI 明确提示删除范围，并验证同步后的结果一致             |
| 清空数据                           | 只清部分本地 key，不删除云端         | “清除此设备”与“删除云端数据”分别确认并可验证            |

建议测试层次：

1. **单元测试**：日期计算、序列化、运行时 schema、Repository 和冲突策略。
2. **集成测试**：localStorage/IndexedDB Adapter、Supabase 行映射、RLS 和 API 路由。
3. **组件测试**：表单校验、迁移选择、同步状态和错误反馈。
4. **端到端测试**：首次启动、离线记录、登录迁移、跨设备同步和云端删除。
5. **构建验证**：持续执行 `npm run build`，确保 TypeScript 与 Next.js 路由可构建。

## 10. 运维、配置与扩展指南

### 10.1 环境变量

| 变量                            | 可见范围 | 是否必需   | 作用                            |
| ------------------------------- | -------- | ---------- | ------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | 浏览器   | 云同步必需 | Supabase 项目 URL               |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 浏览器   | 云同步必需 | 受 RLS 保护的匿名公钥           |
| `DEEPSEEK_API_KEY`              | 仅服务端 | AI 必需    | DeepSeek API 密钥               |
| `DEEPSEEK_BASE_URL`             | 仅服务端 | 可选       | 默认 `https://api.deepseek.com` |

`NEXT_PUBLIC_*` 不能存放服务端密钥。Supabase 安全边界依赖 RLS，新增表时必须同步增加并验证策略。

### 10.2 部署

`netlify.toml` 使用 Node.js 20，执行 `npm run build` 并发布 `.next`。部署前至少确认：

- Supabase 环境变量同时存在或同时缺省；
- 数据库 migration 已执行；
- RLS 已启用并通过不同用户的隔离测试；
- `DEEPSEEK_API_KEY` 未暴露到客户端构建；
- 未配置 AI 时，Chat 降级和 Predict 错误提示符合预期。

### 10.3 隐私与安全

- 经期、症状、情绪、疼痛和备注属于敏感健康数据。
- 默认 `aiContextSharing = false`，仅在用户主动开启时发送周期摘要。
- 不应把完整本地 Store、聊天正文或用户备注写入监控日志。
- RLS 是云端访问控制的必要条件，但不能防护同源 XSS 读取 localStorage。
- AI 输出必须保持健康信息与自我照护定位，不得包装成医疗诊断或生育保证。

### 10.4 轻量架构的适用边界

当前方案适用于：

- 单用户个人记录；
- 数据量较小、查询维度有限；
- 离线可用优先于实时多端一致；
- 云服务可选，部署和维护成本敏感。

出现以下信号时再升级：

- localStorage 容量、事务或查询性能成为真实问题；
- 同一用户多设备同时编辑成为常见行为；
- 需要团队共享、审计、复杂权限或数据导入导出；
- AI 和同步调用量需要跨实例配额、追踪和成本治理。

## 11. 代码导航与术语

### 11.1 关键代码位置

| 路径                                              | 作用                    |
| ------------------------------------------------- | ----------------------- |
| `app/page.tsx`                                    | 单页应用入口和页面切换  |
| `app/api/chat/route.ts`                           | AI 问答 API             |
| `app/api/predict/route.ts`                        | AI 预测 API             |
| `components/pages/`                               | 五个业务页面            |
| `components/modals/`                              | 登录、迁移和记录弹窗    |
| `hooks/useStore.ts`                               | 应用状态与数据用例入口  |
| `lib/storage.ts`                                  | localStorage 数据源     |
| `lib/sync.ts`                                     | Supabase 数据映射与同步 |
| `lib/predictions.ts`                              | 确定性预测与趋势分析    |
| `lib/auth.ts`                                     | Supabase Auth Provider  |
| `lib/rateLimit.ts`                                | API 进程内限流          |
| `types/index.ts`                                  | 领域与 UI 数据类型      |
| `supabase/migrations/20240101_initial_schema.sql` | 云端表、RLS 和触发器    |

### 11.2 术语

| 术语       | 本文含义                                                       |
| ---------- | -------------------------------------------------------------- |
| 本地优先   | 核心写入先在本机完成，网络不是成功前提                         |
| Repository | 面向领域模型的持久化接口                                       |
| Adapter    | Repository 在 localStorage、IndexedDB、Supabase 等技术上的实现 |
| Store      | 为 UI 提供状态和应用用例的编排层                               |
| SyncEngine | 处理变更上传、远端拉取、重试和冲突的组件                       |
| Analyzer   | 从领域数据生成统计、预测或解释结果的无副作用组件               |
| Tombstone  | 表示“某实体已删除”的可同步记录                                 |
| RLS        | PostgreSQL Row Level Security，按当前认证用户隔离行            |

---

维护本文件时，应先核对代码和 migration，再更新“当前实现”；尚未落地的能力必须保留在“建议目标架构”或“演进路线”中。
