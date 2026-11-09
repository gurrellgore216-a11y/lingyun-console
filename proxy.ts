import { NextResponse, type NextRequest } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session-token";
import { hasValidIntakeToken } from "@/lib/stage2/api-token";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // 收件箱允许带机器令牌的外部工具直接进入，不需要浏览器会话。
  const machineIntake = pathname === "/api/extensions/content-intake" && hasValidIntakeToken(request);
  if (
    machineIntake ||
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname === "/api/health"
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const session = token ? await readSessionToken(token) : null;
  const isLogin = pathname === "/login";

  if (isLogin) {
    if (session) return NextResponse.redirect(new URL("/", request.url));
    return NextResponse.next();
  }

  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "未登录" }, { status: 401 });
    }
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
