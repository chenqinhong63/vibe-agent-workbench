# Plan · vibe 知识大赏 · 智能体口播工作台

---

## 1. 架构总览（文字版架构图）

```
┌──────────────────────────────────────────────────────────────┐
│                       用户浏览器                              │
│  ┌────────────────────────────────────────────────────────┐  │
│  │              前端 SPA（单页应用）                        │  │
│  │                                                        │  │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────────────────┐ │  │
│  │  │ 导航侧栏  │  │ 主工作区  │  │    9:16 预览面板      │ │  │
│  │  │ (20步导航)│  │ (表单/编辑)│  │  (CSS动画实时渲染)   │ │  │
│  │  └─────┬────┘  └─────┬────┘  └──────────┬───────────┘ │  │
│  │        │             │                   │              │  │
│  │        └─────────────┴───────────────────┘              │  │
│  │                        │                                │  │
│  │              ┌─────────▼──────────┐                    │  │
│  │              │   状态管理器        │                    │  │
│  │              │  (项目/选题/分镜/   │                    │  │
│  │              │   任务/队列/确认门) │                    │  │
│  │              └─────────┬──────────┘                    │  │
│  │                        │                                │  │
│  │          ┌─────────────┼─────────────┐                 │  │
│  │          ▼             ▼             ▼                  │  │
│  │   ┌──────────┐ ┌──────────┐ ┌──────────────┐          │  │
│  │   │ localStorage│ │ 模型调用层│ │ 导出/剪贴板  │          │  │
│  │   │ (项目持久化)│ │ (API调用)│ │ (发布/归档)  │          │  │
│  │   └──────────┘ └────┬─────┘ └──────────────┘          │  │
│  │                      │                                  │  │
│  └──────────────────────┼──────────────────────────────────┘  │
│                         │ fetch（浏览器直连）                 │
│                         ▼                                    │
│  ┌──────────────────────────────────────────────────────────┐│
│  │                    第三方 API（直连）                     ││
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐ ││
│  │  │ 火山方舟     │  │ 火山方舟     │  │ MAGI-2 第三方    │ ││
│  │  │ （豆包文本） │  │ （Seedream） │  │ （WaveSpeed等）  │ ││
│  │  └─────────────┘  └─────────────┘  └─────────────────┘ ││
│  └──────────────────────────────────────────────────────────┘│
│                                                                │
│  注：抖音 CLI 在用户本地运行，网站不接受后端调用，           │
│      只接受用户从 CLI 粘贴的结果                              │
└────────────────────────────────────────────────────────────────┘
```

### 核心设计原则

1. **前后端分离，但 MVP 阶段先只有前端**：所有核心逻辑在浏览器中运行，不依赖后端服务。模型 API 由浏览器直连第三方（fetch 调用）。
2. **智能体 = 编排器，不是黑盒**：网站中的「智能体」是一个按步骤执行的工作流编排器。每一步有明确的输入、输出、确认门。不承诺自主决策。
3. **无服务器架构（MVP）**：静态文件托管在 GitHub Pages 或任意静态托管，零服务器成本。
4. **数据本地优先**：所有项目数据存 localStorage，不依赖后端数据库。

---

## 2. 前后端分工

### 前端（单文件 SPA，或拆分为模块）

| 职责 | 技术 | 说明 |
|---|---|---|
| UI 渲染 | HTML + CSS（参考站的风格系统） | 20 步导航、工作区、预览面板 |
| 状态管理 | 原生 JavaScript 对象 + localStorage | 项目数据、确认门状态、队列 |
| 模型调用 | fetch 直连火山方舟 API | 豆包文本、Seedream 5.5 |
| MAGI-2 调用 | fetch 直连第三方通道 | WaveSpeed / Higgsfield / BeatAPI |
| 动效预览 | CSS animation + JS timer | 6 种动效模板，纯前端实现 |
| 导出 | Blob + download API | Markdown 导出 |
| 剪贴板 | navigator.clipboard API | 发布包复制、提示词复制 |

