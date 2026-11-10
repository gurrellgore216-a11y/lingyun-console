import assert from "node:assert/strict";
import test from "node:test";
import {
  canTransition,
  evaluateReview,
  intakeStatus,
  parseIntakePayload,
} from "../lib/stage2/status";

test("收件箱协议：合法提交与必填项", () => {
  const ok = parseIntakePayload({
    external_task_id: "wb-001",
    source_system: "workbuddy",
    title: "领导总让别人带话？别急着翻脸",
    script_text: "先别急着翻脸",
    asset_refs: ["D:/素材/封面.png"],
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.source_system, "workbuddy");
    assert.equal(ok.value.asset_refs.length, 1);
  }

  const missing = parseIntakePayload({ external_task_id: "wb-002", source_system: "workbuddy" });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.errors.join("；"), /title|content_id/);

  const badSource = parseIntakePayload({
    external_task_id: "wb-003",
    source_system: "douyin",
    title: "标题",
  });
  assert.equal(badSource.ok, false);

  const badDate = parseIntakePayload({
    external_task_id: "wb-004",
    source_system: "codex",
    content_id: "abc",
    created_at: "不是时间",
  });
  assert.equal(badDate.ok, false);

  const tooMany = parseIntakePayload({
    external_task_id: "wb-005",
    source_system: "manual",
    title: "标题",
    asset_refs: Array.from({ length: 51 }, (_, i) => `ref-${i}`),
  });
  assert.equal(tooMany.ok, false);
  if (!tooMany.ok) assert.match(tooMany.errors.join("；"), /50/);
});

test("没带账号就是待分配，系统不猜账号", () => {
  assert.equal(intakeStatus(), "inbox");
  assert.equal(intakeStatus("account-uuid"), "draft");
});

test("状态机：待分配不能直接变发布就绪", () => {
  assert.equal(canTransition("inbox", "draft"), true);
  assert.equal(canTransition("inbox", "ready"), false);
  assert.equal(canTransition("pending_review", "ready"), true);
  assert.equal(canTransition("pending_review", "draft"), true);
  assert.equal(canTransition("ready", "published"), true);
  assert.equal(canTransition("archived", "ready"), false);
});

test("评分门槛：达标才发布就绪", () => {
  const passed = evaluateReview({ decision: "approve", score: 90, threshold: 85, hasTarget: true });
  assert.equal(passed.passed, true);
  assert.equal(passed.contentStatus, "ready");
  assert.equal(passed.targetStatus, "ready");

  const blocked = evaluateReview({ decision: "approve", score: 84, threshold: 85, hasTarget: true });
  assert.equal(blocked.passed, false);
  assert.equal(blocked.result, "changes_requested");
  assert.equal(blocked.contentStatus, "draft");
  assert.equal(blocked.targetStatus, "planned");
  assert.match(blocked.reason, /低于/);

  const noAccount = evaluateReview({ decision: "approve", score: 100, threshold: 85, hasTarget: false });
  assert.equal(noAccount.passed, false);
  assert.match(noAccount.reason, /指派账号/);
});

test("评分门槛：否决、修改与非法分数", () => {
  const rejected = evaluateReview({ decision: "reject", score: 60, threshold: 85, hasTarget: true });
  assert.equal(rejected.result, "rejected");
  assert.equal(rejected.contentStatus, "rejected");

  const changes = evaluateReview({ decision: "request_changes", score: 95, threshold: 85, hasTarget: true });
  assert.equal(changes.result, "changes_requested");
  assert.equal(changes.contentStatus, "draft");

  const invalid = evaluateReview({ decision: "approve", score: Number.NaN, threshold: 85, hasTarget: true });
  assert.equal(invalid.passed, false);
  assert.match(invalid.reason, /0–100/);
});
