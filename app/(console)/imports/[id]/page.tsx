import Link from "next/link";
import { notFound } from "next/navigation";
import { formatShanghai } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";

const ROW_LABEL: Record<string, string> = {
  ready: "待写入",
  invalid: "失败",
  duplicate: "重复",
  inserted: "已新建",
  metrics_appended: "已追加指标",
  failed: "写入出错",
};

const REASON_LABEL: Record<string, string> = {
  METRIC_TIME_MISSING: "缺数据统计日期",
  TITLE_MISSING: "缺标题或标题列未映射",
  PUBLISHED_AT_INVALID: "发布时间格式无法解析",
  ACCOUNT_UNKNOWN: "账号对不上",
  ACCOUNT_AMBIGUOUS: "账号匹配到多个",
  ACCOUNT_CONFLICT: "账号名称与平台 ID 不一致",
  GROUP_MISMATCH: "默认账号不属于所填账号组",
  PLATFORM_UNKNOWN: "平台无法识别",
  METRIC_INVALID: "指标不是有效数字",
  METRIC_OUT_OF_RANGE: "指标超出合理范围",
};

const REASON_HINT: Record<string, string> = {
  METRIC_TIME_MISSING: "填了播放/点赞等指标但没识别到统计日期：把「同步时间 / 实际发布时间 / 更新时间」映射为数据统计日期。",
  TITLE_MISSING: "映射标题列（发布标题、标题和标签、作品名等），空标题无法判重和入库。",
  PUBLISHED_AT_INVALID: "发布时间需为 YYYY-MM-DD 或 YYYY-MM-DD HH:mm，自然语言和点号日期暂不认。",
  ACCOUNT_UNKNOWN: "账号名称/平台 ID 在账号中心不存在，先建档再导入；选定账号导入时以所选账号为准。",
  ACCOUNT_AMBIGUOUS: "名称匹配到多个账号，补平台或平台账号 ID 以唯一确定。",
  METRIC_INVALID: "指标单元格混入文字或符号，只保留数字（千分位逗号可接受）。",
  METRIC_OUT_OF_RANGE: "如完播率需 0–100；小数比例（0.16）会自动按 16% 处理。",
  PLATFORM_UNKNOWN: "平台名认抖音、视频号、小红书三种。",
};

export default async function ImportDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const status = typeof query.status === "string" ? query.status : "";
  const batch = await prisma.importBatch.findUnique({ where: { id } });
  if (!batch) notFound();
  const [rows, reasonGroups] = await Promise.all([
    prisma.importRow.findMany({
      where: { batchId: id, ...(status ? { status } : {}) },
      orderBy: { rowNo: "asc" },
      take: 200,
    }),
    prisma.importRow.groupBy({
      by: ["errorCode"],
      where: { batchId: id, status: "invalid" },
      _count: { _all: true },
    }),
  ]);
  const reasons = reasonGroups
    .filter((group) => group.errorCode)
    .map((group) => ({ code: group.errorCode as string, count: group._count._all }))
    .sort((a, b) => b.count - a.count);

  return (
    <div>
      <PageHeader
        eyebrow="导入批次"
        title={batch.sourceFile}
        description={`${formatShanghai(batch.createdAt)} · 新建 ${batch.committedRows} · 重复 ${batch.duplicateRows} · 失败 ${batch.failedRows}`}
        action={
          <a href={`/api/imports/${batch.id}/errors`} className="text-sm text-primary hover:underline">
            下载失败行
          </a>
        }
      />
      <p className="mb-4 text-sm text-muted-foreground">
        文件指纹 {batch.fileSha256.slice(0, 12)}。修正失败行后重新上传整表即可，已入库的作品会被识别为重复。
      </p>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {["", "inserted", "duplicate", "metrics_appended", "invalid", "failed"].map((item) => (
          <Link
            key={item || "all"}
            href={item ? `/imports/${id}?status=${item}` : `/imports/${id}`}
            className={`rounded-full px-2 py-1 ${status === item ? "bg-primary text-primary-foreground" : "bg-secondary"}`}
          >
            {item ? ROW_LABEL[item] : "全部"}
          </Link>
        ))}
      </div>
      {reasons.length > 0 ? (
        <div className="mb-4 rounded-xl bg-secondary/50 p-3 ring-1 ring-foreground/10">
          <p className="mb-2 text-sm font-medium">失败原因分布（本批共 {batch.failedRows} 行失败）</p>
          <div className="space-y-1.5">
            {reasons.map((reason) => (
              <div key={reason.code} className="text-xs">
                <span className="font-medium">{REASON_LABEL[reason.code] ?? reason.code}</span>
                <span className="text-muted-foreground"> ×{reason.count}</span>
                {REASON_HINT[reason.code] ? (
                  <p className="text-muted-foreground">{REASON_HINT[reason.code]}</p>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="px-3 py-2">行</th>
              <th className="px-3 py-2">结果</th>
              <th className="px-3 py-2">说明</th>
              <th className="px-3 py-2">作品</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-border/70">
                <td className="px-3 py-2">{row.rowNo}</td>
                <td className="px-3 py-2">{ROW_LABEL[row.status] ?? row.status}</td>
                <td className="px-3 py-2 text-muted-foreground">{row.errorDetail || row.errorCode || "—"}</td>
                <td className="px-3 py-2">
                  {row.recordRef ? (
                    <Link href={`/publications/${row.recordRef}`} className="text-primary hover:underline">
                      打开
                    </Link>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="px-3 py-8 text-sm text-muted-foreground">没有这类行。</p> : null}
      </div>
    </div>
  );
}
