import test from "node:test";
import assert from "node:assert/strict";
import { demo, dataset, categoryKey } from "../src/data.js";
import { analyze } from "../src/engine.js";
import { automate, plan, suggested } from "../src/auto.js";
import { describe, matrix, preview } from "../src/lab.js";
const grades = dataset(
  [
    ["学生编号", "年龄", "学习时间", "成绩", "是否及格"],
    ...Array.from({ length: 60 }, (_, i) => [
      10001 + i,
      18 + (i % 13),
      100 + (i % 17),
      10 + ((i * 37) % 95),
      Number(10 + ((i * 37) % 95) >= 60),
    ]),
  ],
  "学生",
);
test("手动和自动选列共享规则，成绩与及格标签分开", () => {
  const p = plan(grades);
  assert.equal(suggested(p, "ols").y, 3);
  assert.equal(suggested(p, "class").y, 4);
  for (const run of automate(grades).runs) {
    const s = suggested(p, run.c.id);
    assert.deepEqual(s.x, run.c.x);
    assert.equal(s.y, run.c.y);
    assert.ok(!s.x.includes(0));
  }
});
test("数值分组合并可撤销，保留原始文本和前导零", () => {
  const d = dataset(
    [
      ["group", "value"],
      ["1", 21],
      ["1.0", 33],
      ["2", 50],
      ["2.00", 58],
    ],
    "g",
  );
  assert.equal(d.cols[0].unique, 2);
  assert.equal(categoryKey("01.0"), "01.0");
  const c = suggested(plan(d), "t");
  assert.equal(analyze(d, c).metrics.均值差, -27);
  assert.throws(() => analyze(d, { ...c, literal: true }), /4 个/);
  assert.equal(d.rows[1][0], "1.0");
  assert.equal(preview(d, { op: "normalize", i: 0 }).count, 2);
});
test("单例类别提醒，预览纠错前不修改原表", () => {
  const input = demo();
  input[1][7] = "填错";
  const d = dataset(input, "a");
  assert.deepEqual(plan(d).fields[7].rare, ["填错"]);
  const fix = preview(d, { op: "replace", i: 7, from: "填错", to: "否" });
  assert.equal(fix.count, 1);
  assert.equal(d.rows[0][7], "填错");
  assert.equal(fix.result.cols[7].unique, 2);
  assert.equal(automate(fix.result).runs.length, 6);
});
test("中位数填补、错型置空、删缺失和去重独立生效", () => {
  const d = dataset(
    [
      ["a", "b"],
      [1, 3],
      [2, 4],
      [3, 1],
      [3, 1],
      [null, 2],
      ["错", 0],
    ],
    "test",
  );
  const f = (op) => preview(d, { i: 0, op }).result;
  assert.equal(f("median").rows[4][0], 2.5);
  assert.equal(f("invalid").cols[0].missing, 2);
  assert.equal(f("drop").rows.length, 5);
  assert.equal(f("dedup").rows.length, 5);
  assert.throws(() => preview(d, { i: 1, op: "drop" }), /没有/);
});
test("样本标准差与线性插值四分位数", () => {
  const d = dataset([["数值"], [1], [2], [3], [4]], "a");
  assert.deepEqual(describe(d.cols[0]), [
    "数值",
    4,
    0,
    0,
    2.5,
    Math.sqrt(5 / 3),
    1,
    1.75,
    2.5,
    3.25,
    4,
  ]);
});
test("Pearson 成对排除，常量列不伪造相关性", () => {
  const d = dataset(
    [
      ["x", "y", "z"],
      [0, 2, 5],
      [1, 1, 5],
      [2, 0, 5],
      [3, null, 5],
    ],
    "c",
  );
  const m = matrix(d, [0, 1, 2]);
  assert.equal(m[0][1].n, 3);
  assert.ok(Math.abs(m[0][1].r + 1) < 1e-12);
  assert.equal(m[0][0].n, 4);
  assert.equal(m[2][2].r, null);
});
test("六个指定目的均只运行所选方法，分群继续比较多个 K", () => {
  const d = dataset(demo(), "demo");
  const p = plan(d);
  for (const id of ["t", "chi", "ols", "reg", "class", "cluster"]) {
    const a = automate(d, () => {}, suggested(p, id));
    assert.deepEqual(
      a.runs.map((z) => z.c.id),
      [id],
    );
    assert.equal(a.skipped.length, 0);
    if (id === "cluster") assert.equal(a.scores.length, 5);
  }
});
test("多个成绩候选允许指定目标与输入，编号不会默认纳入", () => {
  const d = dataset(
    [
      ["学号", "平时成绩", "期末成绩", "总成绩"],
      ...Array.from({ length: 55 }, (_, i) => [
        5000 + i,
        70 + (i % 22),
        63 + (i % 29),
        68 + (i % 24),
      ]),
    ],
    "a",
  );
  const c = suggested(plan(d), "ols");
  assert.equal(c.y, 3);
  const report = automate(d, () => {}, { ...c, x: [1, 2] });
  assert.equal(report.runs[0].result.target, "总成绩");
  assert.deepEqual(report.runs[0].result.names, ["平时成绩", "期末成绩"]);
});
