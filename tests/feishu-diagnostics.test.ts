import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FEISHU_GATES,
  buildApplyUrl,
  buildChecks,
  classifyFeishuLevel,
  isScopeError,
  parseScopeError,
} from "../lib/feishu/diagnostics";
import { REGISTERED_BASES, isRegisteredBase, mergeRegisteredBases } from "../lib/feishu/known-bases";

const REAL_ERROR =
  "飞书返回 99991672：应用还没开通读取云空间 / 多维表格的 API 权限。Access denied. One of the following scopes is required: [drive:drive, drive:drive.readonly, space:document:retrieve]. 应用身份权限：[drive:drive, drive:drive.readonly, space:document:retrieve]，点击链接申请并开通任一权限即可：https://open.feishu.cn/app/cli_aa50644552f95c10/auth?q=drive:drive,drive:drive.readonly,space:document:retrieve&op_from=openapi&token_type=tenant。请在开放平台开通「查看多维表格」和「查看云空间文件」，并把应用加为 Base 的协作者。";

describe("飞书权限报错解析", () => {
  it("从 99991672 原文里抠出缺失权限码和一键申请链接", () => {
    const advice = parseScopeError(REAL_ERROR);
    assert.deepEqual(advice.scopes, ["drive:drive", "drive:drive.readonly", "space:document:retrieve"]);
    assert.ok(advice.applyUrl?.startsWith("https://open.feishu.cn/app/cli_aa50644552f95c10/auth?"));
    assert.ok(advice.applyUrl?.includes("token_type=tenant"));
    assert.ok(!advice.applyUrl?.includes("。"), "中文句号不能被吞进 URL");
  });

  it("普通报错不产生权限码或链接", () => {
    assert.deepEqual(parseScopeError("飞书接口失败（500）：timeout"), { scopes: [], applyUrl: null });
  });

  it("新旧两种 drive 只读权限码写法都能解析", () => {
    const modern = parseScopeError(
      "Access denied. One of the following scopes is required: [drive:drive, drive:drive:readonly, space:document:retrieve].",
    );
    assert.deepEqual(modern.scopes, ["drive:drive", "drive:drive:readonly", "space:document:retrieve"]);
  });

  it("飞书没给链接时按 appId 拼一个", () => {
    const url = buildApplyUrl("cli_test", ["bitable:app:readonly", "drive:drive.readonly"]);
    assert.equal(
      url,
      "https://open.feishu.cn/app/cli_test/auth?q=bitable%3Aapp%3Areadonly%2Cdrive%3Adrive.readonly&op_from=openapi&token_type=tenant",
    );
  });

  it("只有 99991672 / Access denied 才算权限不足", () => {
    assert.equal(isScopeError({ code: 99991672, message: "x" }), true);
    assert.equal(isScopeError(new Error("Access denied. One of the following scopes is required")), true);
    assert.equal(isScopeError(new Error("飞书凭证无效：app_secret 错误")), false);
  });
});

describe("飞书连接体检分级", () => {
  it("凭证有效但缺权限不再被算作 connected", () => {
    assert.equal(
      classifyFeishuLevel({ configured: true, tokenOk: true, scopeError: true, basesCount: 0 }),
      "scope_missing",
    );
  });

  it("权限有了但看不到 Base，是资源没授权，不是权限没开通", () => {
    assert.equal(classifyFeishuLevel({ configured: true, tokenOk: true, basesCount: 0 }), "no_bases");
  });

  it("能列 Base 但没验列数据表，不算打通（防呆）", () => {
    assert.equal(classifyFeishuLevel({ configured: true, tokenOk: true, basesCount: 40 }), "error");
  });

  it("能列 Base + 能列数据表才算打通", () => {
    assert.equal(
      classifyFeishuLevel({ configured: true, tokenOk: true, basesCount: 40, tablesCount: 6 }),
      "connected",
    );
  });

  it("云空间权限生效但多维表格权限没开，单独归为 table_scope_missing", () => {
    assert.equal(
      classifyFeishuLevel({ configured: true, tokenOk: true, basesCount: 40, tableScopeError: true, tablesCount: null }),
      "table_scope_missing",
    );
    const checks = buildChecks("table_scope_missing", { detail: "缺 bitable:app:readonly", basesCount: 40 });
    assert.deepEqual(checks.map((check) => check.state), ["pass", "pass", "pass", "fail", "skip"]);
    assert.ok(checks[2].detail.includes("40 个 Base"), "要保留已看到 Base 的进展信息");
  });

  it("读记录权限缺失、Base 里没表各自归位", () => {
    assert.equal(
      classifyFeishuLevel({ configured: true, tokenOk: true, basesCount: 40, tablesCount: 6, recordScopeError: true }),
      "record_scope_missing",
    );
    assert.equal(
      classifyFeishuLevel({ configured: true, tokenOk: true, basesCount: 40, tablesCount: 0 }),
      "no_tables",
    );
  });

  it("没凭证 / 凭证错 / 其它异常各自归位", () => {
    assert.equal(classifyFeishuLevel({ configured: false, tokenOk: false }), "unconfigured");
    assert.equal(classifyFeishuLevel({ configured: true, tokenOk: false }), "invalid_credentials");
    assert.equal(
      classifyFeishuLevel({ configured: true, tokenOk: true, otherError: true, basesCount: 0 }),
      "error",
    );
  });

  it("五关状态：scope_missing 只让 L2 失败，L3/L4 不检测", () => {
    const checks = buildChecks("scope_missing", { detail: "缺权限" });
    assert.equal(checks.length, FEISHU_GATES.length);
    assert.deepEqual(
      checks.map((check) => check.state),
      ["pass", "pass", "fail", "skip", "skip"],
    );
    assert.equal(checks[2].detail, "缺权限");
  });

  it("no_bases 时 L3 给出「加协作者」的指引而不是权限指引", () => {
    const checks = buildChecks("no_bases");
    assert.equal(checks[3].state, "fail");
    assert.ok(checks[3].detail.includes("协作者"));
  });

  it("connected 时 L4 只有跑完整体检才算通过", () => {
    assert.equal(buildChecks("connected", { basesCount: 2 })[4].state, "skip");
    assert.equal(buildChecks("connected", { basesCount: 2, deep: true, tableCount: 5 })[4].state, "pass");
  });
});

describe("已登记的业务 Base", () => {
  it("云空间列不到业务库时仍能在页面选到", () => {
    const merged = mergeRegisteredBases([]);
    assert.equal(merged.length, REGISTERED_BASES.length);
    assert.equal(isRegisteredBase(REGISTERED_BASES[0].appToken), true);
    assert.equal(isRegisteredBase("bas_unknown"), false);
  });

  it("业务库置顶，且与云空间列举结果按 appToken 去重", () => {
    const merged = mergeRegisteredBases([
      { appToken: "bas_template", name: "模板表" },
      { appToken: REGISTERED_BASES[0].appToken, name: "飞书列出来的同名库" },
    ]);
    assert.equal(merged[0].appToken, REGISTERED_BASES[0].appToken);
    assert.equal(merged.length, 2, "同名 appToken 不能出现两次");
    assert.equal(merged.filter((base) => base.appToken === REGISTERED_BASES[0].appToken).length, 1);
  });
});
