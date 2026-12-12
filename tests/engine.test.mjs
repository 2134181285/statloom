import test from "node:test";
import assert from "node:assert/strict";
import { dataset, demo, parseFile, csv } from "../src/data.js";
import { analyze, classify } from "../src/engine.js";
const d = dataset(demo(), "demo");
const run = (id, y, x, more = {}, data = d) =>
  analyze(data, { id, y, x, k: 3, ratio: 0.2, neighbors: 5, ...more });
test("CSV 保留中文、逗号与编号并处理重复表头", () => {
  const a = parseFile(
    new TextEncoder().encode('姓名,名,名\n"张,三",01,1'),
    "a.csv",
  );
  assert.deepEqual(a.rows[0], ["张,三", "01", "1"]);
  assert.equal(a.cols[2].title, "名_2");
  assert.ok(csv([["a"], ["=1+1"]]).includes("'="));
});
test("分组和类型检查", () => {
  assert.throws(() => run("t", 2, [6]), /两/);
  assert.throws(() => run("reg", 6, [6]), /目标/);
  assert.throws(() => run("ols", 6, [0]), /不足/);
  assert.throws(() => run("cluster", -1, [3, 4], { k: 1 }), /K/);
  assert.throws(() => run("class", 0, [3]), /类别/);
  assert.throws(() => run("chi", 0, [2]), /分类/);
});
test("缺失与错误只按所选字段排除", () => {
  const rows = demo();
  rows[1][6] = null;
  rows[2][6] = "错误";
  rows[3][2] = null;
  const a = run("t", 1, [6], {}, dataset(rows, "test"));
  assert.deepEqual([a.n, a.missing, a.invalid], [358, 1, 1]);
});
test("手算 2×2 等频列联表", () => {
  const data = dataset(
    [
      ["a", "b"],
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ],
    "test",
  );
  assert.deepEqual(
    Object.values(run("chi", 0, [1], {}, data).metrics),
    [0, 1, 1, 0],
  );
});
test("常数、共线特征与非法 K", () => {
  const a = dataset(
    [
      ["x", "y", "z"],
      [1, 2, 1],
      [2, 4, 1],
      [3, 6, 1],
      [4, 8, 1],
    ],
    "test",
  );
  assert.throws(() => run("ols", 2, [0, 1], {}, a), /共线/);
  assert.throws(() => run("class", 7, [3], { neighbors: 0 }), /邻居/);
});
test("固定种子、分层划分与新样本预测", () => {
  const result = run("class", 7, [3, 4, 5]);
  assert.deepEqual(run("reg", 6, [3, 4]).table, run("reg", 6, [3, 4]).table);
  assert.equal(result.metrics["训练集"] + result.metrics["测试集"], 360);
  assert.ok(["是", "否"].includes(classify(result.model, [10, 45, 6])));
});
test("聚类标签与轮廓系数", () => {
  const a = run("cluster", -1, [3, 4, 5]);
  assert.equal(new Set(a.table.map((r) => r[1])).size, 3);
  assert.ok(Math.abs(a.metrics["轮廓系数"] - 0.321334763) < 1e-7);
});
