"use server";

import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { SESSION_COOKIE, sessionCookieOptions, signSession } from "@/lib/session-token";

export type LoginState = { ok: false; message: string } | null;

function safeNext(value: string): string {
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/login")) return "/";
  return value;
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(String(formData.get("next") ?? "/"));
  if (!username || !password) return { ok: false, message: "请填写账号和密码" };
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return { ok: false, message: "账号或密码不正确" };
  }
  const token = await signSession({
    id: user.id,
    username: user.username,
    displayName: user.displayName,
  });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, sessionCookieOptions());
  await writeAudit({
    actorId: user.id,
    action: "login",
    entityType: "user",
    entityId: user.id,
  });
  redirect(next);
}

export async function logoutAction() {
  const session = await getSession();
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  if (session) {
    await writeAudit({
      actorId: session.id,
      action: "logout",
      entityType: "user",
      entityId: session.id,
    });
  }
  redirect("/login");
}
