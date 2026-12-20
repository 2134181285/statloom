import React, { useMemo, useState } from "react";
import { describe, statsHead, matrix, operations, preview } from "./lab.js";
import { fmt } from "./charts.jsx";
import { Download, ArrowRight, Undo2 } from "lucide-react";
import { suggested } from "./auto.js";
const names = {
  auto: "自动推荐全部适用方法",
  summary: "了解分布 · 描述统计",
  corr: "查看相关性 · 热力图",
  t: "比较两组均值 · t 检验",
  chi: "检验分类关联 · 卡方",
  ols: "解释数值关系 · 回归",
  reg: "预测数值 · 回归",
  class: "预测类别 · 分类",
  cluster: "发现群体 · 聚类",
};
export function Goals({ d, plan, goal, set, go }) {
  const id = goal.id,
    simple = ["chi", "t"].includes(id);
  const options = (cols) => (
    <>
      <option value={-1}>请选择字段</option>
      {cols.map((c) => (
        <option key={c.i} value={c.i}>
          {c.title}
        </option>
      ))}
    </>
  );
  const chosen = goal.x || [];
  const virtual = ["summary", "corr"].includes(id);
  return (
    <div className="goalForm">
      <div className="goalRow">
        <label>
          分析目的
          <select
            aria-label="分析目的"
            value={id}
            onChange={(e) => {
              const key = e.target.value;
              set(
                ["auto", "corr", "summary"].includes(key)
                  ? { id: key }
                  : suggested(plan, key),
              );
            }}
          >
            {Object.entries(names).map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
        {virtual && (
          <button onClick={() => go(id)}>
            打开{names[id].split(" · ")[1]}
            <ArrowRight />
          </button>
        )}
        {goal.x && id !== "cluster" && (
          <label>
            {simple ? "分组字段" : "目标变量"}
            <select
              aria-label="分析目标字段"
              value={goal.y}
              onChange={(e) =>
                set({
                  ...goal,
                  y: +e.target.value,
                  x: chosen.filter((i) => i !== +e.target.value),
                })
              }
            >
              {options(
                d.cols.filter(
                  (c) => ["class", "t", "chi"].includes(id) || c.number,
                ),
              )}
            </select>
          </label>
        )}
        {simple && (
          <label>
            比较字段
            <select
              aria-label="比较字段"
              value={chosen[0] ?? -1}
              onChange={(e) =>
                set({
                  ...goal,
                  x: +e.target.value < 0 ? [] : [+e.target.value],
                })
              }
            >
              {options(
                d.cols.filter(
                  (c) => c.i !== goal.y && (id === "chi" || c.number),
                ),
              )}
            </select>
          </label>
        )}
      </div>
      {goal.x && !simple && (
        <>
          <div className="chips">
            <small>数值特征 · 已选 {chosen.length}</small>
            {d.cols
              .filter((c) => c.number && c.i !== goal.y)
              .map((c) => (
                <button
                  key={c.i}
                  className={chosen.includes(c.i) ? "on" : ""}
                  aria-pressed={chosen.includes(c.i)}
                  onClick={() =>
                    set({
                      ...goal,
                      x: chosen.includes(c.i)
                        ? chosen.filter((i) => i !== c.i)
                        : [...chosen, c.i],
                    })
                  }
                >
                  {c.title}
                </button>
              ))}
          </div>
          <p>
            请核对预测时可获得的字段，排除编号和由目标计算出的变量。
            {id === "cluster" ? "比较 K = 2 到 6。" : ""}
          </p>
        </>
      )}
      {goal.x && <Warnings plan={plan} config={goal} />}
    </div>
  );
}
export function Warnings({ plan, config: c }) {
  const fields = plan.fields;
  const warnings = [];
  const ids = [...c.x, ...(c.y >= 0 ? [c.y] : [])];
  for (const i of ids) {
    const f = fields[i];
    if (!f) continue;
    if (f.kind === "排除" || f.kind === "日期")
      warnings.push(f.title + " · " + f.reason);
    if (c.x.includes(i) && c.id !== "chi" && !f.number)
      warnings.push(f.title + " 不是常规数值列，请检查格式。");
    if (c.id === "chi" || (["class", "t"].includes(c.id) && c.y === i)) {
      if (f.merged && !c.literal)
        warnings.push(f.title + " 按数值合并了小数末尾的零，原表保留。");
      if (f.rare?.length)
        warnings.push(
          f.title +
            " 仅出现一次的取值有「" +
            f.rare.slice(0, 3).join("、") +
            "」，请核对。",
        );
    }
  }
  return warnings.length ? (
    <div className="warn">{warnings.join("　")}</div>
  ) : null;
}
function Rows({ head, rows }) {
  return (
    <div className="smartGrid">
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((v, j) => (
                <td key={j}>{fmt(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Clean({ d, plan, apply, original }) {
  const [form, F] = useState({
      op: "replace",
      i:
        plan.fields.find((f) => f.rare?.length)?.i ??
        d.cols.find((c) => c.invalid)?.i ??
        0,
      from: "",
      to: "",
    }),
    [draft, A] = useState(null),
    [err, E] = useState("");
  const { i, op, from, to } = form,
    c = d.cols[i];
  const change = (diff) => {
    A(null);
    E("");
    F({ ...form, ...diff });
  };
  const counts = useMemo(() => {
    const a = new Map();
    for (const row of d.rows)
      if (row[i] != null) {
        const v = String(row[i]);
        a.set(v, (a.get(v) || 0) + 1);
      }
    return [...a].sort((a, b) => a[1] - b[1]);
  }, [d, i]);
  const rare = plan.fields.filter((f) => f.rare?.length);
  return (
    <>
      <section className="panel pad lab">
        <div className="row">
          <h3>清洗工作副本</h3>
          {original && (
            <button
              onClick={() => {
                if (confirm("恢复导入时的原表并清除本轮结果？"))
                  apply(original, true);
              }}
            >
              <Undo2 />
              恢复原表
            </button>
          )}
        </div>
        <p>
          先核对低频取值，再预览变更。只有确认后才更新当前表，原始文件保持不变。导出数据即可保存工作副本。
        </p>
        {d.steps?.length > 0 && (
          <div className="finding">{d.steps.join("　→　")}</div>
        )}
        {rare.length > 0 && (
          <div className="chips">
            <small>仅出现一次的类别</small>
            {rare.map((f) => (
              <button
                key={f.i}
                onClick={() =>
                  change({ i: f.i, from: f.rare[0], op: "replace", to: "" })
                }
              >
                {f.title} · {f.rare.length} 项
              </button>
            ))}
          </div>
        )}
        <div className="fields">
          <label>
            处理字段
            <select
              value={i}
              onChange={(e) => change({ i: +e.target.value, from: "", to: "" })}
            >
              {d.cols.map((f) => (
                <option key={f.i} value={f.i}>
                  {f.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            处理方式
            <select
              aria-label="处理方式"
              value={op}
              onChange={(e) => change({ op: e.target.value })}
            >
              {Object.entries(operations).map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          {["replace", "blank"].includes(op) && (
            <label>
              原值
              <input
                list="observed"
                value={from}
                placeholder="输入或选择原值"
                onChange={(e) => change({ from: e.target.value })}
              />
              <datalist id="observed">
                {counts.slice(0, 100).map(([v]) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </label>
          )}
          {op === "replace" && (
            <label>
              更正为
              <input
                value={to}
                placeholder="输入正确类别"
                onChange={(e) => change({ to: e.target.value })}
              />
            </label>
          )}
        </div>
        <p>
          当前 {fmt(d.rows.length)} 行 · 本列缺失 {c.missing} 个 · 原始取值{" "}
          {counts.length} 种 · 格式异常 {c.invalid} 个
        </p>
        {op === "dedup" && (
          <p>
            按整行比较，保留首次出现的记录。相同记录也可能是独立观测，请先核对。
          </p>
        )}
        {["invalid", "median"].includes(op) && (
          <p>
            只适合有实际数值含义的列。全表填补可能引入预测信息泄漏，评估模型时建议保留缺失并按方法排除。
          </p>
        )}
        {["replace", "blank"].includes(op) && (
          <div className="chips">
            <small>点选原值 · 按频数显示前 12 项</small>
            {counts.slice(0, 12).map(([s, n]) => (
              <button
                key={s}
                className={from === s ? "on" : ""}
                onClick={() => change({ from: s })}
              >
                {s} · {n}
              </button>
            ))}
          </div>
        )}
        <div className="actions">
          <button
            className="primary"
            onClick={() => {
              try {
                A(preview(d, form));
                E("");
              } catch (e) {
                A(null);
                E(e.message);
              }
            }}
          >
            预览变更
          </button>
        </div>
        {err && (
          <div className="warn" role="alert">
            {err}
          </div>
        )}
      </section>
      {draft && (
        <section className="panel pad lab">
          <h3>影响 {draft.count} 行 · 预览前 10 处</h3>
          <Rows
            head={["当前行序号", c.title + " · 修改前", "修改后"]}
            rows={draft.changes}
          />
          <p>
            行数 {d.rows.length} → {draft.result.rows.length}　缺失 {c.missing}{" "}
            → {draft.result.cols[i].missing}　格式异常 {c.invalid} →{" "}
            {draft.result.cols[i].invalid}
          </p>
          <p>应用后会清除现有分析结果。需要保留的报告请先导出。</p>
          <div className="actions">
            <button className="primary" onClick={() => apply(draft.result)}>
              确认应用
            </button>
            <button onClick={() => A(null)}>取消</button>
          </div>
        </section>
      )}
    </>
  );
}
export function Explore({ d, plan, download, mode, go }) {
  const nums = d.cols.filter((c) => c.nums.length && c.number);
  const [ids, set] = useState(() =>
    plan.fields
      .filter((f) => f.kind === "数值")
      .slice(0, 8)
      .map((f) => f.i),
  );
  const rows = useMemo(() => nums.map(describe), [d]);
  const values = useMemo(
    () => (mode === "corr" ? matrix(d, ids) : []),
    [d, ids, mode],
  );
  const labels = ids.map((i) => d.cols[i].title);
  const [pair, pick] = useState([0, 1]);
  const [a, b] = pair,
    cell = values[a]?.[b];
  if (!nums.length)
    return (
      <section className="panel pad lab">
        未识别可计算的数值列。请在数据管理中检查格式。
      </section>
    );
  if (mode === "summary")
    return (
      <section className="panel pad lab">
        <div className="row">
          <h3>数值字段分布</h3>
          <button
            onClick={() => download("描述统计.csv", [statsHead, ...rows])}
          >
            <Download />
            导出统计
          </button>
        </div>
        <p>
          按列保留有效数值，标准差分母为 n − 1。四分位数在排序后按 (n − 1) × p
          线性插值。编号和数值类别的均值通常没有业务意义。
        </p>
        <Rows head={statsHead} rows={rows} />
        <div className="actions">
          <button onClick={() => go("corr")}>
            查看相关性热力图 <ArrowRight />
          </button>
        </div>
      </section>
    );
  return (
    <section className="panel pad lab heat">
      <div className="row">
        <h3>Pearson 相关系数</h3>
        <button
          disabled={ids.length < 2}
          onClick={() =>
            download("相关系数与样本数.csv", [
              ["字段 A", "字段 B", "相关系数 r", "成对有效数 n"],
              ...values.flatMap((row, i) =>
                row
                  .slice(i)
                  .map((p, j) => [labels[i], labels[i + j], p.r, p.n]),
              ),
            ])
          }
        >
          <Download />
          导出相关矩阵明细
        </button>
      </div>
      <p>
        选择 2 至 12
        个数值字段。按字段对排除缺失和非数值，每格样本数可能不同。点击任一格查看有效数量。
      </p>
      <div className="chips">
        {nums.map((c) => (
          <button
            key={c.i}
            disabled={!ids.includes(c.i) && ids.length >= 12}
            className={ids.includes(c.i) ? "on" : ""}
            aria-pressed={ids.includes(c.i)}
            onClick={() => {
              pick([0, 1]);
              set(
                ids.includes(c.i)
                  ? ids.filter((i) => i !== c.i)
                  : [...ids, c.i],
              );
            }}
          >
            {c.title}
          </button>
        ))}
      </div>
      {ids.length >= 2 && (
        <>
          <div className="heatKey">
            −1　
            <span />
            　+1
          </div>
          <small className="mobileTip">
            字段较多时，可横向滑动查看其余列。
          </small>
          <div className="smartGrid heatTable">
            <table>
              <thead>
                <tr>
                  <th>字段</th>
                  {labels.map((l, i) => (
                    <th key={i}>{l}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {values.map((row, i) => (
                  <tr key={i}>
                    <th>{labels[i]}</th>
                    {row.map(({ n, r }, j) => (
                      <td key={j}>
                        <button
                          title={labels[i] + " × " + labels[j] + " · n=" + n}
                          aria-pressed={a === i && b === j}
                          onClick={() => pick([i, j])}
                          style={{
                            background:
                              r == null
                                ? "#f2f3f7"
                                : "hsl(" +
                                  (r < 0 ? 18 : 248) +
                                  " 60% " +
                                  (98 - 62 * Math.abs(r)) +
                                  "%)",
                            color:
                              Math.abs(r) > (r < 0 ? 0.71 : 0.56)
                                ? "white"
                                : "#12162b",
                          }}
                        >
                          {r == null ? "—" : r.toFixed(3)}
                        </button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {cell && (
            <div className="finding">
              {labels[a]} × {labels[b]}　r = {fmt(cell.r)}　有效 {cell.n} 条
              {cell.n < 3 ? "，样本过少，不建议解释。" : ""}
            </div>
          )}
          <p>
            橙色代表负相关，紫色代表正相关。常数列或有效记录不足两条时显示“—”。相关性不能确定因果关系。
          </p>
        </>
      )}
    </section>
  );
}
