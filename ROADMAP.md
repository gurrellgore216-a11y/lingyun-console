# 路线图

当前仓库交付 PRD 第十章的阶段 1，以及阶段 2 的生产与审核第一批。PostgreSQL 仍是业务主库。飞书同步没有启用，`feishu_record_links` 保持空表，本系统不向飞书写入。

## 阶段 1（本次）

已交付：

- 账号组、平台账号、账号生产标准
- 内容、版本、发布记录分开
- CSV / Excel 导入向导和幂等写入
- 按账号与发布时间筛选的作品列表
- 总览数字可点进明细
- 手工追加指标快照，空值不是 0
- 单人登录和审计日志

## 阶段 2：生产和审核（第一批已交付）

已交付：

- 收件箱：`POST /api/extensions/content-intake` 已启用，按 `source_system + external_task_id` 幂等，写 `external_jobs` 和审计日志
- 选题库 `/topics`、文案版本 `/content/[id]`、素材中心 `/assets`（本机文件 sha256 去重、外部引用只登记不下载）
- 内容档案按状态筛选，收件箱指派账号，提交人工终审
- 人工终审台 `/reviews`、账号评分门槛执行、发布就绪状态
- 导航分组、总览的待分配 / 待终审 / 发布就绪数字

规则（写进领域层，不靠界面约定）：

- 外部工具只能打统一提交接口，不能直接写表；未填账号的内容进 `inbox` 待分配，不按文件名或标题猜账号
- 分数由人填，系统不自动打分；多个目标账号取最高 `score_threshold`，低于门槛强制退回，不进 `ready`
- 文案版本、审核历史、指标快照都只追加，不覆盖
- 发布就绪只表示审核通过，不产生发布记录，系统不自动发布

仍不做：AI 自动评分、自动派单、素材自动下载与搬运、发布自动化。模型通道虽已接通（见下节），阶段 A 只做连通性体检，总控台还不会自动生成正文。

用到的表：`assets`、`content_asset_links`、`content_targets`、`topic_ideas`、`reference_posts`、`reviews`、`external_jobs`。这些表在阶段 1 迁移里已经建好，本次没有新增迁移。`reference_posts`（对标作品）仍只留空表，没有采集入口。

提交协议类型见 `lib/extensions.ts` 的 `ContentIntakePayload`，实现见 `lib/stage2/`。

### 阶段 2 附加：内容生成模型接入（阶段 A 已交付）

`lib/llm/` 把 DeepSeek、本地 Ollama（原生）、OpenAI 兼容通用通道、Gemini 四条通道收成一套 `chat()` 接口；协议只有 OpenAI 兼容 `/chat/completions` 与 Ollama 原生 `/api/chat` 两种，四通道是四份 `.env` 配置而不是四套实现。页面 `/settings/llm` 与 `POST /api/llm/probe` 逐个真实调用，记录延迟、样例回复与 token；密钥只在 `.env`，不入库、不回显原文、不在界面填写。实测修复了推理模型「思考吃光 max_tokens 导致正文为空」的误判（DeepSeek 关思考、Ollama 原生 `think:false`、兼容层用非推理模型替身）。

**会员订阅 ≠ API 额度**：ChatGPT / Google AI 会员不提供可填进接口的 API key，工作台不做 CLI 子进程或 cookie 模拟。Gemini / OpenAI 要用就得单独申请 API key。

阶段 B 待做：搬 10 个 Skill 的提示词解析与缺小节补写、生成结果落 `draft` + `v1`、新增 `generation_runs`、本地 `bge-m3` 对标检索。仍要过 85 分人工终审，`publications` 不会自动产生。

## 阶段 3：飞书与平台数据

还没做：飞书双向同步、抖音 / 视频号 / 小红书官方数据回收。现在可以保存应用凭证、逐关体检连接状态、只读列出该应用看得到的 Base，并把其中一张表导入到选定账号。这不是双向同步，也不会改飞书。阶段 0 的只读盘点已经完成，不能当成同步已经接通。

连接体检（2026-11-10 修复）：以前只验证 tenant_access_token 就写 `connected`，导致「已连接」和飞书 `99991672 Access denied` 同屏。现在按 L0 凭证 / L1 令牌 / L2 云空间权限（能列 Base）/ L3 多维表格权限 + 资源授权（能列数据表）/ L4 记录可读五关实时探测。**飞书按接口分组授权：云空间权限生效后能看到 Base，但读数据表还需要另一组 bitable/base 权限**，中间态用 `table_scope_missing` / `record_scope_missing` 标出，页面只列当前这关缺的权限码。**打通 = L0–L3 全绿且 L4 能读记录，交付形式仍是一次手动的全量快照导入**，不是绿色角标，也不等于同步接通。

盘点来源：`uploads/feishu-inventory.md`（2026-11-09，Asia/Shanghai，只读 API）。本轮扫描 68 个 Base，其中 63 个可读、5 个无法访问；可读 Base 合计 288 张表，25 个 Base 做了字段级深盘。盘点没有改写、删除或覆盖任何飞书记录。表名到本系统的对应仍是推断，阶段 3 开工前要再读一次当前字段，不能把这份快照当成永久结构。

阶段 3 优先对照的种子 Base（以 app token 为准，不按重名合并）：

| Base | app token | 盘点时的规模 |
| --- | --- | --- |
| 狠人进化者 | `KFdRbLwjaavv3Rsina5cAzb4nrb` | 11 表，约 2005 条 |
| 狠人思维库·内容工厂 | `Hm4TbIPecarZUOsWQdYcyJLundg` | 8 表，约 646 条 |
| 阿塔AI内容需求雷达 V1.0 | `KFI6b39prauWPjsa2pNc8Ei9nxf` | 11 表，约 5214 条。同名还有一个空 Base `NTwebveqJaObZYsOJEnckDEWnah`（1 表、0 条），不能并成同一个目标 |
| 凌云工作台·内容闭环 | `SLmmbPMyeaEbxUsMf8NccYezn5e` | 7 表，约 373 条 |

这些 token 只写在路线图里，供以后做映射。它们没有写入 `feishu_record_links`，接口也不会拿它们去调用飞书。

已经留好的位置：

- 表：`feishu_record_links`、`sync_jobs`、`account_metrics`
- 接口：`POST /api/extensions/feishu` 已实现凭证保存、连接测试和只读列出 Base；`POST /api/extensions/platform-sync` 仍返回 501

禁止删除或覆盖飞书里已有的表。平台指标和审核历史不接受飞书回写。工作台数据库仍是主库，飞书只作为以后的协作副本。

平台自动同步未接通时，导入和手工补录仍然是正式路径。同步失败要能标记部分完成，不能宣称历史已经全部同步。

## 阶段 4：复盘和爆款判断

还没做：趋势、账号内排名、观察窗口对比、复盘记录、自动爆款分级。

原始指标和快照已经在 `publication_metrics`。自动分级必须等样本够用，并且继续区分未提供和 0。AI 结论要分开写事实、推断和建议，并链到具体作品。

## 明确不做

- 不自动发布
- 不自动登录、养号、点赞、评论或私信
- 不把未授权的第三方视频或完整文案批量搬进来
- 不做财务、客户或投放系统
