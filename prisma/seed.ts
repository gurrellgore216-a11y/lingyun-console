import { readFile } from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import type { Platform } from "@prisma/client";
import { prisma } from "../lib/db";
import { runImport } from "../lib/import/service";

const GROUPS: {
  name: string;
  category: string;
  description: string;
  accounts: {
    platform: Platform;
    platformUid: string;
    positioning: string;
    audience: string;
    pillars: string;
    tone: string;
    wordCount: string;
    profileUrl: string;
  }[];
}[] = [
  {
    name: "狠人思维库",
    category: "认知",
    description: "把判断写成下次还能用的句子",
    accounts: [
      {
        platform: "douyin",
        platformUid: "HR-DY-001",
        positioning: "给要做取舍的职场人，先写代价",
        audience: "25-40 岁、自己做决定的人",
        pillars: "决策、代价、反直觉",
        tone: "短句，先下判断",
        wordCount: "180-260",
        profileUrl: "https://www.douyin.com/user/hr-dy-001",
      },
      {
        platform: "wechat_channels",
        platformUid: "HR-SPH-001",
        positioning: "同一套判断，讲给视频号的观众",
        audience: "微信里会转发长观点的人",
        pillars: "决策、代价",
        tone: "比抖音多一句解释",
        wordCount: "220-320",
        profileUrl: "https://channels.weixin.qq.com/hr-sph-001",
      },
      {
        platform: "xiaohongshu",
        platformUid: "HR-XHS-001",
        positioning: "把判断收成可以收藏的清单",
        audience: "愿意收藏方法论的读者",
        pillars: "清单、提问",
        tone: "标题即问题",
        wordCount: "120-200",
        profileUrl: "https://www.xiaohongshu.com/user/hr-xhs-001",
      },
    ],
  },
  {
    name: "阿塔来了",
    category: "生活观点",
    description: "日常生活里的取舍",
    accounts: [
      {
        platform: "wechat_channels",
        platformUid: "AT-SPH-001",
        positioning: "用生活场景讲取舍",
        audience: "不想被日程填满的人",
        pillars: "节奏、关系",
        tone: "口语，少口号",
        wordCount: "160-240",
        profileUrl: "https://channels.weixin.qq.com/at-sph-001",
      },
      {
        platform: "douyin",
        platformUid: "AT-DY-001",
        positioning: "一条只改一句话的表达",
        audience: "刷到就会停一下的人",
        pillars: "评论、改写",
        tone: "像在回一条私信",
        wordCount: "80-160",
        profileUrl: "https://www.douyin.com/user/at-dy-001",
      },
      {
        platform: "xiaohongshu",
        platformUid: "AT-XHS-001",
        positioning: "把模糊的以后换成一个时间",
        audience: "喜欢具体建议的读者",
        pillars: "周末、拖延",
        tone: "平静，不催促",
        wordCount: "140-220",
        profileUrl: "https://www.xiaohongshu.com/user/at-xhs-001",
      },
    ],
  },
  {
    name: "城南食记",
    category: "美食",
    description: "城市早餐和深夜食堂",
    accounts: [
      {
        platform: "douyin",
        platformUid: "CN-DY-001",
        positioning: "讲后厨的时间，不讲滤镜",
        audience: "在意食物从哪来的人",
        pillars: "早餐、高汤、营业时间",
        tone: "具体，带钟点",
        wordCount: "100-180",
        profileUrl: "https://www.douyin.com/user/cn-dy-001",
      },
      {
        platform: "xiaohongshu",
        platformUid: "CN-XHS-001",
        positioning: "一碗东西怎么被做成的",
        audience: "会收藏食谱和店铺的人",
        pillars: "汤、工序",
        tone: "步骤清楚",
        wordCount: "150-260",
        profileUrl: "https://www.xiaohongshu.com/user/cn-xhs-001",
      },
    ],
  },
  {
    name: "凌晨电台",
    category: "夜间叙事",
    description: "夜里还醒着的人",
    accounts: [
      {
        platform: "wechat_channels",
        platformUid: "LC-SPH-001",
        positioning: "夜间城市观察",
        audience: "睡得晚、想听人说话的人",
        pillars: "城市、声音",
        tone: "轻，不鸡汤",
        wordCount: "120-200",
        profileUrl: "https://channels.weixin.qq.com/lc-sph-001",
      },
      {
        platform: "douyin",
        platformUid: "LC-DY-001",
        positioning: "把没说完的话留在夜里",
        audience: "零点前后还在刷的人",
        pillars: "独白",
        tone: "第一人称",
        wordCount: "80-150",
        profileUrl: "https://www.douyin.com/user/lc-dy-001",
      },
    ],
  },
];

async function main() {
  const username = process.env.AUTH_USERNAME || "operator";
  const password = process.env.AUTH_PASSWORD || "lingyun-demo";
  const displayName = process.env.AUTH_DISPLAY_NAME || "运营负责人";
  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.upsert({
    where: { username },
    update: { passwordHash, displayName },
    create: { username, passwordHash, displayName },
  });

  for (const groupSeed of GROUPS) {
    const existingGroup = await prisma.accountGroup.findFirst({
      where: { name: groupSeed.name, deletedAt: null },
    });
    const group =
      existingGroup ??
      (await prisma.accountGroup.create({
        data: {
          name: groupSeed.name,
          category: groupSeed.category,
          description: groupSeed.description,
          createdBy: user.id,
          sourceType: "system",
        },
      }));
    for (const accountSeed of groupSeed.accounts) {
      const existing = await prisma.platformAccount.findFirst({
        where: { platform: accountSeed.platform, platformUid: accountSeed.platformUid },
      });
      const profileData = {
        positioning: accountSeed.positioning,
        audience: { description: accountSeed.audience },
        contentRules: { pillars: accountSeed.pillars },
        writingRules: { tone: accountSeed.tone, wordCount: accountSeed.wordCount },
        scoreThreshold: 85,
        createdBy: user.id,
        sourceType: "system",
      };
      if (existing) {
        await prisma.accountProfile.upsert({
          where: { accountId: existing.id },
          update: profileData,
          create: { accountId: existing.id, ...profileData },
        });
        continue;
      }
      await prisma.platformAccount.create({
        data: {
          groupId: group.id,
          platform: accountSeed.platform,
          platformUid: accountSeed.platformUid,
          displayName: groupSeed.name,
          profileUrl: accountSeed.profileUrl,
          createdBy: user.id,
          sourceType: "system",
          profile: { create: profileData },
        },
      });
    }
  }

  const marker = await prisma.publication.findFirst({ where: { platformPostId: "DY-HR-1001" } });
  if (!marker) {
    const buffer = await readFile(path.join(process.cwd(), "samples", "history-import-sample.csv"));
    const result = await runImport({
      buffer,
      filename: "history-import-sample.csv",
      userId: user.id,
    });
    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: "seed",
        entityType: "import_batch",
        entityId: result.batchId,
        changedFields: result.summary,
      },
    });
    console.log("示例导入完成", result.summary);
  } else {
    console.log("示例作品已在库中，跳过重复导入");
  }

  const accounts = await prisma.platformAccount.count({ where: { deletedAt: null } });
  console.log(`种子完成：${accounts} 个平台账号，操作者 ${username}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
