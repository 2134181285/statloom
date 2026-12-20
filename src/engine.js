import js from "jstat";
import { Matrix, SVD } from "ml-matrix";
import { numeric, random, categoryKey } from "./data.js";
const j = js.jStat;
export const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const variance = (a) => {
  const m = mean(a);
  return a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1);
};
const assert = (ok, msg) => {
  if (!ok) throw Error(msg);
};
const prob = (t, df) => j.ibeta(df / (df + t * t), df / 2, 0.5);
const fmt = (n) =>
  n !== 0 && Math.abs(n) < 0.001 ? n.toExponential(2) : Number(n.toFixed(3));
function gammaQ(a, x) {
  if (x < a + 1) return Math.max(0, 1 - j.lowRegGamma(a, x));
  let b = x + 1 - a,
    c = 1e300,
    d = 1 / b,
    h = d;
  for (let i = 1; i < 10000; i++) {
    let an = i * (a - i);
    b += 2;
    d = 1 / (b + an * d || 1e-300);
    c = b + an / c || 1e-300;
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - j.gammaln(a)) * h;
}
const inference = (p, what) =>
  "在 5% 显著性水平下，" +
  (p < 0.05 ? "有统计证据支持" : "尚无充分统计证据支持") +
  what +
  "。";
const unique = (a) => [...new Set(a)];
function ttest(r, pooled) {
  const groups = unique(r.map((d) => d.y));
  assert(
    groups.length === 2,
    "分组字段需要恰好两个有效类别，当前有 " + groups.length + " 个。",
  );
  const [a, b] = groups.map((g) =>
    r.filter((d) => d.y === g).map((d) => d.x[0]),
  );
  const n = a.length,
    m = b.length;
  assert(Math.min(n, m) >= 2, "每组至少需要两条有效记录。");
  const v = variance(a),
    w = variance(b),
    diff = mean(a) - mean(b);
  const se = Math.sqrt(
    pooled
      ? (((n - 1) * v + (m - 1) * w) / (n + m - 2)) * (1 / n + 1 / m)
      : v / n + w / m,
  );
  assert(se > 0, "两组数据均无波动，无法进行 t 检验。");
  const df = pooled
    ? n + m - 2
    : (v / n + w / m) ** 2 / ((v / n) ** 2 / (n - 1) + (w / m) ** 2 / (m - 1));
  const t = diff / se,
    p = prob(t, df);
  return {
    metrics: { "t 统计量": t, "p 值": p, 均值差: diff, 自由度: df },
    note:
      (pooled ? "Student 等方差双侧检验。" : "Welch 双侧检验。") +
      groups[0] +
      " 组均值减去 " +
      groups[1] +
      " 组均值为 " +
      fmt(diff) +
      "。" +
      inference(p, "两组总体均值存在差异"),
    header: ["组别", "样本数", "均值", "标准差"],
    table: [a, b].map((s, i) => [
      groups[i],
      s.length,
      mean(s),
      Math.sqrt(variance(s)),
    ]),
    chart: {
      type: "bar",
      labels: groups,
      values: [mean(a), mean(b)],
      title: "分组均值",
    },
  };
}
function chi(r) {
  const a = unique(r.map((d) => d.y)),
    b = unique(r.map((d) => d.x[0]));
  assert(
    Math.min(a.length, b.length) > 1 && Math.max(a.length, b.length) <= 60,
    "请选取两个分类变量，每列需要 2 至 60 个有效类别。",
  );
  const obs = a.map(() => b.map(() => 0)),
    row = a.map(() => 0),
    col = b.map(() => 0);
  for (let d of r) {
    let i = a.indexOf(d.y),
      k = b.indexOf(d.x[0]);
    obs[i][k]++;
    row[i]++;
    col[k]++;
  }
  let stat = 0,
    small = 0;
  obs.forEach((z, i) =>
    z.forEach((v, k) => {
      let e = (row[i] * col[k]) / r.length;
      stat += (v - e) ** 2 / e;
      if (e < 5) small++;
    }),
  );
  let df = (a.length - 1) * (b.length - 1),
    p = gammaQ(df / 2, stat / 2);
  return {
    metrics: {
      "χ² 统计量": stat,
      "p 值": p,
      自由度: df,
      "Cramér V": Math.sqrt(
        stat / (r.length * (Math.min(a.length, b.length) - 1)),
      ),
    },
    note:
      inference(p, "两个分类变量存在关联") +
      (small
        ? "其中 " + small + " 格期望频数低于 5，近似结果需谨慎解读。"
        : "") +
      "采用 Pearson 检验，未做连续性校正。",
    header: ["列联频数表", ...b, "合计"],
    table: [
      ...obs.map((z, i) => [a[i], ...z, row[i]]),
      ["合计", ...col, r.length],
    ],
    chart: {
      type: "stack",
      labels: a,
      series: b.map((name, i) => ({ name, data: obs.map((z) => z[i]) })),
      title: "各类别频数",
    },
  };
}
function fit(train) {
  const n = train.length,
    k = train[0].x.length + 1;
  assert(n > k, "有效训练样本数必须大于特征数加一。");
  const X = new Matrix(train.map((d) => [1, ...d.x])),
    y = train.map((d) => d.y);
  const svd = new SVD(X);
  assert(
    svd.rank === k && svd.condition < 1e12,
    "特征存在共线性、常数列或量级差距过大，请调整变量。",
  );
  const inverse = svd.inverse(),
    beta = inverse.mmul(Matrix.columnVector(y)).to1DArray();
  const predict = (x) => x.reduce((s, v, i) => s + v * beta[i + 1], beta[0]);
  return { beta, predict, inverse };
}
function ols(r, names) {
  const { beta, predict, inverse } = fit(r);
  const y = r.map((d) => d.y),
    sst = variance(y) * (r.length - 1),
    df = r.length - beta.length;
  assert(sst > 0, "目标变量为常数，无法评估回归。");
  const errors = r.map((d) => d.y - predict(d.x)),
    sse = errors.reduce((s, x) => s + x * x, 0);
  const cov = inverse.mmul(inverse.transpose()).mul(sse / df);
  const table = beta.map((b, i) => {
    const se = Math.sqrt(cov.get(i, i));
    return [i ? names[i - 1] : "截距", b, se, se ? prob(b / se, df) : null];
  });
  const sig = table.slice(1).filter((row) => row[3] != null && row[3] < 0.05);
  return {
    metrics: {
      "R²": 1 - sse / sst,
      "调整 R²": 1 - ((sse / sst) * (r.length - 1)) / df,
      残差自由度: df,
    },
    header: ["变量", "回归系数", "标准误", "p 值"],
    table,
    note:
      "模型解释了样本中约 " +
      fmt(100 * (1 - sse / sst)) +
      "% 的目标变异。控制其余变量后，" +
      (sig.length
        ? sig
            .map((z) => z[0] + (z[1] > 0 ? "（正向）" : "（负向）"))
            .join("、") + " 的系数显著（p < 0.05）。"
        : "没有显著的特征系数（α = 0.05）。") +
      "相关关系不能直接推断因果。" +
      (sse / sst < 1e-20 ? "拟合近乎完美，标准误和显著性可能不可靠。" : ""),
    chart: {
      type: "scatter",
      title: "残差分布",
      axis: ["拟合值", "残差"],
      data: r.map((d, i) => [predict(d.x), errors[i]]),
    },
  };
}
function split(r, ratio, cls) {
  const rng = random(),
    train = [],
    test = [];
  const groups = cls ? unique(r.map((d) => d.y)) : [null];
  if (cls)
    assert(
      groups.length >= 2 && groups.length <= 30,
      "分类目标需要 2 至 30 个类别。",
    );
  for (let g of groups) {
    const a = r.filter((d) => !cls || d.y === g);
    assert(a.length >= 2, "类别「" + g + "」只有一个样本，无法分层抽样。");
    for (let i = a.length - 1; i > 0; i--) {
      let k = Math.floor(rng() * (i + 1));
      [a[k], a[i]] = [a[i], a[k]];
    }
    test.push(
      ...a.splice(0, Math.min(a.length - 1, Math.ceil(a.length * ratio))),
    );
    train.push(...a);
  }
  return { train, test, groups };
}
function scaler(data) {
  const cols = data[0].x.map((_, i) => data.map((d) => d.x[i]));
  const mu = cols.map(mean),
    sd = cols.map((a) => Math.sqrt(variance(a)) || 1);
  return { mu, sd };
}
const scale = (x, s) => x.map((v, i) => (v - s.mu[i]) / s.sd[i]);
const dist = (a, b) => a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0);
export function classify(model, x) {
  const z = scale(x, model);
  const near = model.points
    .map((p, i) => [dist(z, p), i])
    .sort((a, b) => a[0] - b[0])
    .slice(0, model.k);
  const votes = new Map();
  for (const [, i] of near) {
    const label = model.labels[i];
    votes.set(label, (votes.get(label) || 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1])[0][0];
}
function prediction(r, c) {
  const cls = c.id === "class",
    { train, test, groups } = split(r, c.ratio, cls);
  const sizes = { 训练集: train.length, 测试集: test.length };
  if (!cls) {
    const { predict } = fit(train),
      table = test.map((d) => [d.i, d.y, predict(d.x), d.y - predict(d.x)]);
    const e = table.map((a) => a[3]);
    const mae = mean(e.map(Math.abs)),
      rmse = Math.sqrt(mean(e.map((x) => x * x)));
    return {
      metrics: { MAE: mae, RMSE: rmse, ...sizes },
      header: ["记录序号", "实际值", "预测值", "残差"],
      table,
      note:
        "测试集上的平均绝对误差为 " +
        fmt(mae) +
        "，单位与目标变量相同。点越靠近对角线，预测越接近实际值。划分种子为 42。",
      chart: {
        type: "scatter",
        axis: ["实际值", "预测值"],
        data: table.map((z) => z.slice(1, 3)),
        title: "实际值与预测值",
        diag: true,
      },
    };
  }
  const s = scaler(train),
    k = +c.neighbors;
  assert(
    k >= 1 && Number.isInteger(k) && k <= train.length,
    "邻居数必须为不超过训练样本量的正整数。",
  );
  assert(
    train.length * test.length * train[0].x.length < 2e8,
    "近邻计算量较大，请减少样本或特征。",
  );
  const model = {
    ...s,
    k,
    points: train.map((d) => scale(d.x, s)),
    labels: train.map((d) => d.y),
  };
  const mat = groups.map(() => groups.map(() => 0));
  test.forEach(
    (d) => mat[groups.indexOf(d.y)][groups.indexOf(classify(model, d.x))]++,
  );
  const acc = mat.reduce((s, z, i) => s + z[i], 0) / test.length;
  const f = mean(
    mat.map(
      (z, i) =>
        (2 * z[i]) /
        (z.reduce((s, v) => s + v, 0) + mat.reduce((s, t) => s + t[i], 0)),
    ),
  );
  return {
    metrics: { 准确率: acc, "宏平均 F1": f, ...sizes },
    model,
    header: ["实际 ＼ 预测", ...groups],
    table: mat.map((z, i) => [groups[i], ...z]),
    note:
      "分层抽样后，测试集有 " +
      fmt(acc * 100) +
      "% 的类别预测正确。混淆矩阵的行表示实际类别，列表示预测类别。按训练集均值和标准差缩放，种子为 42。",
    chart: {
      type: "stack",
      title: "各实际类别的预测分布",
      labels: groups,
      series: groups.map((name, i) => ({ name, data: mat.map((z) => z[i]) })),
    },
  };
}
function cluster(r, k, names) {
  const n = r.length,
    s = scaler(r),
    points = r.map((d) => scale(d.x, s));
  assert(
    Number.isInteger(k) && k >= 2 && k <= 20 && k < n,
    "K 必须在 2 到 20 之间且小于样本数。",
  );
  assert(
    new Set(points.map(String)).size >= k,
    "不同的数据点数量少于 K，请减小 K 或补充特征。",
  );
  const rng = random(),
    rand = () => points[Math.floor(rng() * n)];
  let best = Infinity,
    labels,
    centers;
  for (let rep = 0; rep < 5; rep++) {
    let cs = [rand()];
    while (cs.length < k) {
      const weights = points.map((p) => Math.min(...cs.map((v) => dist(v, p))));
      let u = rng() * weights.reduce((a, b) => a + b);
      cs.push(points[weights.findIndex((w) => (u -= w) < 0)] || points[n - 1]);
    }
    let last = [],
      l;
    for (let it = 0; it < 100; it++) {
      l = points.map((p) => {
        let ds = cs.map((v) => dist(p, v));
        return ds.indexOf(Math.min(...ds));
      });
      if (l.every((v, i) => v === last[i])) break;
      last = l;
      cs = cs.map((_, g) => {
        let pts = points.filter((p, i) => l[i] === g);
        return pts.length
          ? names.map((_, i) => mean(pts.map((p) => p[i])))
          : rand();
      });
    }
    const cost = points.reduce((a, p, i) => a + dist(p, cs[l[i]]), 0);
    if (cost < best && unique(l).length === k) {
      best = cost;
      labels = l;
      centers = cs;
    }
  }
  assert(labels, "无法稳定分群，请调整 K。");
  const counts = centers.map((_, g) => labels.filter((v) => v === g).length);
  const limit = Math.min(
    n,
    Math.max(50, Math.min(3000, Math.floor(3e7 / n / names.length))),
  );
  const scores = Array.from({ length: limit }, (_, t) => {
    const i = Math.floor((t * n) / limit),
      g = labels[i];
    if (counts[g] === 1) return 0;
    const sums = counts.map(() => 0);
    points.forEach(
      (p, j) => (sums[labels[j]] += Math.sqrt(dist(points[i], p))),
    );
    const a = sums[g] / (counts[g] - 1),
      b = Math.min(...sums.map((v, h) => (h === g ? Infinity : v / counts[h])));
    return (b - a) / Math.max(a, b);
  });
  const score = mean(scores);
  return {
    metrics: { "簇数 K": k, 轮廓系数: score, 簇内平方和: best },
    note:
      "按标准化特征分为 " +
      k +
      " 簇，各簇样本量依次为 " +
      counts.join("、") +
      "。轮廓系数越接近 1，群体分界越清晰。" +
      (limit < n ? "系数由等间隔抽取的 " + limit + " 个样本估算。" : "") +
      "图中显示前两个原始特征。",
    header: ["记录序号", "簇标签", ...names],
    table: r.map((d, i) => [d.i, "簇 " + (labels[i] + 1), ...d.x]),
    chart: {
      type: "scatter",
      axis: names.slice(0, 2),
      title: "分群散点图",
      groups: centers.map((_, g) => ({
        name: "簇 " + (g + 1),
        data: r.filter((d, i) => labels[i] === g).map((d) => d.x.slice(0, 2)),
      })),
    },
  };
}
export function analyze(data, c) {
  const category = c.literal ? String : categoryKey;
  const { id, x, y } = c,
    cl = id === "cluster",
    cat = ["chi", "t", "class"].includes(id);
  assert(
    x.length >= (cl ? 2 : 1) && x.length <= 30,
    "请选择" + (cl ? "至少两个" : "至少一个") + "特征，最多 30 个。",
  );
  assert(
    cl || (y >= 0 && !x.includes(y)),
    "请选择目标字段，并确保它与特征字段不同。",
  );
  const names = x.map((i) => data.cols[i].title),
    r = [];
  let missing = 0,
    invalid = 0;
  data.rows.forEach((row, i) => {
    let v = x.map((j) => row[j]),
      target = cl ? 0 : row[y];
    if (target === null || v.includes(null)) {
      missing++;
      return;
    }
    if ((!cat && !numeric(target)) || (id !== "chi" && !v.every(numeric))) {
      invalid++;
      return;
    }
    r.push({
      x: v.map(id === "chi" ? category : Number),
      y: cat ? category(target) : Number(target),
      i: i + 1,
    });
  });
  assert(r.length >= 2, "有效数据不足，请检查数值字段、缺失值和变量类型。");
  if (["class", "reg"].includes(id))
    assert(c.ratio > 0 && c.ratio < 1, "测试集比例需要介于 0 与 1 之间。");
  let res =
    id === "t"
      ? ttest(r, c.pooled)
      : id === "chi"
        ? chi(r)
        : id === "ols"
          ? ols(r, names)
          : cl
            ? cluster(r, +c.k, names)
            : prediction(r, c);
  assert(
    Object.values(res.metrics).every(Number.isFinite),
    "结果超出数值范围，请检查数据量级或调整变量。",
  );
  return {
    ...res,
    n: r.length,
    missing,
    invalid,
    names,
    target: cl ? "" : data.cols[y].title,
  };
}
