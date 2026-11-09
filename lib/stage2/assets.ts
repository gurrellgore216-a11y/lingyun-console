import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/db";

export const MAX_ASSET_BYTES = 8 * 1024 * 1024;

export const ALLOWED_ASSET_EXT = [
  ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg",
  ".mp4", ".mov", ".m4v", ".mp3", ".wav", ".m4a",
  ".pdf", ".txt", ".md", ".srt", ".csv", ".xlsx",
] as const;

export class AssetError extends Error {}

function assetDir(): string {
  return process.env.FILE_STORAGE_DIR || path.join(process.cwd(), "data", "uploads");
}

/** 上传素材到本机，按 sha256 去重。重复文件不会多占一份存储。 */
export async function saveAssetFile(input: {
  buffer: Buffer;
  filename: string;
  mimeType?: string | null;
  userId: string;
}) {
  if (input.buffer.length === 0) throw new AssetError("文件是空的");
  if (input.buffer.length > MAX_ASSET_BYTES) throw new AssetError("素材超过 8MB");
  const ext = path.extname(input.filename).toLowerCase();
  if (!(ALLOWED_ASSET_EXT as readonly string[]).includes(ext)) {
    throw new AssetError(`只支持 ${ALLOWED_ASSET_EXT.join("、")}`);
  }
  const sha256 = createHash("sha256").update(input.buffer).digest("hex");
  const existing = await prisma.asset.findFirst({ where: { sha256, sourceType: "upload" } });
  if (existing) return { asset: existing, duplicated: true };

  const storageKey = `${randomUUID()}${ext}`;
  const dir = assetDir();
  await mkdir(dir, { recursive: true });
  await writeFile(/*turbopackIgnore: true*/ path.join(dir, storageKey), input.buffer);
  const asset = await prisma.asset.create({
    data: {
      storageKey,
      fileName: input.filename.slice(0, 300),
      mimeType: input.mimeType?.slice(0, 200) || null,
      sizeBytes: BigInt(input.buffer.length),
      sha256,
      createdBy: input.userId,
      sourceType: "upload",
    },
  });
  return { asset, duplicated: false };
}

/** 只登记一个外部引用（本地链接、网盘路径、素材 URL），不下载文件。 */
export async function registerExternalAsset(ref: string, userId: string) {
  const clean = ref.trim().slice(0, 500);
  if (!clean) throw new AssetError("请填写素材引用");
  const sha256 = createHash("sha256").update(clean).digest("hex");
  const existing = await prisma.asset.findFirst({ where: { sha256, sourceType: "external_ref" } });
  if (existing) return { asset: existing, duplicated: true };
  const parts = clean.split(/[\\/]/).filter(Boolean);
  const asset = await prisma.asset.create({
    data: {
      storageKey: clean,
      fileName: (parts.at(-1) || clean).slice(0, 300),
      sha256,
      sourceType: "external_ref",
      createdBy: userId,
    },
  });
  return { asset, duplicated: false };
}

/** 素材挂到内容上；可以只挂内容，也可以精确到某一版。 */
export async function linkAssetToContent(input: {
  assetId: string;
  contentId: string;
  versionId?: string | null;
  role: string;
  userId: string;
}) {
  const [asset, content] = await Promise.all([
    prisma.asset.findUnique({ where: { id: input.assetId } }),
    prisma.contentItem.findFirst({ where: { id: input.contentId, deletedAt: null } }),
  ]);
  if (!asset) throw new AssetError("素材不存在");
  if (!content) throw new AssetError("内容不存在");
  if (input.versionId) {
    const version = await prisma.contentVersion.findFirst({
      where: { id: input.versionId, contentId: content.id },
    });
    if (!version) throw new AssetError("这个版本不属于该内容");
  }
  const duplicate = await prisma.contentAssetLink.findFirst({
    where: {
      contentId: content.id,
      assetId: asset.id,
      versionId: input.versionId ?? null,
      assetRole: input.role,
    },
  });
  if (duplicate) return { link: duplicate, duplicated: true };
  const link = await prisma.contentAssetLink.create({
    data: {
      contentId: content.id,
      versionId: input.versionId ?? null,
      assetId: asset.id,
      assetRole: input.role,
      createdBy: input.userId,
    },
  });
  return { link, duplicated: false };
}
