import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { metricIdempotencyKey, parseMetricCell, emptyMetricMap } from "../lib/metrics";

describe("指标空值", () => {
  it("留空和未提供是 null，0 是 0", () => {
    const blank = parseMetricCell("", "comment_count");
    const word = parseMetricCell("未提供", "comment_count");
    const zero = parseMetricCell("0", "like_count");
    assert.equal(blank.ok && blank.value, null);
    assert.equal(blank.ok && blank.availability, "missing");
    assert.equal(word.ok && word.value, null);
    assert.equal(zero.ok && zero.value, 0);
    assert.equal(zero.ok && zero.availability, "provided");
  });

  it("千分位和百分号可以读，坏数字不行", () => {
    const views = parseMetricCell("12,840", "view_count");
    const rate = parseMetricCell("32.4%", "completion_rate");
    const bad = parseMetricCell("很多", "view_count");
    assert.equal(views.ok && views.value, 12840);
    assert.equal(rate.ok && rate.value, 32.4);
    assert.equal(bad.ok, false);
  });

  it("相同快照的幂等键稳定，数值变化则键变化", () => {
    const metrics = emptyMetricMap();
    metrics.view_count = 10;
    metrics.like_count = 0;
    const asOf = new Date("2026-11-09T15:59:59.000Z");
    const first = metricIdempotencyKey("pub", "人工补录", asOf, metrics);
    const second = metricIdempotencyKey("pub", "人工补录", asOf, metrics);
    metrics.view_count = 11;
    const third = metricIdempotencyKey("pub", "人工补录", asOf, metrics);
    assert.equal(first, second);
    assert.notEqual(first, third);
  });
});
