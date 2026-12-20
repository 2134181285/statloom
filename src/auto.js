import { analyze, mean } from "./engine.js";
import { numeric, categoryKey } from "./data.js";

const identity =
  /编号|序号|学号|工号|身份证|手机|电话|邮箱|姓名|编码|邮编|地址|(^|[\W_])(id|uuid|index|code|name|phone|email|zip|postcode|no|key)([\W_]|$)|(?:user|student|customer|order|hotel|booking|product|record|row)id$/i;
const date =
  /日期|时间戳|年月|出生日期|(^|[\W_])(date|datetime|timestamp|year|dob)([\W_]|$)/i;
const outcome =
  /是否|流失|复购|标签|结果|违约|及格|合格|录取|诊断|类别|品种|(^|[\W_])(is|has|label|class|target|outcome|churn|survived|species|diagnosis|default|pass|passed|result|y)([\W_]|$)/i;
const measure =
  /消费额|销售额|销售量|销量|总价|房价|总分|成绩|得分|利润|营收|(^|[\W_])(sales|price|revenue|profit|score|spend|amount|cost|gpa)([\W_]|$)/i;
const category =
  /性别|等级|类型|组别|地区|渠道|省份|城市|分类|(^|[\W_])(gender|sex|type|group|region|status|category|city|grade|pclass)([\W_]|$)/i;
const derived =
  /预测值|残差|簇标签|预测概率|(^|[\W_])(predicted|prediction|residual|cluster|probability)([\W_]|$)/i;
