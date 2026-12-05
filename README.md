# 凌云多账号内容运营总控台

> **English summary** — An internal operations console for running multiple social content accounts from one place. Next.js 16 (App Router, React 19) + Prisma 6 + PostgreSQL, self-hosted, no Docker or cloud dependency required for daily use.
>
> The hard part of this domain is not the tables, it is the rules: imports must separate bad rows from good rows and survive partial failure; re-imports must be idempotent by platform post ID; metrics are append-only and "not provided" must never collapse into `0`; filtering follows the publisher's local calendar day. Those rules live in the import and snapshot code and are covered by tests.
>
> **LLM layer:** provider-agnostic content generation with five channels behind one adapter — DeepSeek, **Grok (xAI)**, local Ollama, a generic OpenAI-compatible channel, and Gemini. Grok is wired in as a first-class provider because xAI's endpoint is OpenAI-compatible, so request building, response parsing, error classification and secret scrubbing are shared rather than reimplemented.
>
> Full English overview: [README.en.md](./README.en.md)

阶段 1 交付账号中心、历史导入、作品列表和手工指标快照；阶段 2 第一批交付收件箱、选题库、文案版本、素材中心、人工终审与发布就绪。界面为中文，时间按北京时间（Asia/Shanghai，UTC+8）展示，数据库里存带时区的时间戳。

独立 Web 工作台，PostgreSQL 是业务主库。系统不自动发布、不登录平台、不抓取，也不改写飞书。

## 为什么不用 NocoBase

PRD 建议先评估 NocoBase，避免重做表格和权限。阶段 1 真正卡住交付的不是表格，而是这几条必须写进领域层的规则：

- 导入要经过上传、映射、校验、预览、确认，坏行和成功行分开，一条失败不能把整表丢掉。
- 同一文件再导入一次不能复制作品；匹配靠平台作品 ID 或规范化链接，不能按标题模糊合并。
- 指标只追加。空着是「未提供」，不能写成 0。数据库触发器拒绝改写或删除快照。
- 作品列表按发布时间的北京时间自然日筛选，不是按创建时间或导入时间。

NocoBase 要先接插件、数据源和自定义动作，这些规则才会可靠。Next.js 和 Prisma 把规则放在导入与快照代码里，同时把 PRD 第四章的表都迁出来。收件箱已在阶段 2 接通；飞书接口做凭证、逐关连接体检与只读导入，平台自动回收仍是返回 501 的占位接口。

## 用 Docker 跑起来

需要 Docker 和 Docker Compose。第一次会构建应用镜像：

```bash
docker compose up --build
```

之后只改数据、不改代码时，用：

```bash
docker compose up
```

起来之后：

- 工作台：<http://localhost:43123>
- 数据库：`localhost:54329`，库名 `lingyun`，用户和密码都是 `lingyun`
- 上传的表格在 Docker 卷 `uploads` 里，路径 `/data/uploads`

演示登录（可在 `docker-compose.yml` 里改）：

- 账号 `operator`
- 密码 `lingyun-demo`

启动时会自动迁移，并在库是空的时候写入 4 个内容品牌、10 个平台账号，再导入 `samples/history-import-sample.csv`（20 行，含失败行和一条重复）。这组账号的展示名称会跨平台重名，用来确认不会串号。

正式使用前请修改 `AUTH_SECRET`、`AUTH_PASSWORD` 和数据库密码。本地走 HTTP，不要把 `COOKIE_SECURE` 设为 true。

停止并保留数据：

```bash
docker compose down
```

连数据一起删掉：

```bash
docker compose down -v
```

## 不用 Docker 时

只把数据库用 Compose 拉起来，应用在本机跑：

```bash
docker compose up -d postgres
cp .env.example .env
npm install
npx prisma migrate deploy
npm run db:seed
npm run dev
```

开发服务器同样在 <http://localhost:43123>。

## 阶段 1 能做什么

- 账号组下面挂抖音、视频号、小红书账号。名称只是展示，内部 ID 和平台账号 ID 才用来认账号。
- 一份内容可以有多个版本、多次发布。示例里「判断力不是天赋…」在抖音和视频号各有一条发布，内容 ID 相同。
- 导入：先选目标账号，再上传 CSV 或 `.xlsx`，点一次「导入」。表头自动匹配后写入该账号。只有标题或发布时间认不出来时，才补那一两列。
- 作品列表和总览按**发布时间**筛选。顶部日期是北京时间的自然日。
- 总览上的账号数、发布数、失败行都能点进对应列表；作品行点进详情。
- 作品详情里手工追加指标。留空保持未提供，填 0 才是 0。相同来源、同一统计日、相同数值再提交一次会被丢掉，不会覆盖旧快照。

