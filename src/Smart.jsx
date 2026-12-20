import { categoryKey } from "./data.js";
import { Goals } from "./Lab.jsx";
import React, { useRef, useState, memo } from "react";
import {
  Sparkles,
  ArrowUpRight,
  ClipboardCheck,
  ScanSearch,
  ChartNoAxesCombined,
} from "lucide-react";
import { askModel, online } from "./Assistant.jsx";
import { fmt, ResultChart, Chart, Histogram } from "./charts.jsx";
import { summarize, question } from "./smartSummary.js";

export function useSmart(d, api, job, go, title) {
  const task = useRef(),
    [view, set] = useState({}),
    [cloud, enable] = useState(false);
  function cancel(clear = false) {
    task.current?.abort();
    task.current = null;
    enable(false);
    set(
      clear
        ? {}
        : (v) => ({
            ...v,
            progress: "",
            error: "已停止。已发送的请求仍可能计入用量。",
          }),
    );
  }
  async function run(useCloud = false, existing, focus = null) {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    const update = (diff) => {
      if (task.current === controller) set((s) => ({ ...s, ...diff }));
    };
    let timer;
    go("smart");
    enable(false);
    set({ report: existing, progress: "正在读取数据", error: "" });
    try {
      const report =
        existing ||
        (await job(
          { auto: true, data: d, focus },
          controller.signal,
          (progress) => update({ progress }),
        ));
      if (controller.signal.aborted) return;
      if (!report.summary) report.summary = summarize(d, report, title);
      update({ report });
      if (useCloud) {
        const provider = api.mode === "course" ? "DeepSeek" : api.model;
        update({ progress: "正在生成 " + provider + " 解读，统计结果已就绪" });
        timer = setTimeout(() => controller.abort(), 60000);
        const answer = await askModel(
          api,
          report.summary,
          question,
          [],
          controller.signal,
          (remaining) => update({ remaining }),
        );
        update({ answer, provider });
      }
    } catch (e) {
      update({ error: e.message });
    } finally {
      clearTimeout(timer);
      update({ progress: "" });
      if (task.current === controller) task.current = null;
    }
  }
  return { view, cloud, enable, run, cancel };
}

export function SmartStart({ smart, api, settings, open, d, plan, go }) {
  const { progress, report } = smart.view;
  const [goal, setGoal] = useState({ id: "auto" });
  const [editing, edit] = useState(false);
  const virtual = ["summary", "corr"].includes(goal.id);
  const invalid =
    goal.x &&
    ((goal.id !== "cluster" && goal.y < 0) ||
      goal.x.length < (goal.id === "cluster" ? 2 : 1) ||
      goal.x.length > (goal.id === "cluster" ? 12 : 8));
  if (progress || (report && !editing))
    return (
      <div className="smartStart panel">
        <h3>
          <ClipboardCheck />
          {progress || "本次智能分析已完成"}
        </h3>
        <div className="actions">
          {!progress && (
            <button onClick={() => edit(true)}>更换分析目标</button>
          )}
          <button className="ai" onClick={open}>
            {progress ? "查看进度" : "查看智能报告"}
          </button>
        </div>
      </div>
    );
  const custom = api.mode === "custom";
  const ready = custom ? api.model && api.url : online;
  return (
    <div className="smartStart panel">
      <div>
        <h3>
          <ScanSearch />
          探索这份数据
        </h3>
        <p>自动检查数据质量、选择变量、运行适用方法，生成图表和报告。</p>
        <Goals
          plan={plan}
          d={d}
          goal={goal}
          set={(v) => {
            smart.enable(false);
            setGoal(v);
          }}
          go={go}
        />
        {invalid && (
          <p>请选择目标与输入字段。聚类选 2 至 12 列，其他模型最多 8 列。</p>
        )}
        {!virtual && (online || custom) && (
          <div className="cloudChoice">
            {ready ? (
              <label>
                <input
                  type="checkbox"
                  checked={smart.cloud}
                  onChange={(e) => smart.enable(e.target.checked)}
                />
                同时使用 {custom ? api.model : "DeepSeek"} 解读
              </label>
            ) : null}
            <button className="bare" onClick={settings}>
              {ready ? "AI 设置" : "配置自定义接口"}
            </button>
            {smart.cloud && ready ? (
              <small>
                将向 {custom ? api.url : "课堂代理和 DeepSeek"}{" "}
                发送一次字段名及统计摘要。
                {custom
                  ? "按服务商规则计费。"
                  : "占用 1 次课堂额度，每个公网 IP 每日 10 次，全站每日 50 次。"}
                可先取消勾选，在报告中预览。
              </small>
            ) : (
              <small>默认仅本地计算，免费</small>
            )}
          </div>
        )}
        {!online && !custom && (
          <small>离线版仅本地计算，可在 AI 助手中配置自定义接口。</small>
        )}
      </div>
      {!virtual && (
        <button
          disabled={!!invalid}
          className="primary"
          onClick={() => {
            edit(false);
            smart.run(!!ready && smart.cloud, null, goal.x ? goal : null);
          }}
        >
          <Sparkles />
          AI 一键智能分析
        </button>
      )}
      {report && <button onClick={open}>查看上次报告</button>}
    </div>
  );
}