### 后端（V1 不做，V2 可选）

| 职责 | 技术 | 为什么 V1 不做 |
|---|---|---|
| 用户账号 | Supabase / Firebase | 个人工具不需要多用户 |
| 数据持久化 | PostgreSQL | localStorage 够用；多设备同步是 V2 需求 |
| 模型调用中转 | Node.js + API proxy | 浏览器直连即可；后端中转增加延迟和成本 |
| 抖音 CLI 自动化 | 用户本地 CLI + 粘贴 | CLI 在用户本地，网站无法直接调用 |
| 定时任务（日报） | Cron job | 需要后端，V1 用按钮手动生成 |
| 文件存储 | S3 / R2 | 无用户上传文件，不需要 |

---

## 3. 数据模型

### 3.1 项目（Project）

```
Project {
  id: string              // UUID，前端生成
  title: string           // 项目标题，如「AI 上下文窗口怎么运作」
  createdAt: timestamp
  updatedAt: timestamp
  topic: {
    keyword: string       // 选题关键词
    crowd: string         // 目标人群
    targetDuration: number // 目标时长（秒）
    pickedTopicIndex: number // 选中的候选选题索引
  }
  competitor: {
    link: string          // 对标视频链接/标题
    hook: string          // 它的开头钩子
    structure: string     // 中段结构
    ending: string        // 结尾动作
  }
  script: {
    fullText: string      // 完整口播稿
    wordCount: number     // 字数
  }
  scenes: Scene[]         // 分镜数组
  dubJobs: DubJob[]       // 配音任务清单
  imgJobs: ImgJob[]       // 生图任务清单
  renderQueue: RenderTask[] // 渲染队列
  gates: [boolean, boolean, boolean] // 三道确认门状态
  settings: {
    arkKey: string        // 存在内存，刷新清空
    rememberKey: boolean  // 是否记住 Key
    magiKey: string       // 同上
    magiProvider: string  // WaveSpeed / Higgsfield / BeatAPI
    costLimit: number     // MAGI-2 费用上限（美元）
    durationLimit: number // 最大总时长（秒）
  }
  publish: {
    title: string
    tags: string
    coverText: string
    published: boolean
    publishedAt: timestamp
  }
  review: {
    views: number
    finishRate: number
    likes: number
    comments: number
    note: string
    reviewedAt: timestamp
  }
}
```

### 3.2 分镜（Scene）

```
Scene {
  id: string              // UUID
  index: number           // 第几镜（1-based）
  say: string             // 口播词
  code: string            // 屏幕代码/画面文字
  tpl: string             // 动效模板 key（typewriter/bars/timeline/terminal/formula/counter）
  dur: number             // 时长（秒）
  img: string             // 本镜生图提示词
  imgGenerated: boolean   // 是否已生成
}
```

### 3.3 任务（Task）通用结构

```
Task {
  id: string
  sceneIndex: number
  status: 'pending' | 'processing' | 'done' | 'error'
  createdAt: timestamp
  result?: string          // 结果 URL 或内容
  error?: string           // 错误信息
}
```

### 3.4 渲染队列（RenderTask）

```
RenderTask {
  id: string
  projectId: string
  title: string
  sceneCount: number
  totalDuration: number   // 秒
  estimatedCost: number   // 美元
  provider: string        // 通道名称
  status: 'pending' | 'queued' | 'rendering' | 'done' | 'error' | 'no-key'
  segments: RenderSegment[] // 每个分镜的渲染任务
}

RenderSegment {
  sceneIndex: number
  prompt: string          // 视频生成提示词
  duration: number        // 秒
  status: string
  resultUrl?: string
}
```

---

## 4. 接口契约

### 4.1 智能体步骤接口（内部编排器）

智能体编排器是一个状态机，每个步骤有：

