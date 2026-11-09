import type { ReactNode } from "react";
import { listAccountOptions } from "@/lib/accounts";
import { requireUser } from "@/lib/auth";
import { Shell } from "@/components/shell";

export const dynamic = "force-dynamic";

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const accounts = await listAccountOptions();
  return (
    <Shell userName={user.displayName} accounts={accounts}>
      {children}
    </Shell>
  );
}
