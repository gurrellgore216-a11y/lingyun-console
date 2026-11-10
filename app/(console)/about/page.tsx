import Link from "next/link";
import { PageHeader } from "@/components/page-header";

export default function AboutPage() {
  return (
    <div>
      <PageHeader
        eyebrow="阶段说明"
        title="现在能用的，和先不做的"
        description="阶段 1 把账号、历史导入、作品和指标快照立起来；阶段 2 第一批把内容从提交到发布就绪的链路接通。飞书双向同步、平台自动采集和自动发布仍然不做。"
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">这个版本已经做了</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
            <li>账号组和抖音、视频号、小红书账号；内容、版本、发布分开存储</li>
            <li>导入：选定账号后上传文件，表头自动匹配，重复不复制、坏行单独报告</li>
            <li>按账号和发布时间筛选；手工追加指标快照，空值不是 0</li>
            <li>飞书：保存凭证、测试连接、只读列出可见 Base 并导入一张表</li>
            <li>收件箱统一提交接口：幂等、不填账号进待分配、不按文件名猜账号</li>
            <li>选题库、文案版本、素材中心（本机文件去重 / 外部引用只登记）</li>
            <li>人工终审 + 账号评分门槛拦截 + 发布就绪状态</li>
          </ul>
          <p className="mt-3 text-sm">
            提交协议见 <Link href="/inbox" className="text-primary hover:underline">收件箱</Link>，
            阶段边界写在仓库的 <span className="font-medium">ROADMAP.md</span>。
          </p>
        </section>
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">还没做，也不会假装做了</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
            <li>不自动发布、不登录平台、不抓取、不养号</li>
            <li>不删除或覆盖飞书已有表；飞书双向同步和平台官方数据回收未接通</li>
            <li>不让系统自动给内容打分；分数由人填，系统只按门槛拦截</li>
            <li>不把未授权的第三方视频或完整文案批量搬进来</li>
            <li>趋势、账号内排名、观察窗口对比、自动爆款分级仍在阶段 4</li>
          </ul>
          <p className="mt-3 text-sm leading-6">
            发布就绪只表示审核通过。真正发布仍由人到平台操作，工作台不会替你发帖。
          </p>
          <p className="mt-2 text-sm">
            <Link href="/import" className="text-primary hover:underline">去导入历史作品</Link>
          </p>
        </section>
      </div>
    </div>
  );
}
