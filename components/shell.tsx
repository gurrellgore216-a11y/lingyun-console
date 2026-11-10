"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, Suspense, useState, type ReactNode } from "react";
import { logoutAction } from "@/lib/actions/auth";
import type { AccountOption } from "@/lib/accounts";
import { FilterBar } from "@/components/filter-bar";
import { Button } from "@/components/ui/button";

const NAV = [
  { href: "/", label: "运营总览", group: "" },
  { href: "/accounts", label: "账号中心", group: "" },
  { href: "/publications", label: "作品列表", group: "" },
  { href: "/import", label: "数据导入", group: "" },
  { href: "/imports", label: "导入记录", group: "" },
  { href: "/inbox", label: "收件箱", group: "阶段 2 · 生产与审核" },
  { href: "/topics", label: "选题库", group: "阶段 2 · 生产与审核" },
  { href: "/content", label: "内容档案", group: "阶段 2 · 生产与审核" },
  { href: "/assets", label: "素材中心", group: "阶段 2 · 生产与审核" },
  { href: "/reviews", label: "人工终审", group: "阶段 2 · 生产与审核" },
  { href: "/settings/llm", label: "模型接入", group: "其他" },
  { href: "/feishu", label: "飞书连接", group: "其他" },
  { href: "/audit", label: "审计日志", group: "其他" },
  { href: "/about", label: "阶段说明", group: "其他" },
];

function isActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const primary = NAV.filter((item) => !item.group);
  const groupNames = NAV.reduce<string[]>((acc, item) => {
    if (item.group && !acc.includes(item.group)) acc.push(item.group);
    return acc;
  }, []);

  const renderLink = (item: (typeof NAV)[number], index: number) => {
    const active = isActive(item.href, pathname);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        className={`rounded-lg px-3 py-2 text-sm ${
          active
            ? "bg-sidebar-accent text-sidebar-foreground"
            : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground"
        } ${index > 0 ? "mt-0.5" : ""}`}
      >
        {item.label}
      </Link>
    );
  };

  return (
    <nav className="flex flex-col gap-1">
      {primary.map((item, index) => renderLink(item, index))}
      {groupNames.map((group) => {
        const items = NAV.filter((item) => item.group === group);
        const touched = items.some((item) => isActive(item.href, pathname));
        const expanded = manual[group] ?? touched;
        return (
          <Fragment key={group}>
            <button
              type="button"
              onClick={() => setManual((state) => ({ ...state, [group]: !expanded }))}
              className="mt-4 flex items-center justify-between rounded-lg px-3 py-1.5 text-[11px] font-medium tracking-wide text-sidebar-foreground/55 hover:bg-sidebar-accent hover:text-sidebar-foreground"
            >
              <span>{group}</span>
              <span aria-hidden>{expanded ? "▾" : "▸"}</span>
            </button>
            {expanded ? items.map((item) => renderLink(item, 0)) : null}
          </Fragment>
        );
      })}
    </nav>
  );
}

export function Shell({
  userName,
  accounts,
  children,
}: {
  userName: string;
  accounts: AccountOption[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
        <div className="px-5 py-6">
          <p className="font-heading text-2xl">凌云</p>
          <p className="mt-1 text-xs text-sidebar-foreground/65">多账号内容运营总控台</p>
        </div>
        <div className="px-3">
          <NavLinks pathname={pathname} />
        </div>
        <div className="mt-auto border-t border-sidebar-border p-4">
          <p className="truncate text-sm">{userName}</p>
          <form action={logoutAction} className="mt-2">
            <Button type="submit" variant="outline" size="sm" className="w-full bg-transparent text-sidebar-foreground">
              退出登录
            </Button>
          </form>
        </div>
      </aside>
      {open ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <button className="absolute inset-0 bg-black/40" aria-label="关闭菜单" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col overflow-y-auto bg-sidebar p-4 text-sidebar-foreground">
            <p className="font-heading mb-4 text-2xl">凌云</p>
            <NavLinks pathname={pathname} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      ) : null}
      <div className="md:pl-60">
        <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 md:px-8">
            <Button type="button" variant="outline" size="sm" className="md:hidden" onClick={() => setOpen(true)}>
              菜单
            </Button>
            <div className="min-w-0">
              <p className="font-heading text-lg leading-none">凌云运营总控台</p>
              <p className="mt-1 text-xs text-muted-foreground">北京时间 UTC+8 · 作品按发布时间归档，不是入库时间</p>
            </div>
          </div>
          <Suspense fallback={<div className="h-14 border-t border-border" />}>
            <FilterBar accounts={accounts} />
          </Suspense>
        </header>
        <main className="px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
