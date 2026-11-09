import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { feishuValueToText } from "../lib/feishu/values";

describe("飞书字段值", () => {
  it("日期毫秒按北京时间写成文本，链接取 url", () => {
    const ms = new Date("2026-11-08T19:30:00+08:00").getTime();
    assert.equal(feishuValueToText(ms, "DateTime"), "2026-11-08 19:30");
    assert.equal(feishuValueToText({ link: "https://www.douyin.com/video/1", text: "打开" }, "Url"), "https://www.douyin.com/video/1");
    assert.equal(feishuValueToText([{ text: "先写代价" }], "Text"), "先写代价");
    assert.equal(feishuValueToText(null, "Number"), "");
  });
});