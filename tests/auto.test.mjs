import test from "node:test";
import assert from "node:assert/strict";
import { dataset, demo } from "../src/data.js";
import { automate } from "../src/auto.js";
import { summarize, question } from "../src/smartSummary.js";
import { handle } from "../proxy/gateway.js";

test("示例数据运行六项分析并选择最高轮廓系数", () => {
  const r = automate(dataset(demo(), "demo"));
  assert.equal(r.runs.length, 6);
  assert.equal(r.scores.length, 5);
  const cluster = r.runs.find((a) => a.c.id === "cluster");
  assert.deepEqual(cluster.c.x, [3, 4, 5]);
  assert.equal(cluster.c.k, 2);
  assert.equal(
    cluster.result.metrics.轮廓系数,
    Math.max(...r.scores.map((s) => s[1])),
  );
  assert.equal(
    cluster.profiles.reduce((n, p) => n + p[1], 0),
    360,
  );
  assert.ok(r.runs.every((a) => !a.c.x.includes(0) && !a.c.x.includes(a.c.y)));
});
test("陌生表格排除标识、日期、常量和重复信息，不假定预测目标", () => {
  const rows = Array.from({ length: 45 }, (_, i) => [
    101 + i,
    20261201 + (i % 25),
    "a",
    i % 11,
    i % 7,
    2 * (i % 7),
    i < 30 ? null : i % 4,
    "k" + i,
  ]);
  const d = dataset([
    ["customer_id", "when", "c", "paid", "m", "duplicate", "sparse", "tag"],
    ...rows,
    rows[0],
  ]);
  const r = automate(d);
  assert.deepEqual(
    r.runs.map((a) => a.c.id),
    ["cluster"],
  );
  assert.deepEqual(r.runs[0].c.x, [3, 4]);
  assert.equal(r.quality.重复行, 1);
  assert.equal(r.quality.缺失单元格, 31);
  assert.equal(r.fields[1].kind, "日期");
  assert.match(r.fields[5].reason, /线性重复/);
  assert.equal(r.skipped.length, 5);
});
test("混合格式、复制目标和不可行的 K", () => {
  const d = dataset([
    ["x1", "x2", "target", "copied"],
    ...Array.from({ length: 60 }, (_, i) => [
      i === 1 ? null : i % 3,
      i === 2 ? "err" : i % 3 === 1 ? 7 : i % 3 === 0 ? 5 : 11,
      11 + i,
      i * 2 + 22,
    ]),
  ]);
  const r = automate(d);
  assert.equal(r.quality.类型异常, 1);
  assert.equal(r.quality.缺失单元格, 1);
  assert.equal(r.scores.filter((s) => s[1] !== null).length, 2);
  assert.deepEqual(r.runs.find((a) => a.c.id === "reg").c.x, [0, 1]);
  assert.equal(r.runs.find((a) => a.c.id === "cluster").result.n, 58);
});
test("纯文本及极小数据仍有质量报告", () => {
  for (const raw of [
    [["A"], ["z"]],
    [["备注"], ["a"], ["b"]],
    [
      ["ID", "日期"],
      [1, "2024-01-02"],
      [2, "2024-02-01"],
    ],
  ]) {
    const r = automate(dataset(raw));
    assert.equal(r.runs.length, 0);
    assert.equal(r.skipped.length, 6);
  }
});
test("宽表只发送限定的统计摘要，并通过真实课堂代理的输入检查和模拟上游", async () => {
  const d = dataset(
    demo().map((row, i) => [
      ...row,
      ...Array.from({ length: 192 }, (_, j) =>
        i ? "private-data" : "问".repeat(55) + j,
      ),
    ]),
    "private.csv",
  );
  const summary = summarize(d, automate(d), (id) => id);
  const body = JSON.stringify({ question, history: [], summary });
  assert.doesNotMatch(
    body,
    /private|U1001|普通会员|高级会员|自然搜索|广告投放/,
  );
  assert.ok(JSON.stringify(summary).length <= 5200);
  assert.ok(Buffer.byteLength(body) <= 24576);
  const code = "z".repeat(24);
  const request = new Request("https://example.org/ask", {
    method: "POST",
    body,
    headers: {
      Origin: "https://2134181285.github.io",
      Authorization: "Bearer " + code,
      "Content-Type": "application/json",
    },
  });
  const env = {
    OWNER_CODE: code,
    DEEPSEEK_API_KEY: "mock",
    QUOTA: { getByName: () => ({ take: () => ({ remaining: 19 }) }) },
  };
  const res = await handle(request, env, async () =>
    Response.json({ choices: [{ message: { content: "模拟回复" } }] }),
  );
  assert.equal(res.status, 200);
  assert.equal((await res.json()).answer, "模拟回复");
});
