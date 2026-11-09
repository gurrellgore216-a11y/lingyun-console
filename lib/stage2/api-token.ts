/**
 * 收件箱接口的机器身份凭证。
 * 这个文件只依赖 Web 标准与 process.env，proxy（Edge runtime）也要用，别引入 node:crypto。
 */

export function intakeTokenConfigured(): boolean {
  return Boolean(process.env.INTAKE_API_TOKEN?.trim());
}

/** 常数时间字符串比较，避免按字符短路泄漏长度外的信息。 */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function hasValidIntakeToken(request: { headers: Headers }): boolean {
  const expected = process.env.INTAKE_API_TOKEN?.trim();
  if (!expected) return false;
  const header = request.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return false;
  const token = header.slice(7).trim();
  return Boolean(token) && safeEqual(token, expected);
}