导入时这些行会失败，并且不会被塞进某个账号：

- 发布时间无法解析
- 指标不是数字，或填了指标却没有统计日期

行里的账号名如果和你选的账号不一致，仍然写入所选账号，并在该行说明里提示。不会再要求手填账号列。

## 连接飞书（只读 · 单向 · 手动）

飞书链路是「企业自建应用 → tenant_access_token → 只读列 Base / 读表 → 转 CSV → 手动导入本机 PostgreSQL」。**不写飞书、不双向同步、不实时监听、不自动发布。**

### 先分清四件事

截图里「已连接」和 `Access denied` 同屏，是因为旧版把不同的事混成了一个状态。**飞书的权限按接口分组，开通「云空间文件」权限不会自动带上「多维表格」权限**：

| 层次 | 含义 | 失败时的表现 |
|---|---|---|
| 凭证有效 | App ID / App Secret 能换到 tenant_access_token | 99991661 / 99991663，凭证无效 |
| 云空间权限就绪 | 开通 drive 只读权限且版本已发布 | **99991672**（列 Base 时）`[drive:drive, drive:drive:readonly, space:document:retrieve]` |
| 多维表格权限就绪 | 开通 bitable / base 只读权限且版本已发布 | **99991672**（列数据表时）`[bitable:app:readonly, bitable:app, base:table:read]` |
| 资源已授权 | 应用被加为目标 Base 的协作者 | 接口不报权限错，但一个 Base 都列不出来 |

旧版「保存并测试连接」只验第一层就写 `connected`；后来一度把「能列 Base」也算打通。两者都会显示绿色却导不进数据。现在四类分别体检，页面状态只认实时探测结果，URL 上的 `ok=1` 不再代表成功。

### 打通标准（五关，页面「连接体检」逐关显示）

| 关 | 标准 | 怎么验 |
|---|---|---|
| L0 凭证 | App ID / App Secret 已加密保存 | 左侧表单 |
| L1 应用身份 | 能换到 tenant_access_token，不需要个人 OAuth | 重新测试连接 |
| L2 云空间权限 | drive 只读权限开通并**发布版本生效** | 能列出应用可见的 Base，不再返回 99991672 |
| L3 多维表格权限 + 资源授权 | bitable / base 只读权限开通，且应用是 Base 协作者 | 能列出所选 Base 里的数据表 |
| L4 记录可读 | 能读到字段和记录，并手动生成一次导入批次 | 「运行完整体检」实测读 1 行记录；再点「导入到该账号」 |

**打通的判定**：L0–L3 实测全绿（能列 Base、能列数据表），L4 由完整体检或一次真实导入确认。真正交付物是「导入到该账号」生成的那个导入批次，不是页面上的绿色角标。中间态会明确写「能看到 N 个 Base，但读表还差一组权限」，并只列出当前这关缺的权限码。

**打通的形式**：单向、只读、手动触发的一次性快照（飞书多维表格 → 本机 PostgreSQL）。每次导入是一张表的全量快照，不识别增量，靠既有去重规则防重复；单表上限 2000 行，超出会提示截断。

### 能提取什么

- 应用被授权的 Base 清单（`app_token`）与其中数据表清单（`table_id`）
- 表的字段名、字段类型，以及最多 2000 行记录
- 文本 / 数字 / 日期 / 链接 / 人员等字段拍平成纯文本，日期按 Asia/Shanghai 写出
- 转成 CSV 后的导入批次：来源标记为「飞书」，逐行可查成功 / 失败 / 重复，必填列认不出会跳去补列
- 导入后落到作品库与指标快照，进入总览统计

不能提取：聊天、日历、邮件、文档正文、附件文件本体、公式 / 视图 / 仪表盘结构；应用身份只能读被显式授权的资源，管理员身份不会自动绕过资源授权。

### 飞书开放平台侧要做的四步（需要你或企业管理员操作）

工作台只能报出缺什么并给入口，勾选权限的人不是代码。

