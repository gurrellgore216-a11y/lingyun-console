import { formatShanghai } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { PageHeader } from "@/components/page-header";

const ACTION_LABEL: Record<string, string> = {
  login: "登录",
  logout: "退出",
  create_group: "新建账号组",
  create_account: "新建账号",
  update_account: "修改账号",
  register_publication: "登记发布",
  append_metric: "追加指标",
  append_metric_duplicate: "重复指标未写入",
  commit_import: "确认导入",
  seed: "写入演示数据",
};

export default async function AuditPage() {
  const logs = await prisma.auditLog.findMany({
    orderBy: { occurredAt: "desc" },
    take: 100,
  });
  const actors = await prisma.user.findMany({
    where: { id: { in: logs.map((log) => log.actorId).filter((id): id is string => Boolean(id)) } },
  });
  const names = new Map(actors.map((actor) => [actor.id, actor.displayName]));

  return (
    <div>
      <PageHeader
        eyebrow="审计日志"
        title="谁在什么时候改了数据"
        description="登录、账号变更、导入提交和指标追加会留在这里。指标快照本身不允许被改写。"
      />
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <table className="w-full text-left text-sm">
          <thead className="border-b text-muted-foreground">
            <tr>
              <th className="px-3 py-2">时间</th>
              <th className="px-3 py-2">操作者</th>
              <th className="px-3 py-2">动作</th>
              <th className="px-3 py-2">对象</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className="border-b border-border/70">
                <td className="px-3 py-2 whitespace-nowrap">{formatShanghai(log.occurredAt)}</td>
                <td className="px-3 py-2">{log.actorId ? names.get(log.actorId) || "操作者" : "系统"}</td>
                <td className="px-3 py-2">{ACTION_LABEL[log.action] ?? log.action}</td>
                <td className="px-3 py-2 text-muted-foreground">
                  {log.entityType}
                  {log.entityId ? ` · ${log.entityId.slice(0, 8)}` : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {logs.length === 0 ? <p className="px-3 py-8 text-sm text-muted-foreground">还没有操作记录。</p> : null}
      </div>
    </div>
  );
}
