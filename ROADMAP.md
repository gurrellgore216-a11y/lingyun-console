# 路线图

当前仓库只交付 PRD 第十章的阶段 1。PostgreSQL 仍是业务主库。飞书同步没有启用，`feishu_record_links` 保持空表，本系统不向飞书写入。

## 阶段 1（本次）

已交付：

- 账号组、平台账号、账号生产标准
- 内容、版本、发布记录分开
- CSV / Excel 导入向导和幂等写入
- 按账号与发布时间筛选的作品列表
- 总览数字可点进明细
- 手工追加指标快照，空值不是 0
- 单人登录和审计日志

## 阶段 2：生产和审核

还没做：素材中心、收件箱、选题库、文案库、评分门槛执行、人工终审、发布就绪状态。

已经留好的位置：

- 表：`assets`、`content_asset_links`、`content_targets`、`topic_ideas`、`reference_posts`、`reviews`、`external_jobs`
- 提交协议类型：`lib/extensions.ts` 的 `ContentIntakePayload`
- 接口：`POST /api/extensions/content-intake` 返回 501
- 账号上的 `score_threshold` 已保存，默认 85，但不会自动打分或拦截

阶段 2 开始时，外部工具只能打这个接口，不能直接写表。未填账号的内容进待分配，不能按文件名猜账号。

## 阶段 3：飞书与平台数据

还没做：飞书双向同步、抖音 / 视频号 / 小红书官方数据回收。现在可以保存应用凭证、测试连接、只读列出该应用看得到的 Base，并把其中一张表导入到选定账号。这不是双向同步，也不会改飞书。阶段 0 的只读盘点已经完成，不能当成同步已经接通。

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
- 接口：`POST /api/extensions/feishu`、`POST /api/extensions/platform-sync` 返回 501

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
