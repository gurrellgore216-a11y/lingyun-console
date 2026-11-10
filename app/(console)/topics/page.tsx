import Link from "next/link";
import { prisma } from "@/lib/db";
import { formatShanghai } from "@/lib/dates";
import { createTopicAction, topicToDraftAction } from "@/lib/actions/stage2";
import { Notice, one } from "@/components/stage2-ui";
import { NativeSelect } from "@/components/native-select";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const TOPIC_STATUS: Record<string, string> = {
  open: "待用",
  in_progress: "已转草稿",
  used: "已用",
  closed: "已关闭",
};

export default async function TopicsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const [topics, groups] = await Promise.all([
    prisma.topicIdea.findMany({
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
      take: 50,
      include: { group: true, _count: { select: { contents: true } } },
    }),
    prisma.accountGroup.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" } }),
  ]);

  return (
    <div>
      <PageHeader
        eyebrow="阶段 2 · 生产"
        title="选题库"
        description="选题先记痛点、所属品牌和优先级；转成草稿后不会自动指派账号，避免按标题猜账号。"
      />
      <Notice ok={one(params.ok)} error={one(params.error)} />
      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 lg:col-span-2">
          <h2 className="font-medium">新建选题</h2>
          <form action={createTopicAction} className="mt-3 grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="topic-title">选题标题</Label>
              <Input id="topic-title" name="title" placeholder="例如：领导总让别人带话" required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="topic-pain">痛点 / 观众第一反应</Label>
              <Input id="topic-pain" name="painPoint" placeholder="例如：我是不是得罪领导了" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="topic-group">所属内容品牌</Label>
              <NativeSelect id="topic-group" name="groupId" defaultValue="">
                <option value="">暂不指定</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="topic-priority">优先级</Label>
              <Input id="topic-priority" name="priority" type="number" defaultValue="0" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="topic-source">来源备注</Label>
              <Input id="topic-source" name="sourceRef" placeholder="对标作品 / 评论 / 自己的想法" />
            </div>
            <Button type="submit">加入选题库</Button>
          </form>
        </section>
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 lg:col-span-3">
          <h2 className="font-medium">已有选题（{topics.length}）</h2>
          {topics.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">选题库还是空的。</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {topics.map((topic) => (
                <li key={topic.id} className="rounded-lg bg-background p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{topic.title}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {topic.group?.name ?? "未指定品牌"} · 优先级 {topic.priority} ·{" "}
                        {TOPIC_STATUS[topic.status] ?? topic.status} · 关联内容 {topic._count.contents} 条 ·{" "}
                        {formatShanghai(topic.createdAt)}
                      </p>
                      {topic.painPoint ? (
                        <p className="mt-1 text-xs text-muted-foreground">痛点：{topic.painPoint}</p>
                      ) : null}
                      {topic.sourceRef ? (
                        <p className="mt-1 text-xs text-muted-foreground">来源：{topic.sourceRef}</p>
                      ) : null}
                    </div>
                    <form action={topicToDraftAction}>
                      <input type="hidden" name="topicId" value={topic.id} />
                      <Button type="submit" size="sm" variant="outline">
                        转成草稿
                      </Button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            草稿在 <Link href="/content" className="text-primary hover:underline">内容档案</Link> 里追加文案版本，再送审。
          </p>
        </section>
      </div>
    </div>
  );
}
