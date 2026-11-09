import Link from "next/link";

export default function NotFound() {
  return (
    <div className="rounded-xl bg-card px-5 py-8 ring-1 ring-foreground/10">
      <h1 className="font-heading text-xl">没有这条记录</h1>
      <p className="mt-2 text-sm text-muted-foreground">它可能已被归档，或者链接里的 ID 不对。</p>
      <Link href="/" className="mt-4 inline-block text-sm text-primary hover:underline">
        返回总览
      </Link>
    </div>
  );
}
