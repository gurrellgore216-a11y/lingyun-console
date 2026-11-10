import { LoginForm } from "@/components/login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : "/";
  const showHint = process.env.DEMO_HINT === "true";
  return (
    <main className="grid min-h-screen md:grid-cols-2">
      <section className="flex flex-col justify-between bg-[#1a1714] px-8 py-10 text-[#f3efe6] md:px-12">
        <div>
          <p className="font-heading text-4xl">凌云</p>
          <p className="mt-3 max-w-sm text-sm leading-6 text-[#f3efe6]/75">
            多账号内容运营总控台。账号、作品和指标分开存放，历史导入不会把不同平台的数据混在一起。
          </p>
        </div>
        <p className="mt-10 text-xs text-[#f3efe6]/50">阶段 1 + 2 · 账号、导入、收件箱、审核与发布就绪</p>
      </section>
      <section className="flex items-center px-6 py-12 md:px-16">
        <div className="w-full max-w-sm">
          <h1 className="font-heading text-2xl">登录工作台</h1>
          <p className="mt-2 text-sm text-muted-foreground">当前是单人运营账号，登录后才能看数据和导入。</p>
          <LoginForm nextPath={next} />
          {showHint ? (
            <p className="mt-4 rounded-lg bg-secondary px-3 py-2 text-xs leading-5 text-muted-foreground">
              本地演示账号 {process.env.AUTH_USERNAME || "operator"}，密码见环境变量 AUTH_PASSWORD，默认
              lingyun-demo。正式使用前请改掉。
            </p>
          ) : null}
        </div>
      </section>
    </main>
  );
}
