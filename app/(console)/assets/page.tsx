import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatShanghai } from "@/lib/dates";
import { ASSET_ROLE_LABEL } from "@/lib/platforms";
import { linkAssetAction, registerAssetRefAction, uploadAssetAction } from "@/lib/actions/stage2";
import { Notice, one } from "@/components/stage2-ui";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const ROLES = ["reference", "cover", "script", "footage", "audio", "other"] as const;

function formatBytes(value: bigint | null): string {
  if (value === null) return "—";
  const n = Number(value);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export default async function AssetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const [assets, contents] = await Promise.all([
    prisma.asset.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { _count: { select: { links: true } } },
    }),
    prisma.contentItem.findMany({
      where: { deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: { id: true, title: true, status: true },
    }),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="阶段 2 · 生产"
        title="素材中心"
        description="本机文件按 sha256 去重，单文件上限 8MB。外部链接只登记引用、不下载文件，也绝不把未授权的完整素材搬进来。素材可挂到内容或某一版文案上。"
      />
      <Notice ok={one(params.ok)} error={one(params.error)} />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">上传素材并绑定</h2>
          <form action={uploadAssetAction} className="mt-3 grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="asset-file">文件（图片 / 音视频 / 文档，≤8MB）</Label>
              <Input id="asset-file" name="file" type="file" required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="asset-role">素材角色</Label>
              <NativeSelect id="asset-role" name="role" defaultValue="reference">
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ASSET_ROLE_LABEL[role]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="asset-content">挂到内容（可选）</Label>
              <NativeSelect id="asset-content" name="contentId" defaultValue="">
                <option value="">先不绑定</option>
                {contents.map((content) => (
                  <option key={content.id} value={content.id}>
                    {content.title}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <Button type="submit">上传</Button>
          </form>
          <form action={registerAssetRefAction} className="mt-4 grid gap-2 border-t border-border pt-4">
            <Label htmlFor="asset-ref">登记外部引用（链接 / 路径，不下载）</Label>
            <Input id="asset-ref" name="ref" placeholder="https://... 或 D:/素材/..." required />
            <Button type="submit" variant="outline" size="sm">只登记引用</Button>
          </form>
        </section>
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">把已有素材挂到内容</h2>
          <form action={linkAssetAction} className="mt-3 grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="link-asset">素材</Label>
              <NativeSelect id="link-asset" name="assetId" required defaultValue="">
                <option value="" disabled>选择素材</option>
                {assets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.fileName}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="link-content">内容</Label>
              <NativeSelect id="link-content" name="contentId" required defaultValue="">
                <option value="" disabled>选择内容</option>
                {contents.map((content) => (
                  <option key={content.id} value={content.id}>
                    {content.title}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="link-role">角色</Label>
              <NativeSelect id="link-role" name="role" defaultValue="reference">
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ASSET_ROLE_LABEL[role]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <p className="text-xs text-muted-foreground">留空版本就挂到整条内容；要到内容详情页才能指定具体版本。</p>
            <Button type="submit">绑定</Button>
          </form>
        </section>
      </div>
      <section className="mt-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-medium">素材清单（最近 {assets.length} 条）</h2>
        {assets.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">还没有素材。</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">文件 / 引用</th>
                  <th className="px-3 py-2">来源</th>
                  <th className="px-3 py-2">大小</th>
                  <th className="px-3 py-2">指纹</th>
                  <th className="px-3 py-2">被引用</th>
                  <th className="px-3 py-2">登记时间</th>
                </tr>
              </thead>
              <tbody>
                {assets.map((asset) => (
                  <tr key={asset.id} className="border-b border-border/70">
                    <td className="max-w-xs truncate px-3 py-2" title={asset.storageKey}>
                      {asset.fileName}
                    </td>
                    <td className="px-3 py-2">
                      {asset.sourceType === "external_ref" ? "外部引用" : asset.sourceType === "intake" ? "提交接口" : "本机上传"}
                    </td>
                    <td className="px-3 py-2">{formatBytes(asset.sizeBytes)}</td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{asset.sha256?.slice(0, 8) ?? "—"}</td>
                    <td className="px-3 py-2">
                      {asset._count.links > 0 ? (
                        <Link href="/content" className="text-primary hover:underline">
                          {asset._count.links} 处
                        </Link>
                      ) : (
                        "0"
                      )}
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{formatShanghai(asset.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