1. 开放平台 → 应用 → 权限管理，按体检卡里飞书点名的权限码搜索并开通（每组任选其一即可）。**两组都要开，开完一组再回来体检**：
   - 云空间组（对应 L2）：`drive:drive:readonly`（部分报错写作 `drive:drive.readonly`，以后台搜索到的权限码为准）、`space:document:retrieve`
   - 多维表格组（对应 L3）：`bitable:app:readonly` / `bitable:app` / `base:table:read`，任选一个；读记录若再提示 `base:record:retrieve` 也补上
   - 只申请只读权限，不要开「查看、评论和管理多维表格」这类可写权限
2. 看权限管理页**顶部状态条**：显示「当前修改均已发布」就说明权限已生效，不用再创建版本。若显示待发布、或体检仍报 99991672，才去左侧「应用发布 → 版本管理与发布」创建版本、提交、等管理员审批。**判断标准是本页实时体检，不是后台绿标，也不是有没有点过「创建版本」。**
3. 打开目标多维表格 → 「…」→ 添加文档应用 / 协作者，把该应用加进去，只给查看权限。
4. 回到 `/feishu` 点「重新测试连接」或「运行完整体检」，确认 L2 / L3 变绿。页面会给出带本次缺失权限码的一键申请链接。

### 排查表

| 现象 | 结论 | 动作 |
|---|---|---|
| `99991672 Access denied ... scopes is required`（列 Base 时） | L2 没过：云空间权限没开或没发布版本 | 按上面四步；体检卡里有一键申请链接 |
| 能看到几十个 Base，但打开数据表又报 `99991672`，缺 `[bitable:app:readonly, bitable:app, base:table:read]` | L3 没过：多维表格权限是另一组，还没开 | 再开多维表格只读权限 → 再发一次版本 → 回来体检。云空间权限不用重开 |
| 能列数据表，但读记录报 `99991672` | L4 没过：缺记录读取权限 | 补 `base:record:retrieve` 并发布版本 |
| 接口没报错但 Base 列表是空的 | L3 没过：应用没被加为 Base 协作者 | 在 Base 里添加文档应用 |
| `99991661 / 99991663` | L1 没过：凭证错或被重置 | 重新复制 App ID / App Secret |
| 页面显示「已连接」却没有表 | 旧版假状态 | 已修复；点一次「重新测试连接」把库里的旧结论刷新 |
| 权限管理页找不到「创建版本」，顶部却显示「当前修改均已发布」 | 已发布的正式应用，权限变更即时生效，不需要再发版 | 直接回 `/feishu` 跑体检；只有体检仍报错才去「版本管理与发布」 |
| 列表里几十个 Base 全是官方模板表，找不到自己的业务库 | 云空间文件接口只列「我的空间」根目录，共享 / 被邀请的 Base 列不到，但按 app_token 能读 | 页面已把常用业务库置顶并标「常用业务库」；也可粘贴 Base app_token 用「打开」直达 |
| 页面全绿但库里还留着上一次的失败结论 | 状态残留 | 已修复：每次体检自动把结论回写 `integration_settings` |

### 用法与验收

1. 左侧填凭证 → 「保存并测试连接」；Secret 用 `FEISHU_SECRET_KEY`（没有则用 `AUTH_SECRET`）加密存 `integration_settings`，页面不回显原文。凭证也可以写在 `.env` 的 `FEISHU_APP_ID` / `FEISHU_APP_SECRET`。
2. 点「运行完整体检」实测 L4（只读字段和 1 行记录，不拉全表）。
3. 右侧选 Base → 选数据表 → 选账号 → 「导入到该账号」。业务库已置顶；云空间列不到的共享 Base 可粘贴 `app_token` 点「打开」直达。表名由服务端按所选表反查，批次名不会串到别的表。
4. `npm run smoke:feishu` 验收页面与接口：五关齐全、`connected` 与实时等级一致、带 `ok=1` 也不谎报成功。

本轮修掉的代码 bug：① 只测 token 就写 `connected`；② 标题 / 角标 / 成功条各用一套判定；③ 权限错误塞进「可读的多维表格」且不分 scope 缺失与资源未授权；④ 切换数据表后隐藏域 `tableName` 不跟随，批次名张冠李戴；⑤ 把「能列 Base」当成「能读表」，导致云空间权限开通后页面变绿、导入却仍被 99991672 拒绝——现在默认体检就验列数据表，并用 `table_scope_missing` / `record_scope_missing` 标出中间态；⑥ 体检结论不回写库，飞书侧修好后页面全绿、库里仍是旧失败态——现在每次体检自动同步 `integration_settings`；⑦ 云空间只列官方模板表，真正要用的业务 Base 选不到——现在 `lib/feishu/known-bases.ts` 登记业务库并置顶，同时支持粘贴 `app_token` 直达；⑧ 「必须创建版本」写成无条件步骤，与后台「当前修改均已发布」冲突——已改成以实时体检为准的条件式指引。

