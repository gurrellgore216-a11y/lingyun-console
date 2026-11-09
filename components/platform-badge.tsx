import { PLATFORM_LABEL, type PlatformCode } from "@/lib/platforms";

const TONE: Record<PlatformCode, string> = {
  douyin: "bg-[#1c1915] text-[#f6f1e8]",
  wechat_channels: "bg-[#1f6b4a] text-white",
  xiaohongshu: "bg-[#b64024] text-white",
};

export function PlatformBadge({ platform }: { platform: PlatformCode }) {
  return (
    <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${TONE[platform]}`}>
      {PLATFORM_LABEL[platform]}
    </span>
  );
}