const topics = [
  [/酒店|入住|预订|booking|avg_adr|stay_nights/i, "酒店预订与住宿"],
  [/成绩|学生|学号|考试|exam|student|gpa/i, "学生与学业表现"],
  [/复购|加购|获客|消费额|cart|repurchase/i, "用户消费行为"],
  [/房价|户型|房屋|house_price|living_area/i, "房屋与价格"],
  [/销售|订单|商品|销量|sales|order_id/i, "销售与订单"],
  [/客户|顾客|customer|churn/i, "客户信息"],
];
function field(c, d) {
  const { i, title, missing, invalid, nums, number, unique, outliers } = c;
  const n = d.rows.length;
  const details = {
    i,
    title,
    missing,
    invalid,
    unique,
    outliers,
    number,
    merged: c.rawUnique > unique,
  };
  function role(kind, reason) {
    return { ...details, kind, reason };
  }
  if (!unique) return role("排除", "整列为空");
  if (unique === 1) return role("排除", "只有一个取值");
  const name = title.replace(/([a-z])([A-Z])/g, "$1_$2");
  if (identity.test(name) || /[a-z]ID$/.test(title))
    return role("排除", "疑似标识符或个人信息");
  if (
    number &&
    unique === nums.length &&
    nums.length >= 8 &&
    nums.every((v) => Number.isInteger(v) && Math.abs(v) >= 1e10)
  )
    return role("排除", "疑似长编号或时间戳");
  if (derived.test(name)) return role("排除", "疑似已有模型输出");
  if (
    date.test(name) ||
    (number &&
      nums.every((v) =>
        /^(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(String(v)),
      )) ||
    (!number &&
      d.rows
        .slice(0, 100)
        .filter((r) => r[i] != null)
        .filter((r) => /^\d{4}[-/年]\d{1,2}[-/月]\d{1,2}/.test(r[i])).length >
        Math.min(100, n) * 0.75)
  )
    return role("日期", "需先提取时间特征");
  if ((missing + invalid) / n > 0.4)
    return role("排除", "缺失或类型异常超过 40%");
  if (
    number &&
    unique === nums.length &&
    nums.length >= 8 &&
    nums.every(
      (v, k) => Number.isInteger(v) && v === nums[0] + k * (nums[1] - nums[0]),
    ) &&
    Math.abs(nums[1] - nums[0]) === 1 &&
    (nums[0] === 0 ||
      nums[0] === 1 ||
      nums.at(-1) === 0 ||
      nums.at(-1) === 1) &&
    !measure.test(name) &&
    !outcome.test(name)
  )
    return role("排除", "疑似连续行号，请复核");
  const target = outcome.test(name);
  if (
    !number ||
    unique === 2 ||
    category.test(name) ||
    (target && unique <= 10 && !measure.test(name))
  ) {
    if (unique > 12 || unique === n)
      return role("文本或多类别", "类别过多或无重复");
    return { ...role("分类", target ? "候选分类目标" : "可用于分组"), target };
  }
  if (Math.min(...nums) === Math.max(...nums))
    return role("排除", "数值无变化");
  const priority =
    target || /总成绩|总分|final.score|total.score/i.test(name)
      ? 2
      : measure.test(name)
        ? 1
        : 0;
  return {
    ...role("数值", priority ? "候选回归目标" : "候选特征"),
    priority,
    avg: mean(nums),
  };
}

// Reject identical or linearly rescaled copies before combining numeric fields.
function equivalent(d, a, b) {
  let first,
    second,
    count = 0;
  for (const row of d.rows) {
    if (!numeric(row[a.i]) || !numeric(row[b.i])) continue;
    const x = +row[a.i],
      y = +row[b.i];
    count++;
    if (!first) {
      first = [x, y];
      continue;
    }
    if (!second && x !== first[0]) second = [x, y];
    if (!second) {
      if (y !== first[1]) return false;
      continue;
    }
    const delta =
      ((x - first[0]) * (second[1] - first[1])) / (second[0] - first[0]);
    if (Math.abs(y - first[1] - delta) > 1e-9 * Math.max(1, Math.abs(delta)))
      return false;
  }
  return count >= 4 && !!second;
}
function profiles(result) {
  const totals = new Map();
  for (const [, label, ...values] of result.table) {
    if (!totals.has(label))
      totals.set(label, { n: 0, sums: values.map(() => 0) });
    const g = totals.get(label);
    g.n++;
    values.forEach((v, i) => (g.sums[i] += v));
  }
  return [...totals]
    .sort()
    .map(([label, g]) => [label, g.n, ...g.sums.map((s) => s / g.n)]);
}
export function inspectFields(d) {
  return d.cols.map((c) => {
    const f = field(c, d);
    if (f.kind === "分类") {
      const counts = new Map();
      for (const row of d.rows) {
        if (row[c.i] == null) continue;
        const value = categoryKey(row[c.i]);
        counts.set(value, (counts.get(value) || 0) + 1);
      }
      f.rare = [...counts]
        .filter(([, n]) => n === 1 && d.rows.length >= 6)
        .map(([v]) => v);
      if (f.rare.length) f.reason += " · 有单例类别，请核对";
    }
    return f;
  });
}
const config = (id, target, x, k = 3) => ({
  id,
  y: target?.i ?? -1,
  x: x.map((f) => f.i),
  k,
  ratio: 0.2,
  pooled: false,
  neighbors: 5,
});

function classInputs(predictors, label) {
  return predictors.filter(
    (f) =>
      !(
        /及格|合格|pass/i.test(label?.title) &&
        /分数|考试|exam|mark|成绩|score/i.test(f.title)
      ),
  );
}
export function plan(d, fields = inspectFields(d)) {
  const n = d.rows.length;
  const cats = fields.filter((f) => f.kind === "分类");
  const nums = fields
    .filter((f) => f.kind === "数值")
    .sort((a, b) => a.missing + a.invalid - (b.missing + b.invalid));
  const y = nums
    .filter((f) => f.priority)
    .sort((a, b) => b.priority - a.priority)[0];
  const label =
    cats.find((f) => f.target && !/^(is|has)_/i.test(f.title)) ||
    cats.find((f) => f.target);
  const group =
    cats.find((f) => f.unique === 2 && !f.target) ||
    cats.find((f) => f.unique === 2);
  const row = group || cats[0],
    col =
      cats.find((f) => f !== row && f.target) || cats.find((f) => f !== row);
  const metric = y || nums[0];
  const features = [];
  for (const f of nums) {
    if (f.priority) continue;
    if (features.length >= 12) {
      f.reason = "超过自动选择的前 12 个特征";
      continue;
    }
    const copy = [...features, ...(y ? [y] : [])].find((other) =>
      equivalent(d, f, other),
    );
    if (copy) {
      f.reason = "与 " + copy.title + " 线性重复，未选作特征";
      continue;
    }
    features.push(f);
  }

  const predictors = features.slice(
    0,
    Math.max(1, Math.min(8, Math.floor(n / 5) - 1)),
  );
  return { fields, y, label, group, row, col, metric, features, predictors };
}
export function suggested(p, id) {
  const { y, label, group, row, col, metric, features, predictors } = p;
  if (id === "t") return config(id, group, metric ? [metric] : []);
  if (id === "chi") return config(id, row, col ? [col] : []);
  if (id === "cluster") return config(id, null, features);
  if (id === "class") return config(id, label, classInputs(predictors, label));
  return config(id, y, predictors);
}
export function automate(d, progress = () => {}, focus = null) {
  const n = d.rows.length;
  progress("检查字段与数据质量");
  const fields = inspectFields(d);
  const quality = {
    缺失单元格: 0,
    类型异常: 0,
    疑似离群值: 0,
    重复行:
      n -
      new Set(
        d.rows.map((row) =>
          JSON.stringify(row.map((v) => (v === null ? null : String(v)))),
        ),
      ).size,
  };
  for (const f of fields) {
    quality.缺失单元格 += f.missing;
    quality.类型异常 += f.invalid;
    quality.疑似离群值 += f.outliers;
  }
  const topic = topics.find(([re]) =>
    fields.some((f) => re.test(f.title)),
  )?.[1];
  const { y, label, group, row, col, metric, features, predictors } = plan(
    d,
    fields,
  );
  const runs = [],
    skipped = [],
    scores = [];
  function attempt(c, why, reason) {
    if (focus) {
      if (c.id !== focus.id) return;
      c = focus;
      why =
        "按指定目标与字段运行。" +
        {
          t: "Welch 双侧检验。",
          chi: "Pearson 独立性检验。",
          ols: "含截距的最小二乘法。",
          reg: "随机留出 20%，种子 42。",
          class: "分层留出 20%，标准化后使用 5 近邻，种子 42。",
        }[c.id];
      reason =
        c.id === "class" && n > 5000
          ? "超过 5,000 行，请在分类模型页运行。"
          : "";
    }
    if (reason) {
      skipped.push({ id: c.id, reason });
      return;
    }
    try {
      const result = analyze(d, c);
      if (
        ["reg", "ols", "class"].includes(c.id) &&
        result.n < Math.max(20, 5 * (c.x.length + 1))
      )
        throw Error("完整记录过少，请减少特征或补充样本。");
      runs.push({ c, why, result });
    } catch (e) {
      skipped.push({ id: c.id, reason: e.message });
    }
  }
  progress("匹配检验与预测方法");
  attempt(
    config("t", group, metric ? [metric] : []),
    "用二分类字段分组，以 Welch 双侧检验比较数值均值。",
    !group || !metric ? "需要一个二分类字段和一个数值指标。" : "",
  );
  attempt(
    config("chi", row, col ? [col] : []),
    "两个分类字段可用 Pearson 卡方检验探索关联。",
    !col ? "需要两个可重复取值的分类字段。" : "",
  );
  for (const id of ["ols", "reg", "class"]) {
    const cls = id === "class",
      target = cls ? label : y;
    const x = cls ? classInputs(predictors, label) : predictors;
    const reason = !target
      ? "未识别明确的" + (cls ? "分类" : "数值") + "目标，请手动指定。"
      : !x.length
        ? "缺少可用的独立数值特征。"
        : n < 20
          ? "自动建模至少需要 20 条记录。"
          : cls && n > 5000
            ? "超过 5,000 行，请手动选特征评估计算量。"
            : "";
    attempt(
      config(id, target, x),
      {
        ols: "按字段名推测数值目标，用线性模型解释关联。",
        reg: "用线性回归预测数值目标，随机留出 20% 评估误差，种子 42。",
        class:
          "按字段名推测分类标签，分层留出 20%，用标准化 KNN 预测，邻居数 5，种子 42。",
      }[id],
      reason,
    );
  }
  if (focus && focus.id !== "cluster")
    return { fields, topic, quality, runs, skipped, scores, focus };
  const clusterInputs = focus ? focus.x.map((i) => fields[i]) : features;
  let best;
  const reason =
    clusterInputs.length < 2
      ? "至少需要两个独立数值特征。"
      : n < 10
        ? "自动分群至少需要 10 条记录。"
        : n > 10000
          ? "超过 10,000 行，请在聚类分析中手动选择 K。"
          : "";
  if (!reason) {
    for (let k = 2; k <= 6; k++) {
      progress("比较标准化聚类 · K = " + k + " / 6");
      const c = config("cluster", null, clusterInputs, k);
      try {
        const result = analyze(d, c);
        if (result.n < 10) throw Error("完整记录不足 10 条。");
        const score = result.metrics.轮廓系数;
        scores.push([k, score, result.metrics.簇内平方和]);
        if (!best || score > best.result.metrics.轮廓系数) best = { c, result };
      } catch (e) {
        scores.push([k, null, e.message]);
      }
    }
  }
  if (best)
    runs.push({
      ...best,
      profiles: profiles(best.result),
      why:
        "以标准化特征运行 K-means++，每个 K 初始化 5 次，种子 42。按可行方案中最高轮廓系数推荐 K = " +
        best.c.k +
        "。" +
        (best.result.metrics.轮廓系数 < 0.3
          ? "群体分界较弱，请结合实际用途复核。"
          : "请结合实际用途复核分群。"),
    });
  else skipped.push({ id: "cluster", reason: reason || scores[0][2] });
  return { fields, topic, quality, runs, skipped, scores, focus };
}
