import Link from "next/link";
import { PageHeader } from "@/components/page-header";

export default function AboutPage() {
  return (
    <div>
      <PageHeader
        eyebrow="阶段说明"
        title="现在能用的，和先不做的"
        description="阶段 1 让工作台在没有自动采集器的情况下可以记账、导入和回看。后面的阶段只留了表和接口位置。"
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">这个版本已经做了</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
            <li>账号组和抖音、视频号、小红书账号</li>
            <li>内容、版本、发布分开存储</li>
            <li>导入：选定账号后上传文件，表头自动匹配并写入</li>
            <li>飞书：保存凭证、测试连接、只读列出可见的多维表格并导入</li>
            <li>重复导入不复制作品，坏行单独报告</li>
            <li>按账号和发布时间筛选</li>
            <li>手工追加指标快照，空值不是 0</li>
          </ul>
        </section>
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">还没做，也不会假装做了</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
            <li>不自动发布，不登录平台，不抓取</li>
            <li>不删除、不覆盖飞书已有表。双向同步和平台自动采集仍未做</li>
            <li>收件箱、审核流、AI 评分和爆款判定在后续阶段</li>
            <li>素材文件库和选题库只有数据表，没有操作界面</li>
          </ul>
          <p className="mt-3 text-sm">
            细节写在仓库的 <span className="font-medium">ROADMAP.md</span>。
          </p>
          <p className="mt-2 text-sm">
            <Link href="/import" className="text-primary hover:underline">
              去导入历史作品
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