function Grid({ head, rows }) {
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
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{fmt(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function KCompare({ scores }) {
  const valid = scores.filter((s) => s[1] != null);
  return (
    <div>
      <h3>不同 K 的轮廓系数</h3>
      <Chart
        height={190}
        option={{
          grid: { left: 55, right: 18, top: 26, bottom: 30 },
          xAxis: { type: "category", data: valid.map(([k]) => "K=" + k) },
          yAxis: { type: "value" },
          series: [
            {
              type: "line",
              name: "轮廓系数",
              symbolSize: 8,
              data: valid.map((s) => s[1]),
              label: { show: true, formatter: (p) => p.value.toFixed(3) },
            },
          ],
        }}
      />
      <Grid head={["K", "轮廓系数", "簇内平方和或跳过原因"]} rows={scores} />
    </div>
  );
}

const LocalReport = memo(function LocalReport({ d, report, title, review }) {
  const { topic, fields, quality, runs, skipped, scores } = report;
  const numeric = fields.find((f) => f.kind === "数值");
  const cat = fields.find((f) => f.kind === "分类");
  return (
    <>
      <section className="panel pad smartBlock">
        <h3>
          <ScanSearch />
          字段识别与质量检查
        </h3>
        <p>
          {topic
            ? "根据字段名推测，数据可能与「" + topic + "」有关。"
            : "仅凭字段名难以确认业务背景，请核对每一行代表的对象。"}
          数值字段 {fields.filter((f) => f.kind === "数值").length} 个，分类字段{" "}
          {fields.filter((f) => f.kind === "分类").length}{" "}
          个。按字段名和取值推测角色，请核实目标与时间顺序。
        </p>
        <div className="metrics">
          {Object.entries(quality).map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <b>{fmt(v)}</b>
            </div>
          ))}
        </div>
        <p>
          各方法仅使用所选列完整且格式有效的记录。重复行与离群值仅作标记，未自动删除。离群值按
          1.5
          倍四分位距识别。自动选列优先使用缺失与类型异常较少的特征，聚类最多选
          12 个，预测最多选 8 个。
        </p>
        <Grid
          head={[
            "字段",
            "推测类型",
            "唯一值",
            "缺失",
            "异常格式",
            "离群",
            "均值",
            "使用建议",
          ]}
          rows={fields.map((f) => [
            f.title,
            f.kind,
            f.unique,
            f.missing,
            f.invalid,
            f.outliers,
            f.avg,
            f.reason + (f.merged ? " · 数值类别已统一" : ""),
          ])}
        />
        {!runs.length && numeric && (
          <>
            <h3>{numeric.title} · 分布</h3>
            <Histogram nums={d.cols[numeric.i].nums} />
          </>
        )}
        {!runs.length && !numeric && cat && (
          <>
            <h3>{cat.title} · 频数</h3>
            <CategoryCounts d={d} field={cat} />
          </>
        )}
      </section>
      {runs.map(({ c, why, result: r, profiles }) => (
        <section
          className="smartBlock pad panel runCard"
          key={c.id}
          id={"run-" + c.id}
        >
          <div className="row">
            <h2>{title(c.id)}</h2>
            <button
              onClick={() => review(c, r)}
              title="将本次参数和结果载入对应方法页，替换该页当前设置"
            >
              载入方法页
              <ArrowUpRight />
            </button>
          </div>
          <p>{why}</p>
          <div>
            {r.target && (
              <b>
                {["chi", "t"].includes(c.id) ? "分组" : "目标"}「{r.target}」　
              </b>
            )}
            所选变量　{r.names.join("、")}
          </div>
          <small>
            有效记录 {fmt(r.n)}　排除缺失 {r.missing}　排除类型异常 {r.invalid}
          </small>
          <div className="metrics">
            {Object.entries(r.metrics).map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <b>{fmt(v)}</b>
              </div>
            ))}
          </div>
          <div className="finding">{r.note}</div>
          <div className={profiles ? "smartPlots" : ""}>
            {profiles && <KCompare scores={scores} />}
            <ResultChart spec={r.chart} />
          </div>
          {profiles ? (
            <>
              <h3>各簇画像 · 原始单位均值</h3>
              <Grid
                head={[
                  "特征",
                  ...profiles.map((p) => p[0] + "（" + p[1] + " 条）"),
                ]}
                rows={r.names.map((s, i) => [
                  s,
                  ...profiles.map((p) => p[i + 2]),
                ])}
              />
            </>
          ) : c.id !== "reg" ? (
            <Grid head={r.header} rows={r.table} />
          ) : (
            <small>在方法页可查看并导出每条测试记录的预测与残差。</small>
          )}
        </section>
      ))}
      {!!skipped.length && (
        <section className="smartBlock panel pad">
          <h3>未运行的方法</h3>
          {skipped.map((s) => (
            <div key={s.id}>
              <b>{title(s.id)}　</b>
              {s.reason}
            </div>
          ))}
        </section>
      )}
      <p>
        本报告用于探索。检验未校正多重比较，关联不能说明因果。预测使用一次留出评估，请检查数据泄漏、独立性和样本代表性。具体参数与明细可在对应方法页复核。
      </p>
    </>
  );
});
function CategoryCounts({ d, field }) {
  const values = new Map();
  d.rows.forEach((r) => {
    const v = r[field.i];
    if (v !== null)
      values.set(categoryKey(v), (values.get(categoryKey(v)) || 0) + 1);
  });
  return <Grid head={["取值", "数量"]} rows={[...values]} />;
}
export function SmartReport({ smart, d, api, settings, title, review }) {
  const { report, progress, error, answer, provider, remaining } = smart.view;
  const custom = api.mode === "custom";
  const ready = custom ? api.url && api.model : online;
  const providerName = custom ? "自定义模型" : "DeepSeek";
  return (
    <>
      {progress && (
        <div className="smartStart panel" role="status">
          <b>{progress}…</b>
          <button onClick={() => smart.cancel()}>停止</button>
        </div>
      )}
      {error && (
        <div className="warn" role="alert">
          {error}
        </div>
      )}
      {!progress && !report && (
        <button className="primary" onClick={() => smart.run()}>
          重新运行本地分析
        </button>
      )}
      {report && (
        <div className="smartReport">
          <section className="panel pad smartBlock smartLead">
            <h3>
              <ChartNoAxesCombined />
              分析概览 · 本地计算
            </h3>
            <h2>
              {fmt(d.rows.length)} 条记录 · {d.cols.length} 个字段 ·{" "}
              {report.runs.length} 项分析
            </h2>
            {report.focus && (
              <p>
                指定方法 · {title(report.focus.id)}　
                {report.focus.y >= 0 && d.cols[report.focus.y].title}
              </p>
            )}
            {d.steps?.length > 0 && <p>清洗记录　{d.steps.join(" → ")}</p>}
            {report.fields.filter((f) => f.priority).length > 1 &&
              !report.focus && (
                <p>
                  发现多个候选数值目标。已避免把其他候选目标直接作为特征。请回到概览选择「更换分析目标」，按业务含义指定输入列。
                </p>
              )}
            {!report.runs.length && (
              <p>
                这份表暂不适合自动建模。请查看未运行原因，回到概览选择「更换分析目标」，或进入方法页手动指定字段。
              </p>
            )}
            {report.runs.map(({ c, result: r }) => {
              const key = {
                t: "p 值",
                chi: "p 值",
                reg: "MAE",
                ols: "调整 R²",
                class: "准确率",
                cluster: "轮廓系数",
              }[c.id];
              return (
                <div key={c.id} className="smartIndex">
                  <b>{title(c.id)}</b>
                  <span>
                    {r.target
                      ? r.target +
                        (["chi", "t"].includes(c.id) ? " × " + r.names[0] : "")
                      : "推荐 K = " + c.k}
                  </span>
                  <strong>
                    {key}　
                    {c.id === "class"
                      ? (r.metrics[key] * 100).toFixed(2) + "%"
                      : fmt(r.metrics[key])}
                  </strong>
                  <button
                    className="bare"
                    onClick={() =>
                      document.getElementById("run-" + c.id).scrollIntoView()
                    }
                  >
                    查看
                  </button>
                </div>
              );
            })}
          </section>
          {answer ? (
            <section className="panel pad smartBlock">
              <h3>
                <Sparkles />
                {provider} 解读
              </h3>
              <div className="answer">{answer}</div>
              <small>
                AI 生成，请对照计算结果复核。
                {remaining != null && (
                  <span className="noExport">今日可用 {remaining} 次</span>
                )}
              </small>
            </section>
          ) : (
            !progress && (
              <div className="panel pad smartBlock noExport">
                <div className="row">
                  <h3>
                    <Sparkles />
                    AI 解读 · 可选
                  </h3>
                  {ready ? (
                    <button
                      className="primary"
                      onClick={() => smart.run(true, report)}
                    >
                      使用 {providerName} 解读
                    </button>
                  ) : (
                    <button className="ai" onClick={settings}>
                      配置 AI 助手
                    </button>
                  )}
                </div>
                <p>
                  点击解读后向{" "}
                  {custom ? api.url || "自定义服务" : "课堂代理和 DeepSeek"}{" "}
                  发送一次字段名和统计摘要，不发送逐行记录。
                  {custom
                    ? "按服务商规则计费。"
                    : online
                      ? "每个公网 IP 每日 10 次，全站每日 50 次。"
                      : "课堂版仅限在线使用。"}
                  {remaining != null && "今日可用 " + remaining + " 次"}
                </p>
                <details>
                  <summary>预览发送内容</summary>
                  <pre>
                    {JSON.stringify(
                      { summary: report.summary, question },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              </div>
            )
          )}
          <LocalReport d={d} report={report} title={title} review={review} />
        </div>
      )}
    </>
  );
}

export function exportReport(d) {
  const source = document.querySelector(".smartReport");
  const copy = source.cloneNode(true);
  const originals = source.querySelectorAll("canvas");
  copy.querySelectorAll("canvas").forEach((canvas, i) => {
    const img = document.createElement("img");
    img.src = originals[i].toDataURL();
    img.alt = "分析图表";
    canvas.closest(".chartCanvas").replaceWith(img);
  });
  copy.querySelectorAll("button,.noExport").forEach((el) => el.remove());
  const h = document.createElement("h1");
  h.textContent = "Statloom · 智能分析报告";
  const label = document.createElement("p");
  label.textContent =
    d.name +
    (d.example ? " · 示例数据" : "") +
    " · " +
    new Date().toLocaleString("zh-CN");
  const doc =
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:"><title>Statloom 智能分析报告</title><style>' +
    document.querySelector("head style").textContent +
    "</style><body><article>" +
    h.outerHTML +
    label.outerHTML +
    copy.outerHTML +
    "</article></body></html>";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([doc], { type: "text/html;charset=utf-8" }),
  );
  a.download = "Statloom-智能分析报告.html";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
