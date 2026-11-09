import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export function storageDir(): string {
  return process.env.FILE_STORAGE_DIR || path.join(process.cwd(), "data", "uploads");
}

export async function saveImportFile(batchId: string, filename: string, buffer: Buffer) {
  const ext = path.extname(filename).toLowerCase();
  const safeExt = ext === ".csv" || ext === ".xlsx" || ext === ".txt" ? ext : "";
  const storageKey = `${batchId}${safeExt}`;
  if (!/^[a-zA-Z0-9._-]+$/.test(storageKey)) {
    throw new Error("文件名无法安全保存");
  }
  const dir = storageDir();
  await mkdir(dir, { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ path.join(dir, storageKey), buffer);
  return {
    storageKey,
    sha256: createHash("sha256").update(buffer).digest("hex"),
  };
}

export async function readImportFile(storageKey: string): Promise<Buffer> {
  if (!/^[a-zA-Z0-9._-]+$/.test(storageKey)) {
    throw new Error("存储键无效");
  }
  return readFile(/*turbopackIgnore: true*/ path.join(storageDir(), storageKey));
}