```
Step {
  id: number              // 0-19，对应 20 步导航
  name: string
  input: any              // 上一步的输出
  execute(input): Promise<Output>  // 执行逻辑
  confirm(Output): boolean // 用户确认门
  rollback(): void        // 回退逻辑
}
```

**工作流流转**：
```
选题输入 → [智能体] → 热点分析草稿 → [确认门1: 文案] → 
分镜生成 → [确认门2: 分镜] → 
费用确认 → [确认门3: 费用] → 
渲染队列 → [用户复制发布包] → 
手动发布 → [回填数据] → 复盘
```

### 4.2 模型调用接口

#### 豆包文本生成（火山方舟）

```
POST https://ark.cn-beijing.volces.com/api/v3/chat/completions
Headers:
  Authorization: Bearer {Ark Key}
  Content-Type: application/json

Body:
{
  "model": "doubao-pro-32k",  // 待核实具体模型 ID
  "messages": [
    { "role": "system", "content": "..." },
    { "role": "user", "content": "..." }
  ],
  "temperature": 0.7,
  "max_tokens": 2000
}

Response:
{
  "choices": [{ "message": { "content": "..." } }],
  "usage": { "prompt_tokens": N, "completion_tokens": M }
}

成本估算：input $8/M tokens, output $40/M tokens（类比 Fable 5.2）
```

#### Seedream 5.5 生图（火山方舟）

```
POST https://ark.cn-beijing.volces.com/api/v3/images/generations
Headers:
  Authorization: Bearer {Ark Key}
  Content-Type: application/json

Body:
{
  "model": "doubao-seedream-5-5-261028",
  "prompt": "...",
  "n": 2,
  "size": "1440x2560"
}

Response:
{
  "data": [
    { "url": "https://...", "b64_json": "..." }
  ]
}

计费：以火山方舟控制台实时账单为准，待核实具体价格
```

#### MAGI-2 视频生成（第三方通道）

```
# WaveSpeed 示例（具体接口以 WaveSpeed 文档为准）
POST https://api.wavespeed.ai/v1/video/generate
Headers:
  Authorization: Bearer {MAGI-2 通道 Key}
  Content-Type: application/json

Body:
{
  "model": "magi-2",
  "prompt": "...",
  "duration": 10,        // 4-30 秒
  "resolution": "1080p",
  "aspect_ratio": "9:16"
}

Response:
{
  "id": "task_xxx",
  "status": "queued" | "processing" | "completed" | "failed",
  "video_url": "https://...",
  "cost": 0.80            // 10 秒 × $0.08
}

计费：$0.08/秒，第三方可能加价，待核实
```

### 4.3 抖音 CLI 调用（用户本地，非网站直连）

网站**不直接调用**抖音 CLI。用户流程：

1. 用户在本地终端运行 `douyin-open-cli` 命令
2. 将输出复制粘贴到网站的对应输入框
3. 网站解析粘贴内容并计算/展示

支持的 CLI 拼法（12 种中选可用的）：

| 拼法 | 网站用法 | 限制 |
|---|---|---|
| 关键词搜索 | 粘贴搜索结果到「搜」面板 | 不能拉别人主页列表 |
| 单条视频数据 | 粘贴赞/藏/转/评到「数据」面板 | 需用户手动填四项 |
| 逐字稿 | 粘贴转写文本到「逐字稿」面板 | 格式：时间戳 + 口播 + 画面描述 |
| 读评论 | 粘贴评论文本到「评论」面板 | 一行一条 |
| 以图搜图 | **不支持** | CLI 当前不可用 |
| 私信 | **不支持** | 只读不发 |

---

## 5. 文件结构