这次改动增加了一张表，本机已有数据库时要执行：

```bash
npx prisma migrate deploy
```

`docker compose up --build` 会在启动时自动迁移。

重复导入的判定：

1. 同一账号下有平台作品 ID，就按作品 ID。
2. 否则按去掉跟踪参数后的作品链接。
3. 两者都没有时，才用账号 + 北京时间日期 + 标题。

老的 `.xls` 请另存为 `.xlsx` 或 CSV。单文件上限 8MB、5000 行。

## 阶段 2：内容生产与审核

链路：外部提交 → 收件箱 → 指派账号 → 追加文案版本 / 挂素材 → 送审 → 人工终审（评分门槛）→ 发布就绪。**发布就绪不等于发布，系统不自动发布。**

阶段 2 用的表在阶段 1 的迁移里已经建好，本机已有数据库**不需要再跑迁移**。

### 统一提交接口

外部工具（WorkBuddy / Codex / 脚本）只能打这个接口，不能直接写业务表。令牌写在 `.env` 的 `INTAKE_API_TOKEN`；留空时接口只接受已登录的浏览器会话。

```bash
curl -X POST http://localhost:43123/api/extensions/content-intake \
  -H "Authorization: Bearer $INTAKE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "external_task_id": "wb-20261110-001",
    "source_system": "workbuddy",
    "title": "领导总让别人带话？别急着翻脸",
    "script_text": "先别急着翻脸……",
    "asset_refs": ["D:/素材/封面.png"],
    "version_label": "初稿"
  }'
```

必填 `external_task_id`、`source_system`（`workbuddy` / `codex` / `feishu` / `manual`），再加 `title`（新建）或 `content_id`（给已有内容追加版本）。可选 `account_id`、`topic_id`、`script_text`、`asset_refs`、`version_label`、`created_at`、`metadata`。

成功返回 201 和 `contentId`、`versionNo`、`status`、`accountId`、`jobId`；同一 `source_system` + `external_task_id` 再提交一次返回 200 与 `duplicated: true`，不会新建内容或版本。

| 规则 | 行为 |
| --- | --- |
| 带 `account_id` | 内容进草稿，并写一条 `content_targets` |
| 不带 `account_id` | 内容停在 `inbox` 待分配，**不按文件名或标题猜账号** |
| 带 `content_id` | 追加一个新版本，旧版本保留 |
| `asset_refs` | 只登记引用，不下载、不搬运文件 |
| 每次提交 | 写 `external_jobs` 和审计日志，失败不建内容 |

### 页面

| 路径 | 能做什么 |
| --- | --- |
| `/inbox` | 看待分配内容、指派账号、查看外部提交记录 |
| `/topics` | 记选题、痛点、品牌和优先级，一键转成草稿 |
| `/content` | 按待分配 / 草稿 / 待审核 / 发布就绪筛选内容 |
| `/content/[id]` | 追加文案版本、指派账号、提交终审、看素材和审核记录 |
| `/assets` | 上传本机文件（≤8MB、sha256 去重）、登记外部引用、绑定到内容 |
| `/reviews` | 待终审列表、填分与结论、审核历史、发布就绪清单 |

### 评分门槛与发布就绪

- 门槛取该内容所有目标账号 `score_threshold` 的**最大值**，账号没配时用 85。账号中心可改。
- 分数由人填，系统不自动打分。`approve` 且分数达到门槛 → 内容 `ready`、目标 `ready`；低于门槛 → **强制退回草稿**，并留一条 `changes_requested` 审核记录。
- 没有指派账号的内容不能送审，也不能通过终审。
- 每次终审都追加一条 `reviews`，不覆盖历史；文案版本也只追加。
- 已 `ready` 的内容仍由人到平台发布，工作台不代发。

### 阶段 2 验收

```bash
npm test
npx tsc --noEmit
npm run acceptance      # 阶段 1 回归，需要完整种子数据
npm run smoke:stage2    # 接口幂等、待分配、门槛与就绪闭环
npm run smoke:feishu    # 飞书连接体检五关、ok=1 不再谎报成功、状态与库一致
npm run smoke:llm       # 三条模型通道真实连通、页面与接口不泄露密钥
npm run smoke:ui        # 本机 Edge 真实点击：指派 → 送审 → 低分退回 → 达标就绪
```

