import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseDateTimeInput,
  rangeFromYmd,
  shanghaiYmd,
} from "../lib/dates";

describe("上海时区日期", () => {
  it("没有时区的时间按北京时间理解", () => {
    const date = parseDateTimeInput("2026-11-02 00:30");
    assert.ok(date);
    assert.equal(date.toISOString(), "2026-11-01T16:30:00.000Z");
    assert.equal(shanghaiYmd(date), "2026-11-02");
  });

  it("凌晨仍落在上海当天，而不是前一天", () => {
    const date = parseDateTimeInput("2026-11-08 02:15");
    assert.ok(date);
    const day = rangeFromYmd("2026-11-08", "2026-11-08");
    const previous = rangeFromYmd("2026-11-07", "2026-11-07");
    assert.ok(date >= day.gte && date < day.lt);
    assert.equal(date >= previous.gte && date < previous.lt, false);
  });

  it("带 Z 的时间按真实瞬间换算到北京日期", () => {
    const date = parseDateTimeInput("2026-11-07T16:30:00Z");
    assert.ok(date);
    assert.equal(shanghaiYmd(date), "2026-11-08");
  });

  it("拒绝不存在的日期", () => {
    assert.equal(parseDateTimeInput("2026-02-31"), null);
    assert.equal(parseDateTimeInput("下周"), null);
  });
});