```
agent-website-sdd/
├── constitution.md          # 本项目的宪法（已完成）
├── spec.md                  # 需求规格说明（已完成）
├── plan.md                  # 技术方案（本文件）
├── tasks.md                 # 任务拆解（待生成）
├── decisions.md             # 关键决策记录（待生成）
├── src/
│   ├── index.html           # 入口 HTML（单文件或主框架）
│   ├── css/
│   │   └── main.css         # 全局样式（基于参考站风格）
│   ├── js/
│   │   ├── app.js           # 主入口，路由、初始化
│   │   ├── state.js         # 状态管理（localStorage 读写）
│   │   ├── steps.js         # 20 步步骤定义与渲染
│   │   ├── agent/
│   │   │   ├── orchestrator.js   # 智能体编排器（步骤流转）
│   │   │   ├── copywriter.js     # 文案生成（调用豆包）
│   │   │   ├── storyboarder.js   # 分镜拆分
│   │   │   ├── promptgen.js      # Seedream 提示词生成
│   │   │   └── costcalc.js       # 成本计算
│   │   ├── models/
│   │   │   ├── ark.js        # 火山方舟 API 调用（豆包+Seedream）
│   │   │   └── magi2.js       # MAGI-2 第三方通道调用
│   │   ├── preview/
│   │   │   └── renderer.js   # 9:16 预览动效渲染
│   │   └── utils/
│   │       ├── cli-parser.js  # 抖音 CLI 输出解析
│   │       ├── export.js      # Markdown 导出
│   │       └── clipboard.js   # 剪贴板操作
│   └── data/
│       └── templates.js      # 内置文案模板、动效模板配置
├── tests/
│   ├── unit/
│   │   ├── state.test.js
│   │   ├── costcalc.test.js
│   │   └── cli-parser.test.js
│   └── e2e/
│       └── workflow.test.js
├── public/
│   └── favicon.svg
├── package.json
└── README.md
```

### 文件说明

- `index.html`：单入口，包含所有面板的 HTML 结构
- `main.css`：基于参考站的 CSS 变量系统，响应式布局
- `app.js`：初始化、路由（当前步骤切换）、全局事件绑定
- `state.js`：所有数据的 CRUD，localStorage 读写，项目切换
- `steps.js`：20 步的渲染逻辑和事件绑定（从参考站移植并重构）
- `agent/orchestrator.js`：智能体核心——按步骤执行、确认门检查、回退
- `agent/copywriter.js`：文案生成，调用豆包 API
- `models/ark.js`：火山方舟统一封装（豆包 + Seedream）
- `preview/renderer.js`：6 种动效的实时渲染

---

## 6. 部署方案

### 第一阶段：MVP 静态站

**部署目标**：GitHub Pages（免费静态托管）

```
用户浏览器
    │
    ▼
GitHub Pages（静态文件：HTML + CSS + JS）
    │
    ▼
浏览器直连外部 API
    ├── 火山方舟（豆包 + Seedream）
    └── MAGI-2 第三方通道（WaveSpeed / Higgsfield / BeatAPI）
```

**为什么先 GitHub Pages**：
1. 零服务器成本
2. 不需要域名（用 `username.github.io/repo` 即可）
3. 不需要后端——所有数据存在浏览器，所有 API 由浏览器直连
4. 部署简单：push 到 main 分支即上线
5. 适合个人项目验证

**局限性**：
- 无法做用户账号系统（MVP 不需要）
- 无法做后端定时任务（日报定时跑需要 V2）
- Key 存在 localStorage，换设备需要重新填写（可接受）

### 第二阶段（可选）：加后端

当需要以下功能时，再考虑加后端：

| 触发条件 | 方案 |
|---|---|
| 多设备同步项目 | 加 Supabase（免费层够用） |
| 定时生成日报 | 加 Vercel Cron / GitHub Actions |
| 飞书/企微推送 | 加 Serverless Function（Vercel / Cloudflare Workers） |
| 用户反馈收集 | 加 Supabase 或飞书表单 |

**推荐技术栈（V2）**：
- 托管：Vercel（前端 + Serverless Function）
- 数据库：Supabase（PostgreSQL，免费层 500MB）
- 认证：Supabase Auth（邮箱登录，免费）
- 定时任务：Vercel Cron（免费层每天 1 次）