`scripts/stage2-ui-smoke.ts` 需要本机 Edge（默认 `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`，可用 `EDGE_PATH` 覆盖）。

| 检查 | 怎么核对 |
| --- | --- |
| 外部提交幂等 | 同一 `external_task_id` 提交两次，第二次 `duplicated: true`，版本数不变 |
| 不猜账号 | 不带 `account_id` 提交后，内容状态是 `inbox`，没有 `content_targets` |
| 指派生效 | 在 `/inbox` 指派后变 `draft`，出现一条目标账号记录 |
| 门槛拦截 | 给低于账号门槛的分数点「通过」，状态回 `draft` 且审核结果为退回 |
| 发布就绪 | 给达标分数点「通过」，内容变 `ready`，但不会产生任何 `publications` |
| 界面闭环 | `npm run smoke:ui` 用真实浏览器点完指派、送审、低分退回、达标就绪，并逐查数据库状态 |

## 内容生成：模型接入（阶段 A）

总控台原先只有存、审、发布就绪，**没有任何模型接入**。真正生成内容的是另外两套工作台：Obsidian 版 `.tools/run_skill.py` + `99_Skills/SK01~SK10.md`，网页版 `app/core/skills.py` + `app/local_llm.py` + `app/cloud_llm.py`。注意网页版 `local_llm.py` 名字叫 local，实际是直连 DeepSeek API，不是本地模型。

阶段 A 只交付「统一模型接入 + 连通性体检」：入口 `/settings/llm`（侧栏「其他 → 模型接入」），接口 `POST /api/llm/probe`（需登录，未配置通道不伪造成功）。页面上的「运行连通性体检」是**原生 GET 表单**，带 `?probe=1` 由服务端真实调用后渲染结果，不依赖客户端 JS；刷新该页会重新实测一次。之所以不用客户端组件：本机长期运行的 dev 实例出现过 HMR WebSocket 握手失败、客户端未 hydrate 导致按钮点了没反应，改服务端更稳。**不写稿、不落业务数据、不自动发布。**

| 通道 | 协议 | 默认模型 | 分工 |
| --- | --- | --- | --- |
| `deepseek` | OpenAI 兼容 `/chat/completions` | `deepseek-flash` | 主写：拆解、起标题、改写、口播等中文长文 |
| `grok` | OpenAI 兼容 | `grok-4` | 第二主写：长文改稿、结构化拆解、英文稿直出 |
| `ollama` | 原生 `/api/chat` | `qwen3:8b` | 辅助：分类打标、字段抽取、初筛打分、断网兜底 |
| `openai_compat` | OpenAI 兼容 | `qwen2.5vl:latest`（本机 Ollama /v1 替身） | 预留：将来接 OpenAI 或任意兼容服务 |
| `gemini` | OpenAI 兼容 | `gemini-2.5-flash` | 可选：只有单独申请 Gemini API key 才启用 |

**Grok（xAI）已作为一等通道接入**：xAI 的 `/v1/chat/completions` 与 OpenAI 协议一致，因此沿用同一套请求构造、响应解析、错误分类与密钥擦除代码，只多一份配置，不是另写一套实现。`.env` 里填 `GROK_API_KEY` 并把 `LLM_PROVIDER=grok` 即可把它设为主通道；模型名换成账号可用的 `grok-4` / `grok-4-fast` 等。

配置只在本机 `.env`（`.gitignore` 已忽略），密钥不进数据库、页面只显示首尾各几位的脱敏形态，也不提供在界面里填 key 的输入框。切换主通道改 `LLM_PROVIDER`；`LLM_BASE_URL / LLM_API_KEY / LLM_MODEL` 只覆盖当前主通道。改完 `.env` 要重启 `npm run dev`。

**实测踩过的坑（已写进代码）**：`deepseek-flash` 与 `qwen3` 默认先思考，`max_tokens=20` 时思考会吃光额度、`content` 为空，看起来像「模型没输出」。解法：DeepSeek 发 `thinking:{"type":"disabled"}`；Ollama 走原生 `/api/chat` 并 `think:false`（`/v1` 兼容层实测不支持 `think` 参数，qwen3 给到 200 tokens 仍只返回 `reasoning`）；通用兼容通道本机改用非推理的 `qwen2.5vl` 做替身。体检探针统一 64 tokens 并关思考，正文与思考分开解析，只有思考没有正文会明确报 `thinking_only`。

