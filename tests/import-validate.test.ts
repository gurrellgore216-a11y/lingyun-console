import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { missingRequired, suggestMapping } from "../lib/import/fields";
import { validateRows, type AccountRef } from "../lib/import/validate";

const accounts: AccountRef[] = [
  {
    id: "a-dy",
    platform: "douyin",
    platformUid: "HR-DY-001",
    displayName: "狠人思维库",
    groupName: "狠人思维库",
    groupId: "g1",
  },
  {
    id: "a-sph",
    platform: "wechat_channels",
    platformUid: "HR-SPH-001",
    displayName: "狠人思维库",
    groupName: "狠人思维库",
    groupId: "g1",
  },
  {
    id: "b-dy",
    platform: "douyin",
    platformUid: "AT-DY-001",
    displayName: "阿塔来了",
    groupName: "阿塔来了",
    groupId: "g2",
  },
];

const headers = ["平台", "账号名称", "平台账号ID", "标题", "发布时间", "平台作品ID", "播放量", "点赞", "评论", "数据统计日期"];
const mapping = suggestMapping(headers);

function row(rowNo: number, cells: Record<string, string>) {
  return { rowNo, cells };
}

describe("导入校验", () => {
  it("同名账号按平台分开，不会串号", () => {
    const result = validateRows({
      rows: [
        row(2, {
          平台: "抖音",
          账号名称: "狠人思维库",
          平台账号ID: "HR-DY-001",
          标题: "甲",
          发布时间: "2026-11-08 19:30",
          平台作品ID: "P1",
          播放量: "10",
          点赞: "0",
          评论: "",
          数据统计日期: "2026-11-09",
        }),
        row(3, {
          平台: "抖音",
          账号名称: "阿塔来了",
          平台账号ID: "AT-DY-001",
          标题: "乙",
          发布时间: "2026-11-08 18:00",
          平台作品ID: "P2",
          播放量: "",
          点赞: "",
          评论: "",
          数据统计日期: "",
        }),
      ],
      mapping,
      defaultAccountId: null,
      accounts,
      existingDedupeKeys: new Set(),
    });
    assert.equal(result[0].status, "ready");
    assert.equal(result[0].normalized?.accountId, "a-dy");
    assert.equal(result[0].normalized?.metrics?.like_count, 0);
    assert.equal(result[0].normalized?.metrics?.comment_count, null);
    assert.equal(result[1].status, "ready");
    assert.equal(result[1].normalized?.accountId, "b-dy");
    assert.equal(result[1].normalized?.metrics, null);
  });

  it("重名且没有平台时标成失败，不分配账号", () => {
    const result = validateRows({
      rows: [
        row(2, {
          平台: "",
          账号名称: "狠人思维库",
          平台账号ID: "",
          标题: "不能猜",
          发布时间: "2026-11-08 08:00",
          平台作品ID: "P9",
          播放量: "",
          点赞: "",
          评论: "",
          数据统计日期: "",
        }),
      ],
      mapping,
      defaultAccountId: null,
      accounts,
      existingDedupeKeys: new Set(),
    });
    assert.equal(result[0].status, "invalid");
    assert.equal(result[0].normalized, null);
    assert.equal(result[0].errors.some((issue) => issue.code === "ACCOUNT_AMBIGUOUS"), true);
  });

  it("同一作品 ID 第二次是重复，坏日期单独失败", () => {
    const base = {
      平台: "视频号",
      账号名称: "狠人思维库",
      平台账号ID: "HR-SPH-001",
      标题: "同一条",
      发布时间: "2026-11-04 12:30",
      平台作品ID: "SAME",
      播放量: "3",
      点赞: "",
      评论: "",
      数据统计日期: "2026-11-05",
    };
    const result = validateRows({
      rows: [
        row(2, base),
        row(3, { ...base }),
        row(4, { ...base, 平台作品ID: "OTHER", 发布时间: "下周", 标题: "坏日期" }),
      ],
      mapping,
      defaultAccountId: null,
      accounts,
      existingDedupeKeys: new Set(),
    });
    assert.deepEqual(
      result.map((item) => item.status),
      ["ready", "duplicate", "invalid"],
    );
    assert.equal(result[2].errors[0]?.code, "PUBLISHED_AT_INVALID");
  });

  it("飞书导出的中文表头能自动对上，不必手填每一列", () => {
    const mapping = suggestMapping([
      "发布标题",
      "发布文案1",
      "日期",
      "作品链接",
      "播放量",
      "爱心赞",
      "评论量",
      "转发",
      "收藏量",
      "完播率",
      "平均观看时长",
      "账号名",
    ]);
    assert.equal(mapping.title, "发布标题");
    assert.equal(mapping.body, "发布文案1");
    assert.equal(mapping.published_at, "日期");
    assert.equal(mapping.post_url, "作品链接");
    assert.equal(mapping.view_count, "播放量");
    assert.equal(mapping.like_count, "爱心赞");
    assert.equal(mapping.comment_count, "评论量");
    assert.equal(mapping.share_count, "转发");
    assert.equal(mapping.favorite_count, "收藏量");
    assert.equal(mapping.completion_rate, "完播率");
    assert.equal(mapping.watch_time, "平均观看时长");
    assert.equal(mapping.account_name, "账号名");
    assert.equal(missingRequired(mapping).length, 0);
  });

  it("选定账号后，行内另一个账号名只提示，仍然写入所选账号", () => {
    const headers = ["账号名称", "标题", "发布时间", "平台作品ID"];
    const result = validateRows({
      rows: [
        row(2, {
          账号名称: "阿塔来了",
          标题: "写进狠人思维库",
          发布时间: "2026-11-08 10:00",
          平台作品ID: "FORCE-1",
        }),
      ],
      mapping: suggestMapping(headers),
      defaultAccountId: "a-dy",
      accounts,
      existingDedupeKeys: new Set(),
      forceAccount: true,
    });
    assert.equal(result[0].status, "ready");
    assert.equal(result[0].normalized?.accountId, "a-dy");
    assert.match(result[0].notices.join(""), /不一致/);
  });

  it("缺统计日期时：默认严格拦截，开启回退则按发布时间生成快照日期", () => {
    const looseHeaders = ["平台", "账号名称", "平台账号ID", "标题", "发布时间", "播放量"];
    const looseMapping = suggestMapping(looseHeaders);
    const cells = {
      平台: "抖音",
      账号名称: "狠人思维库",
      平台账号ID: "HR-DY-001",
      标题: "统计日期回退用例",
      发布时间: "2026-11-08 10:00",
      播放量: "120",
    };
    const strict = validateRows({
      rows: [row(2, cells)],
      mapping: looseMapping,
      defaultAccountId: null,
      accounts,
      existingDedupeKeys: new Set(),
    });
    assert.equal(strict[0].status, "invalid");
    assert.ok(strict[0].errors.some((issue) => issue.code === "METRIC_TIME_MISSING"));

    const loose = validateRows({
      rows: [row(2, cells)],
      mapping: looseMapping,
      defaultAccountId: null,
      accounts,
      existingDedupeKeys: new Set(),
      fallbackMetricDateToPublished: true,
    });
    assert.equal(loose[0].status, "ready");
    assert.ok(loose[0].normalized?.metricAsOf);
    assert.match(loose[0].notices.join(""), /发布时间/);
  });
});
