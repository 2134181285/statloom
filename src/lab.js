import { categoryKey, numeric, dataset, empty } from "./data.js";
export function describe(c) {
  const a = [...c.nums].sort((a, b) => a - b),
    n = a.length;
  if (!n) return [c.title, 0, c.missing, c.invalid, ...Array(7).fill(null)];
  const q = (p) => {
    const h = (n - 1) * p,
      i = Math.floor(h);
    return a[i] + (a[Math.ceil(h)] - a[i]) * (h - i);
  };
  const avg = a.reduce((s, v) => s + v / n, 0);
  return [
    c.title,
    n,
    c.missing,
    c.invalid,
    avg,
    n > 1
      ? Math.sqrt(a.reduce((s, v) => s + (v - avg) ** 2, 0) / (n - 1))
      : null,
    a[0],
    q(0.25),
    q(0.5),
    q(0.75),
    a[n - 1],
  ];
}
export const statsHead = [
  "字段",
  "有效",
  "缺失",
  "格式异常",
  "均值",
  "样本标准差",
  "最小值",
  "Q1",
  "中位数",
  "Q3",
  "最大值",
];
export function matrix(d, ids) {
  const values = ids.map((i) =>
    d.rows.map((row) => (numeric(row[i]) ? +row[i] : NaN)),
  );
  return values.map((x) =>
    values.map((y) => {
      let n = 0,
        mx = 0,
        my = 0,
        xx = 0,
        yy = 0,
        xy = 0;
      for (let i = 0; i < x.length; i++) {
        const a = x[i],
          b = y[i];
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
        const dx = a - mx,
          dy = b - my;
        n++;
        mx += dx / n;
        my += dy / n;
        xx += dx * (a - mx);
        yy += dy * (b - my);
        xy += dx * (b - my);
      }
      const r = xy / Math.sqrt(xx) / Math.sqrt(yy);
      return {
        n,
        r:
          n >= 2 && xx > 0 && yy > 0 && Number.isFinite(r)
            ? Math.max(-1, Math.min(1, r))
            : null,
      };
    }),
  );
}
export const operations = {
  replace: "合并或更正类别",
  normalize: "统一数值类别格式",
  blank: "将指定值标为缺失",
  invalid: "将非数值标为缺失",
  median: "用中位数填补缺失",
  drop: "移除本列缺失行",
  dedup: "移除完全重复行",
};
export function preview(d, { i, op, from, to }) {
  const c = d.cols[i],
    med = op === "median" ? describe(c)[8] : null;
  if (op === "median" && !Number.isFinite(med))
    throw Error("本列没有可用的中位数。");
  if (op === "replace" && empty(to))
    throw Error("请填写有效的新类别。清空取值请使用标为缺失。");
  const seen = new Set(),
    rows = [],
    changes = [];
  let count = 0;
  d.rows.forEach((row, j) => {
    const v = row[i];
    let after = v,
      drop = false;
    if (op === "dedup") {
      const key = JSON.stringify(
        row.map((v) => (v == null ? null : String(v))),
      );
      drop = seen.has(key);
      seen.add(key);
    }
    if (op === "drop") drop = v === null;
    if (op === "median" && v === null) after = med;
    if (op === "invalid" && v !== null && !numeric(v)) after = null;
    if (op === "normalize" && v != null && String(v) !== categoryKey(v))
      after = categoryKey(v);
    if ((op === "replace" || op === "blank") && v != null && String(v) === from)
      after = op === "blank" ? null : to.trim();
    if (!drop && after === v) {
      rows.push(row);
      return;
    }
    count++;
    if (changes.length < 10)
      changes.push([
        j + 1,
        v ?? "（缺失）",
        drop ? "移除此行" : (after ?? "（缺失）"),
      ]);
    if (!drop) {
      const updated = row.slice();
      updated[i] = after;
      rows.push(updated);
    }
  });
  if (!rows.length) throw Error("该操作会清空数据，请调整规则。");
  if (!count) throw Error("没有记录需要修改。");
  const result = dataset(
    [d.cols.map((f) => f.title), ...rows],
    d.name,
    d.example,
  );
  if (result.rows.length !== rows.length)
    throw Error("该操作会产生全空行，请改用更正类别或明确移除行。");
  const step =
    (op === "dedup" ? "整表" : c.title) +
    " · " +
    operations[op] +
    " · " +
    count +
    " 条";
  result.steps = [...(d.steps || []), step];
  return { result, count, changes };
}
