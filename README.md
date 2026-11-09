# 凌云多账号内容运营总控台

阶段 1：账号中心、历史导入、作品列表和手工指标快照。界面为中文，时间按北京时间（Asia/Shanghai，UTC+8）展示，数据库里存带时区的时间戳。

独立 Web 工作台，PostgreSQL 是业务主库。这个阶段不自动发布、不登录平台、不抓取，也不读写飞书。

## 为什么不用 NocoBase

PRD 建议先评估 NocoBase，避免重做表格和权限。阶段 1 真正卡住交付的不是表格，而是这几条必须写进领域层的规则：

- 导入要经过上传、映射、校验、预览、确认，坏行和成功行分开，一条失败不能把整表丢掉。
- 同一文件再导入一次不能复制作品；匹配靠平台作品 ID 或规范化链接，不能按标题模糊合并。
- 指标只追加。空着是「未提供」，不能写成 0。数据库触发器拒绝改写或删除快照。
- 作品列表按发布时间的北京时间自然日筛选，不是按创建时间或导入时间。

NocoBase 要先接插件、数据源和自定义动作，这些规则才会可靠。Next.js 和 Prisma 把规则放在导入与快照代码里，同时把 PRD 第四章的表都迁出来。后面的收件箱、飞书和平台同步只留了空表和返回 501 的接口，不需要推倒重来。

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

## 连接飞书

工作台可以保存飞书企业自建应用的 App ID / App Secret，并测试能否拿到访问令牌。连接成功后只读列出该应用看得到的多维表格，选一张表和一个账号即可导入。不会删除或覆盖飞书里的表，双向同步还没有做。

没有凭证时页面是「未连接」，不会显示成功。凭证可以写在 `.env` 的 `FEISHU_APP_ID` 和 `FEISHU_APP_SECRET`，也可以只在「飞书连接」页面填写。Secret 用 `FEISHU_SECRET_KEY`（没有则用 `AUTH_SECRET`）加密后存在 `integration_settings`，不进业务表。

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

这些是阶段 1 的测试，不是整份 V1.0 的最终闭环。审核、收件箱、飞书同步和自动评分不在本次范围内，见 `ROADMAP.md`。

## 数据规则

- 时间在库里是 `timestamptz`。没有时区的导入时间按北京时间解释。
- 指标快照表只允许插入。更新指标正文或删除快照会触发数据库错误。
- 飞书映射表 `feishu_record_links` 仍是空的。阶段 0 盘点见 `ROADMAP.md`。应用凭证存在 `integration_settings`，不把盘点 token 写进同步逻辑。本系统不修改飞书。
- 业务表不做无记录的物理删除。账号可以归档。

## 目录

- `prisma/schema.prisma`：PRD 第四章的业务表和运行表
- `lib/import/`：解析、校验、幂等写入
- `samples/history-import-sample.csv`：约 20 行的示例
- `app/api/extensions/`：阶段 2 和阶段 3 的占位接口，目前返回 501