---

## 7. 风险与备选

### 风险 1：豆包 API 不稳定或计费变更

- **影响**：文案生成功能不可用
- **概率**：中（火山方舟仍在迭代）
- **应对**：
  - V1 内置文案模板，无 Key 时可用模板生成草稿
  - 监控 API 错误率，错误时自动降级为模板模式
  - 文案生成失败不阻断工作流，用户可手动编辑

### 风险 2：MAGI-2 第三方通道不稳定或涨价

- **影响**：视频渲染功能不可用或成本超预期
- **概率**：中高（Sand.ai 官方充值暂停，第三方通道非官方）
- **应对**：
  - 支持多个第三方通道切换（WaveSpeed / Higgsfield / BeatAPI）
  - 渲染前必须确认门 3 过，费用确认后再提交
  - 设置费用上限，超限自动阻断
  - 如果第三方全部不可用，保留「只出提示词/不渲染」的降级模式

### 风险 3：抖音 CLI 接口变动

- **影响**：数据面板功能失效
- **概率**：高（CLI 官方标注为实验性）
- **应对**：
  - 数据面板接受自由文本粘贴，不硬依赖 CLI 输出格式
  - 提供手动输入备选（用户手动填赞/藏/转/评）
  - 在限制面板明确标注 CLI 的实验性状态

### 风险 4：浏览器 localStorage 空间不足

- **影响**：项目数据保存失败
- **概率**：低（一般 5-10MB 上限）
- **应对**：
  - 单个项目数据压缩存储
  - 超出时提示用户导出旧项目并清理
  - 项目列表只存元数据，详情按需加载

### 风险 5：API Key 安全风险

- **影响**：Key 泄露导致费用被盗刷
- **概率**：中（用户可能在公开环境使用）
- **应对**：
  - Key 不存服务器（constitution 第五条）
  - 页面安全提示（别把 Key 发聊天里）
  - 提供「清空 Key」按钮
  - 鼓励用户设置火山方舟的消费限额

---

## 8. 成本估算（单条视频）

### 豆包文案生成

| 项目 | 估算 | 说明 |
|---|---|---|
| 文案生成（1 次） | ~500-2000 tokens 输入 + ~1000-3000 tokens 输出 | 含系统提示 + 对标分析 + 文案生成 |
| 费用 | ~$0.02 - $0.12 | 按 $8/$40 每百万 token 估算 |

### Seedream 5.5 生图

| 项目 | 估算 | 说明 |
|---|---|---|
| 封面图 1 张 | 待核实 | 火山方舟 Ark 计费，以控制台为准 |
| 每镜配图（假设 5 镜 × 2 张） | 待核实 | |
| **生图合计** | **待核实** | 建议在模型设置页设置月度预算上限 |

### MAGI-2 视频渲染

| 项目 | 估算 | 说明 |
|---|---|---|
| 5 镜 × 6 秒 = 30 秒 | 30 × $0.08 = **$2.40** | 基准场景 |
| 10 镜 × 8 秒 = 80 秒 | 80 × $0.08 = **$6.40** | 中等场景 |
| 15 镜 × 10 秒 = 150 秒 | 150 × $0.08 = **$12.00** | 较长场景 |
| **单条上限（建议）** | **$10.00** | 超过则触发费用确认门阻断 |

### 单条视频总成本区间

| 场景 | 豆包 | Seedream | MAGI-2 | **合计** |
|---|---|---|---|---|
| 极简（3镜/3s镜） | $0.05 | $0（只出提示词） | $0.72 | **~$0.77** |
| 标准（5镜/6s镜） | $0.08 | 待核实 | $2.40 | **~$2.48+** |
| 完整（10镜/8s镜） | $0.12 | 待核实 | $6.40 | **~$6.52+** |

> 注：Seedream 费用待核实。豆包费用按 Fable 5.2 定价类比估算，实际以火山方舟账单为准。MAGI-2 第三方通道可能有加价。
