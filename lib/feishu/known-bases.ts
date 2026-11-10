import type { FeishuBase } from "@/lib/feishu/client";

/**
 * 已登记的业务 Base。
 *
 * 飞书的「云空间文件列表」只返回应用空间根目录下的文件：实测能列到 40 个，
 * 但几乎全是官方模板表；真正要用的「凌云工作台·内容闭环」不在其中，
 * 而直接按 app_token 打开却能列出 7 张业务表（应用已被加为协作者）。
 * 也就是说「列得到」和「读得到」是两回事，所以把业务库显式登记进来，
 * 让页面能直接选中，不必让用户翻 40 个模板表或手抄 token。
 */
export const REGISTERED_BASES: (FeishuBase & { note: string })[] = [
  {
    name: "凌云工作台·内容闭环（业务库）",
    appToken: "SLmmbPMyeaEbxUsMf8NccYezn5e",
    note: "01 素材 / 02 拆解 / 03 方法库 / 04 成稿 / 05 发布 / 06 对标账号 / 07 对标作品",
  },
];

/** 登记库置顶，再补上云空间列举结果；按 appToken 去重。 */
export function mergeRegisteredBases(bases: FeishuBase[]): FeishuBase[] {
  const merged = [
    ...REGISTERED_BASES.map(({ name, appToken }) => ({ name, appToken })),
    ...bases,
  ];
  const seen = new Set<string>();
  return merged.filter((base) => {
    if (seen.has(base.appToken)) return false;
    seen.add(base.appToken);
    return true;
  });
}

export function isRegisteredBase(appToken: string): boolean {
  return REGISTERED_BASES.some((base) => base.appToken === appToken);
}
