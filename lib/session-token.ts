import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "lingyun_session";

export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
};

function secretKey() {
  const value = process.env.AUTH_SECRET ?? "";
  if (value.length < 32) {
    throw new Error("AUTH_SECRET 缺失或短于 32 字符");
  }
  return new TextEncoder().encode(value);
}

export async function signSession(user: SessionUser): Promise<string> {
  return new SignJWT({
    username: user.username,
    displayName: user.displayName,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("14d")
    .sign(secretKey());
}

export async function readSessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (!payload.sub || typeof payload.username !== "string") return null;
    return {
      id: payload.sub,
      username: payload.username,
      displayName:
        typeof payload.displayName === "string" ? payload.displayName : payload.username,
    };
  } catch {
    return null;
  }
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
    secure: process.env.COOKIE_SECURE === "true",
  };
}
