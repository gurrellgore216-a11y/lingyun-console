import Link from "next/link";
import { notFound } from "next/navigation";
import { listAccountOptions } from "@/lib/accounts";
import { prisma } from "@/lib/db";
import { missingRequired, type FieldMapping } from "@/lib/import/fields";
import { completeImportAction } from "@/lib/actions/import";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { UploadForm } from "@/components/upload-form";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const batchId = one(params.batch);
  const error = one(params.error);
  const accounts = await listAccountOptions();

  if (!batchId) {
    return (
      <div>
        <PageHeader
          eyebrow="数据导入"
          title="选账号，上传，导入"
          description="先选定作品要进哪个账号，再上传 CSV 或 Excel。表头对得上就直接写入。重复作品不会复制，坏行单独列出。"
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <UploadForm accounts={accounts} error={error} />
          </section>
          <section className="rounded-xl bg-card p-4 text-sm leading-6 text-muted-foreground ring-1 ring-foreground/10">
            <h2 className="font-medium text-foreground">会自动认识的列</h2>
            <p className="mt-2">
              标题、发布时间、文案、作品链接、播放、点赞、评论、转发、收藏。飞书导出的「发布标题」「爱心赞」「日期」也会对上。
            </p>
            <p className="mt-3">
              行里如果写了别的账号名，仍然写入你选中的账号，并在导入记录里提示不一致。
            </p>
            <Link href="/imports" className="mt-3 inline-block text-primary hover:underline">
              查看已有导入记录
            </Link>
          </section>
        </div>
      </div>
    );
  }

  const batch = await prisma.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) notFound();
  if (batch.status === "committed" || batch.status === "partial") {
    return (
      <div>
        <PageHeader eyebrow="数据导入" title="这批已经写入" description={batch.sourceFile} />
        <Link href={`/imports/${batch.id}`} className="text-sm text-primary hover:underline">
          查看导入结果
        </Link>
      </div>
    );
  }

  const headers = Array.isArray(batch.headers) ? (batch.headers as string[]) : [];
  const stored =
    batch.mapping && typeof batch.mapping === "object" && !Array.isArray(batch.mapping)
      ? (batch.mapping as { fields?: FieldMapping })
      : {};
  const mapping = stored.fields ?? {};
  const missing = missingRequired(mapping);
  const account = accounts.find((item) => item.id === batch.accountId);

  return (
    <div>
      <PageHeader
        eyebrow="数据导入"
        title="还差必填列"
        description={`${batch.sourceFile} 已选定账号${account ? `「${account.groupName} · ${account.displayName}」` : ""}。只需要补系统没认出来的列。`}
      />
      {error ? <p className="mb-4 rounded-lg bg-[#f6e2d6] px-3 py-2 text-sm text-[#8c3018]">{error}</p> : null}
      <section className="max-w-xl rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <form action={completeImportAction} className="grid gap-3">
          <input type="hidden" name="batchId" value={batch.id} />
          {missing.map((field) => (
            <div key={field.key} className="grid gap-1.5">
              <Label htmlFor={`map-${field.key}`}>{field.label}</Label>
              <NativeSelect id={`map-${field.key}`} name={`map.${field.key}`} required defaultValue={mapping[field.key] ?? ""}>
                <option value="">选择文件中的列</option>
                {headers.map((header) => (
                  <option key={header} value={header}>
                    {header}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ))}
          <Button type="submit">继续导入</Button>
        </form>
      </section>
    </div>
  );
}