**会员订阅不能填进来用**：ChatGPT / Google AI 会员是登录态权益，API key 是独立按量计费的两本账。ChatGPT Pro 的部分档位含月度 API credits（需在 Billing 手动领取，且不覆盖 Codex via API keys）；Google AI Pro / Ultra 提升的是 Gemini CLI 每日请求上限，不是 API 额度。工作台不 spawn CLI 蹭登录态、不抓 cookie 模拟客户端。

```bash
npm run smoke:llm   # 真实调三条通道 + 页面/接口不泄露密钥 + 未登录 401 / GET 405
```

阶段 B 才让内容真正生成：搬 Skill 解析与缺小节补写校验 → 正文落 `content_items(draft)` + `content_versions(v1)` → 现有 85 分人工终审 → `ready`。新增 `generation_runs` 记录 provider / model / tokens / 耗时 / 成本，复用 `external_task_id` 幂等防重复点。自动生成 ≠ 自动发布，门槛不动。

## 验收清单（对应 PRD 第十章阶段 1）

在容器已经起来、种子已经写入之后，另开一个终端：

```bash
docker compose exec app npm test
docker compose exec app npm run acceptance
```

本机开发时，先准备好 `.env`，再运行 `npm test` 和 `npm run acceptance`。界面可再跑 `npx tsx scripts/ui-smoke.ts`（需要本机 Chrome）。

| PRD 阶段 1 验收 | 在这个仓库里怎么核对 |
| --- | --- |
| 创建 10 个账号，无跨账号数据混淆 | 种子写入 10 个账号。同名账号靠平台账号 ID 区分。`npm run acceptance` 检查 11 月 8 日抖音「狠人思维库」不含「阿塔来了」的作品，反过来也一样。 |
| 导入 100 条测试作品，字段准确率 100% | `npm run acceptance` 生成 100 行并逐条核对账号、标题、正文、发布日、播放量，以及点赞 0 和评论未提供。 |
| 同一文件重复导入，不产生重复作品 | 验收脚本把示例 CSV 和那 100 行各再导入一次，作品总数不增加。界面上对同一账号再导一次 `samples/history-import-sample.csv`，结果里应是重复而不是新建。 |
| 导入文件含错误行时，可区分成功与失败 | 示例 CSV 里有坏日期和坏数字。选定账号后直接导入，批次详情和「下载失败行」只列出失败行，成功行仍然入库。 |
| 按任意账号及日期筛选，结果符合原始数据 | 筛选用 `published_at` 的北京时间日界，不用 `created_at`。验收覆盖 11 月 2 日 00:30 和 11 月 8 日 02:15 两条跨 UTC 日期的发布。 |
| 正确显示作品的来源和最近更新时间 | 作品列表有「来源」和「记录更新」。导入作品来源为「导入」，并带最近一次指标采集时间。 |

这些是阶段 1 的测试，不是整份 V1.0 的最终闭环。收件箱、人工终审和评分门槛已在阶段 2 第一批交付（见上节）；飞书双向同步、平台自动采集和自动评分仍不在范围内，见 `ROADMAP.md`。

## 数据规则

- 时间在库里是 `timestamptz`。没有时区的导入时间按北京时间解释。
- 指标快照表只允许插入。更新指标正文或删除快照会触发数据库错误。
- 飞书映射表 `feishu_record_links` 仍是空的。阶段 0 盘点见 `ROADMAP.md`。应用凭证存在 `integration_settings`，不把盘点 token 写进同步逻辑。本系统不修改飞书。
- 业务表不做无记录的物理删除。账号可以归档。

## 目录

- `prisma/schema.prisma`：PRD 第四章的业务表和运行表（阶段 2 无需新迁移）
- `lib/import/`：解析、校验、幂等写入
- `lib/stage2/`：收件箱协议、状态与门槛规则、素材登记
- `lib/llm/`：五条模型通道的配置、调用、错误分类与连通性体检（纯函数有单测）
- `app/(console)/{inbox,topics,assets,reviews}/`：阶段 2 页面
- `app/(console)/settings/llm/`：模型接入与连通性体检页
- `samples/history-import-sample.csv`：约 20 行的示例
- `app/api/extensions/`：内容收件箱已启用；飞书接口做凭证、逐关体检与只读导入；平台自动回收返回 501
- `lib/feishu/diagnostics.ts`：打通标准五关、权限码解析、体检分级（纯函数，有单测）
