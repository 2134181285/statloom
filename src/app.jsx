import { Clean, Explore, Warnings } from "./Lab.jsx";
import { plan, suggested } from "./auto.js";
import { Brush, Grid3X3, Sigma } from "lucide-react";
import Assistant, { blankApi } from "./Assistant.jsx";
import { SmartStart, SmartReport, useSmart, exportReport } from "./Smart.jsx";
import React, { useState as state, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Table2,
  Columns3,
  ShieldCheck,
  Upload,
  Download,
  Sparkles,
  CircleHelp,
  PanelLeft,
  ChevronRight,
  ChevronLeft,
  ChevronsUpDown,
  FileSpreadsheet,
  ChartNoAxesCombined,
  ChartScatter,
  Network,
  Grid2X2,
  Split,
  GitFork,
  Hash,
  Type,
  X,
  Check,
  Search,
  Play,
  Database,
  Settings2,
  Rows3,
  Menu,
  Printer,
  BookOpen,
} from "lucide-react";
import { dataset, demo, csv, numeric } from "./data.js";
import { classify, mean } from "./engine.js";
import { Histogram, Donut, ResultChart, fmt } from "./charts.jsx";
const pages = [
  ["home", "数据概览", LayoutDashboard],
  ["data", "数据管理", Table2],
  ["t", "t 检验", Split, "比较两个独立组的均值，判断差异是否显著。"],
  ["chi", "卡方检验", Grid2X2, "用 Pearson 卡方检验判断两个分类变量是否独立。"],
  [
    "ols",
    "解释性回归",
    ChartScatter,
    "用最小二乘法估计各特征与目标变量的关系。",
  ],
  [
    "reg",
    "预测性回归",
    ChartNoAxesCombined,
    "训练线性回归模型，在留出测试集上评估预测误差。",
  ],
  ["class", "分类模型", GitFork, "使用 K 近邻分类器预测类别，支持新样本预测。"],
  [
    "cluster",
    "聚类分析",
    Network,
    "使用 K-means++ 初始化，根据特征相似度发现群体。",
  ],
];
const example = () => dataset(demo(), "电商用户行为.csv", true);
const extra = [
  ["clean", "数据清洗", Brush],
  ["summary", "描述统计", Sigma],
  ["corr", "相关性热力图", Grid3X3],
];
const getPage = (id) =>
  id === "smart"
    ? ["smart", "智能分析报告"]
    : [...pages, ...extra].find((a) => a[0] === id);
const methodTitle = (id) => getPage(id)[1];
function download(name, matrix) {
  const url = URL.createObjectURL(
    new Blob([csv(matrix)], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function job(payload, signal, progress) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(
      new Blob([WORKER_JS], { type: "application/javascript" }),
    );
    const worker = new Worker(url);
    const stop = () => finish("已停止");
    const finish = (e, v) => {
      signal?.removeEventListener("abort", stop);
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      e ? no(Error(e)) : ok(v);
    };
    const timer = setTimeout(
      () => finish("处理超时，请缩小数据量后重试。"),
      payload.auto ? 120000 : 45000,
    );
    signal?.addEventListener("abort", stop, { once: true });
    worker.onmessage = (e) =>
      e.data.progress
        ? progress(e.data.progress)
        : finish(e.data.error, e.data.result);
    worker.onerror = () => finish("计算异常，请检查数据或更换浏览器。");
    worker.postMessage(payload);
  });
}
function Select({ cols, value, set }) {
  return (
    <select value={value} onChange={(e) => set(+e.target.value)}>
      {value < 0 && <option value={-1}>请选择字段</option>}
      {cols.map((c) => (
        <option key={c.i} value={c.i}>
          {c.title}
        </option>
      ))}
    </select>
  );
}
function Table({ header, rows, types, size = 8 }) {
  const [query, Q] = state(""),
    [page, P] = state(0),
    [sort, S] = state([]);
  let list = rows.map((r, i) => i);
  if (query)
    list = list.filter((i) =>
      rows[i].some((v) =>
        String(v ?? "")
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    );
  if (sort.length)
    list.sort((i, k) => {
      let a = rows[i][sort[0]],
        b = rows[k][sort[0]];
      return (
        sort[1] *
        (numeric(a) && numeric(b)
          ? a - b
          : String(a).localeCompare(String(b), "zh"))
      );
    });
  const last = Math.max(0, Math.ceil(list.length / size) - 1),
    p = Math.min(page, last);
  return (
    <>
      <div className="tabletools">
        <div className="search">
          <Search size={16} />
          <input
            placeholder="搜索数据"
            value={query}
            onChange={(e) => {
              Q(e.target.value);
              P(0);
            }}
          />
        </div>
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>#</th>
              {header.map((h, i) => (
                <th key={i}>
                  <button
                    className="bare"
                    onClick={() => {
                      S([i, sort[0] === i ? -sort[1] : 1]);
                      P(0);
                    }}
                  >
                    {types &&
                      (types[i].number ? (
                        <Hash size={14} />
                      ) : (
                        <Type size={14} />
                      ))}
                    {h}
                    {sort[0] === i ? (
                      sort[1] > 0 ? (
                        " ↑"
                      ) : (
                        " ↓"
                      )
                    ) : (
                      <ChevronsUpDown size={13} />
                    )}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.slice(p * size, p * size + size).map((i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                {rows[i].map((v, k) => (
                  <td key={k} title={String(v ?? "缺失")}>
                    {v == null ? (
                      <em>缺失</em>
                    ) : types?.[k]?.number && !numeric(v) ? (
                      <em>{v}</em>
                    ) : types ? (
                      String(v)
                    ) : (
                      fmt(v)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <span>共 {fmt(list.length)} 条记录</span>
        <button aria-label="上一页" disabled={!p} onClick={() => P(p - 1)}>
          <ChevronLeft />
        </button>
        {p + 1} / {last + 1}
        <button
          aria-label="下一页"
          disabled={p === last}
          onClick={() => P(p + 1)}
        >
          <ChevronRight />
        </button>
      </div>
    </>
  );
}
function Preview({ data: d, full }) {
  const [tab, T] = state(0);
  return (
    <section className="panel table">
      <div className="tabs">
        <button className={tab ? "" : "sel"} onClick={() => T(0)}>
          数据预览
        </button>
        <button className={tab ? "sel" : ""} onClick={() => T(1)}>
          字段统计
        </button>
      </div>
      {tab ? (
        <Table
          key="stats"
          header={[
            "字段名",
            "识别类型",
            "唯一值（分组口径）",
            "缺失",
            "类型异常",
            "离群值",
            "均值",
            "最小值",
            "最大值",
          ]}
          rows={d.cols.map((c) => [
            c.title,
            c.number ? "数值" : "类别 / 文本",
            c.unique,
            c.missing,
            c.invalid,
            c.number ? c.outliers : "—",
            ...(c.number
              ? [mean(c.nums), Math.min(...c.nums), Math.max(...c.nums)]
              : ["—", "—", "—"]),
          ])}
        />
      ) : (
        <Table
          key="raw"
          size={full ? 15 : 6}
          header={d.cols.map((c) => c.title)}
          rows={d.rows}
          types={d.cols}
        />
      )}
    </section>
  );
}
function Overview({ d, full }) {
  const nums = d.cols.filter((c) => c.number);
  const [num, N] = state(d.standard ? 6 : (nums[0]?.i ?? 0)),
    [cat, C] = state(
      d.standard
        ? 2
        : (d.cols.find((c) => c.unique <= 20 && c.unique > 1)?.i ?? 0),
    );
  const missing = d.cols.reduce((s, c) => s + c.missing, 0),
    bad = d.cols.reduce((s, c) => s + c.invalid, 0);
  const cards = [
    ["数据行数", fmt(d.rows.length), Rows3],
    ["字段总数", d.cols.length, Columns3],
    ["数值字段", nums.length, Hash],
    [
      "数据完整率",
      +(100 - (100 * missing) / d.rows.length / d.cols.length).toFixed(2) + "%",
      ShieldCheck,
    ],
  ];
  return (
    <>
      <div className="cards">
        {cards.map(([label, val, Icon], i) => (
          <section className={"panel stat c" + i} key={label}>
            <div>
              <small>{label}</small>
              <b>{val}</b>
            </div>
            <span>
              <Icon size={22} />
            </span>
          </section>
        ))}
      </div>
      {(missing + bad > 0 || full) && (
        <div className="info">
          <ShieldCheck />
          检测到 {missing} 个缺失值和 {bad}{" "}
          个疑似类型异常值。分析仅排除所选字段缺失或类型不匹配的记录，保留原始数据。字段统计用
          1.5 倍四分位距规则标记离群值，不自动剔除。
        </div>
      )}
      {!full && (
        <div className="graphs">
          <section className="panel chart">
            <div className="row">
              <h3>数值分布</h3>
              {nums.length > 0 && <Select cols={nums} value={num} set={N} />}
            </div>
            <Histogram nums={d.cols[num].nums} />
          </section>
          <section className="panel chart">
            <div className="row">
              <h3>类别占比</h3>
              <Select cols={d.cols} value={cat} set={C} />
            </div>
            <Donut rows={d.rows} index={cat} />
          </section>
        </div>
      )}
      <Preview data={d} full={full} />
    </>
  );
}
function Predict({ r }) {
  const [inputs, I] = state([]),
    [result, R] = state();
  return (
    <section className="panel pad">
      <h3>新样本预测</h3>
      <form
        className="predict"
        onSubmit={(e) => {
          e.preventDefault();
          R(classify(r.model, inputs.map(Number)));
        }}
      >
        {r.names.map((n, i) => (
          <label key={i}>
            {n}
            <input
              type="number"
              required
              step="any"
              placeholder="输入数值"
              onChange={(e) => {
                let a = inputs.slice();
                a[i] = e.target.value;
                I(a);
                R();
              }}
            />
          </label>
        ))}
        <button className="primary">预测类别</button>
        {result != null && <strong>预测结果　{result}</strong>}
      </form>
    </section>
  );
}
function Analysis({
  plan: selection,
  id,
  d,
  res,
  setRes,
  config: c,
  setConfig,
}) {
  const [err, E] = state(""),
    [busy, B] = state(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const simple = ["chi", "t"].includes(id),
    cl = id === "cluster",
    test = ["reg", "class"].includes(id);
  function change(v) {
    setConfig({ ...c, ...v });
    setRes(null);
    E("");
  }
  const cols = d.cols.filter((a) => a.i !== c.y);
  async function run() {
    B(true);
    E("");
    try {
      const result = await job({ data: d, config: c });
      if (mounted.current) setRes(result);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <>
      <section className="panel pad">
        <h3>
          <Settings2 />
          分析设置
        </h3>
        <fieldset disabled={busy}>
          <div className="fields">
            {!cl && (
              <label>
                {id === "t"
                  ? "分组字段（两组）"
                  : id === "chi"
                    ? "行变量（分类）"
                    : id === "class"
                      ? "目标变量（类别）"
                      : "目标变量（数值）"}
                <Select
                  cols={d.cols}
                  value={c.y}
                  set={(y) => change({ y, x: c.x.filter((i) => i !== y) })}
                />
              </label>
            )}
            {simple && (
              <label>
                {id === "t" ? "观测变量（数值）" : "列变量（分类）"}
                <Select
                  cols={cols}
                  value={c.x[0] ?? -1}
                  set={(v) => change({ x: [v] })}
                />
              </label>
            )}
            {id === "t" && (
              <label>
                双侧独立样本检验
                <select
                  value={+c.pooled}
                  onChange={(e) => change({ pooled: !!+e.target.value })}
                >
                  <option value="0">Welch（不假设等方差）</option>
                  <option value="1">Student（假设等方差）</option>
                </select>
              </label>
            )}
            {test && (
              <label>
                测试集占比
                <select
                  value={c.ratio}
                  onChange={(e) => change({ ratio: +e.target.value })}
                >
                  {[0.1, 0.2, 0.25, 0.3, 0.4].map((v) => (
                    <option key={v} value={v}>
                      {v * 100}%
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(cl || id === "class") && (
              <label>
                {cl ? "簇数 K" : "近邻数 K"}
                <input
                  type="number"
                  min={cl ? 2 : 1}
                  value={cl ? c.k : c.neighbors}
                  onChange={(e) =>
                    change({ [cl ? "k" : "neighbors"]: e.target.value })
                  }
                />
              </label>
            )}
          </div>
          <Warnings plan={selection} config={c} />
          {["t", "chi", "class"].includes(id) &&
            [c.y, ...(id === "chi" ? c.x : [])].some(
              (i) => selection.fields[i]?.merged,
            ) && (
              <label className="literal">
                <input
                  type="checkbox"
                  checked={!!c.literal}
                  onChange={(e) => change({ literal: e.target.checked })}
                />
                按原始文本区分小数格式
              </label>
            )}
          {!simple && (
            <>
              <p>数值特征 · 已选 {c.x.length} 项</p>
              <div className="chips">
                {cols.map((a) => {
                  let on = c.x.includes(a.i);
                  return (
                    <button
                      aria-pressed={on}
                      key={a.i}
                      className={on ? "on" : ""}
                      onClick={() =>
                        change({
                          x: on ? c.x.filter((i) => i !== a.i) : [...c.x, a.i],
                        })
                      }
                    >
                      {on ? <Check /> : a.number ? <Hash /> : <Type />}
                      {a.title}
                    </button>
                  );
                })}
              </div>
            </>
          )}
          <div className="actions">
            <button className="primary" onClick={run}>
              <Play />
              {busy ? "计算中…" : "运行分析"}
            </button>
            <button onClick={() => change(suggested(selection, id))}>
              重置
            </button>
          </div>
        </fieldset>
        {err && (
          <p className="warn" role="alert">
            {err}
          </p>
        )}
      </section>
      {res && (
        <>
          <section className="panel pad">
            <div className="row">
              <h3>分析结果</h3>
              <span>
                有效 {res.n} 条 · 排除缺失 {res.missing} 条 · 类型错误{" "}
                {res.invalid} 条
              </span>
            </div>
            <div className="params">
              {res.target && (
                <span>
                  {id === "t" ? "分组" : id === "chi" ? "行变量" : "目标"} ·{" "}
                  {res.target}　
                </span>
              )}
              <span>
                {id === "chi" ? "列变量" : id === "t" ? "观测" : "特征"} ·{" "}
                {res.names.join("、")}
              </span>
            </div>
            <div className="metrics">
              {Object.entries(res.metrics).map(([k, v]) => (
                <div key={k}>
                  <small>{k}</small>
                  <b>{fmt(v)}</b>
                </div>
              ))}
            </div>
            <div className="info">
              <Sparkles />
              {res.note}
            </div>
          </section>
          {res.model && <Predict r={res} />}
          <ResultChart spec={res.chart} />
          <section className="panel table">
            <h3 className="tabs">
              {id === "class"
                ? "混淆矩阵"
                : id === "chi"
                  ? "列联频数表"
                  : id === "ols"
                    ? "系数估计"
                    : "结果明细"}
            </h3>
            <Table header={res.header} rows={res.table} />
          </section>
        </>
      )}
    </>
  );
}
function Import({ load }) {
  const ref = useRef(),
    [file, F] = state(),
    [sheets, S] = state([]),
    [err, E] = state(""),
    [busy, B] = state(false);
  async function read(f, sheet) {
    if (!f || busy) return;
    F(f);
    B(true);
    E("");
    try {
      if (f.size > 12582912) throw Error("文件不能超过 12 MB。");
      const d = await job({ file: await f.arrayBuffer(), name: f.name, sheet });
      if (d.sheets) S(d.sheets);
      else load(d);
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <>
      <input
        hidden
        type="file"
        ref={ref}
        accept=".csv,.xls,.xlsx"
        onChange={(e) => {
          S([]);
          read(e.target.files[0]);
          e.target.value = "";
        }}
      />
      <button
        className="drop"
        disabled={busy}
        onClick={() => ref.current.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          S([]);
          read(e.dataTransfer.files[0]);
        }}
      >
        <Upload size={32} />
        {busy ? "读取中…" : "点击选择文件，或拖放到这里"}
        <small>CSV、XLS、XLSX · 最大 12 MB</small>
      </button>
      {!!sheets.length && (
        <>
          <h3>选择工作表</h3>
          <div className="chips">
            {sheets.map((s) => (
              <button key={s} onClick={() => read(file, s)}>
                {s}
              </button>
            ))}
          </div>
        </>
      )}
      {err && (
        <p role="alert" className="warn">
          {err}
        </p>
      )}
      <p>
        首行为字段名。最多 5 万行、200 列、100
        万个单元格。新文件读取成功后会替换当前数据并清除分析结果。
      </p>
      <button disabled={busy} onClick={() => load(example())}>
        <Database />
        载入电商示例数据
      </button>
    </>
  );
}
function App() {
  const [d, D] = state(example),
    [id, I] = state("home"),
    [modal, M] = state(""),
    [collapsed, L] = state(false),
    [version, V] = state(0);
  const [api, Api] = state(blankApi);
  const active = useRef(0);
  const [session, U] = state({}),
    [results, R] = state({});
  const [original, backup] = state(null);
  const selection = React.useMemo(() => plan(d), [d]);
  const r = results[id],
    c = session[id] || suggested(selection, id);
  const [, title, , desc] = getPage(id);
  const smart = useSmart(d, api, job, go, methodTitle);
  const reportPage = id === "smart";
  const review = React.useCallback((config, result) => {
    U((p) => ({ ...p, [config.id]: config }));
    R((p) => ({ ...p, [config.id]: result }));
    go(config.id);
  }, []);
  function load(data, clean = false, restore = false) {
    backup(clean && !restore ? original || d : null);
    smart.cancel(true);
    active.current++;
    D(data);
    V((v) => v + 1);
    go(clean ? "clean" : "home");
    M("");
    R({});
    U({});
  }
  function go(key) {
    smart.enable(false);
    I(key);
    M("");
    if (innerWidth <= 850) L(false);
    window.scrollTo(0, 0);
  }
  function save() {
    download(
      r ? title + ".csv" : "数据导出.csv",
      r
        ? [
            [title],
            ["数据集", d.name],
            ["目标", r.target],
            ["所选字段", ...r.names],
            ["参数", JSON.stringify(c)],
            ["有效记录", r.n],
            ["缺失", r.missing],
            ["类型错误", r.invalid],
            ...Object.entries(r.metrics),
            [r.note],
            [],
            r.header,
            ...r.table,
          ]
        : [d.cols.map((a) => a.title), ...d.rows],
    );
  }
  useEffect(() => {
    const key = (e) => {
      if (e.key === "Escape") {
        M("");
        if (innerWidth <= 850) L(false);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className={"app " + (collapsed ? "compact" : "")}>
      <div className="shade" onClick={() => L(false)} />
      <aside>
        <div className="logo">
          <div>
            <i />
            <i />
            <i />
          </div>
          Statloom
        </div>
        <nav>
          {pages.map(([key, label, Icon], i) => (
            <React.Fragment key={key}>
              {i === 2 &&
                extra.map(([k, l, Icon]) => (
                  <button
                    key={k}
                    className={k === id ? "active" : ""}
                    onClick={() => go(k)}
                  >
                    <Icon />
                    {l}
                  </button>
                ))}
              {i === 2 && (
                <button
                  className={reportPage ? "active" : ""}
                  onClick={() =>
                    smart.view.report || smart.view.progress
                      ? go("smart")
                      : smart.run()
                  }
                >
                  <Sparkles />
                  智能分析{smart.view.report && <Check />}
                </button>
              )}
              {[0, 2, 5].includes(i) && (
                <small>
                  {{ 0: "工作空间", 2: "解释性分析", 5: "预测性分析" }[i]}
                </small>
              )}
              <button
                className={key === id ? "active" : ""}
                onClick={() => go(key)}
              >
                <Icon />
                {label}
                {results[key] && <Check size={14} />}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <div className="bottom">
          <button onClick={() => M("使用指南")}>
            <BookOpen />
            使用指南
          </button>
          <div>
            <span>SL</span>
            <b>
              个人工作空间<small>Statloom · v2.0</small>
            </b>
          </div>
        </div>
      </aside>
      <main>
        <header>
          <button
            aria-label="切换导航"
            className="bare"
            onClick={() => L(!collapsed)}
          >
            <PanelLeft />
          </button>
          <span className="crumb">
            分析工作台 <ChevronRight size={15} />
          </span>
          <b>{title}</b>
          <div className="spacer" />
          <span className="secure">
            <i />
            本地计算
          </span>
          <button
            className="bare"
            aria-label="帮助"
            onClick={() => M("使用指南")}
          >
            <CircleHelp />
          </button>
          <button
            className="ai"
            onClick={() => {
              smart.enable(false);
              M("AI 助手");
            }}
          >
            <Sparkles />
            AI 助手
          </button>
        </header>
        <article>
          <div className="heading">
            <div>
              <h1>{title}</h1>
              <div className="filename">
                <FileSpreadsheet size={16} />
                <span title={d.name}>{d.name}</span>
                {d.example && <em>示例数据</em>}
              </div>
            </div>
            <div className="actions">
              {(r || (reportPage && smart.view.report)) && (
                <button onClick={() => window.print()}>
                  <Printer />
                  打印报告
                </button>
              )}
              {reportPage && smart.view.report && (
                <button onClick={() => exportReport(d)}>
                  <Download />
                  导出报告
                </button>
              )}
              {!reportPage && (!desc || r) && (
                <button onClick={save}>
                  <Download />
                  {r ? "导出结果" : "导出数据"}
                </button>
              )}
              <button className="primary" onClick={() => M("导入数据")}>
                <Upload />
                导入数据
              </button>
            </div>
          </div>
          {desc && <p className="desc">{desc}</p>}
          {["home", "data"].includes(id) &&
            selection.fields.some((f) => f.rare?.length) && (
              <div className="auditLine">
                <span>
                  以下字段包含只出现一次的类别，请核对拼写和编码。
                  {selection.fields
                    .filter((f) => f.rare?.length)
                    .map((f) => f.title)
                    .join("、")}
                </span>
                <button onClick={() => go("clean")}>核对类别</button>
              </div>
            )}
          {["home", "data"].includes(id) && (
            <SmartStart
              key={version}
              d={d}
              plan={selection}
              go={go}
              smart={smart}
              api={api}
              settings={() => {
                smart.enable(false);
                M("AI 助手");
              }}
              open={() => go("smart")}
            />
          )}
          {id === "clean" ? (
            <Clean
              key={version}
              d={d}
              original={original}
              plan={selection}
              apply={(next, restore) => load(next, true, restore)}
            />
          ) : ["summary", "corr"].includes(id) ? (
            <Explore
              key={id + version}
              d={d}
              plan={selection}
              mode={id}
              go={go}
              download={download}
            />
          ) : reportPage ? (
            <SmartReport
              d={d}
              smart={smart}
              api={api}
              settings={() => M("AI 助手")}
              title={methodTitle}
              review={review}
            />
          ) : desc ? (
            <Analysis
              plan={selection}
              key={id + version}
              id={id}
              d={d}
              config={c}
              setConfig={(v) => U((p) => ({ ...p, [id]: v }))}
              res={r}
              setRes={(v) => {
                if (version === active.current) R((p) => ({ ...p, [id]: v }));
              }}
            />
          ) : (
            <Overview key={id + version} d={d} full={id === "data"} />
          )}
        </article>
      </main>
      {modal && (
        <div
          className="mask"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) M("");
          }}
        >
          <div className="dialog" role="dialog" aria-label={modal}>
            <div className="row">
              <h2>{modal}</h2>
              <button className="bare" aria-label="关闭" onClick={() => M("")}>
                <X />
              </button>
            </div>
            {modal === "导入数据" ? (
              <Import load={load} />
            ) : modal === "AI 助手" ? (
              <Assistant
                title={title}
                d={d}
                id={id}
                r={r}
                api={api}
                setApi={Api}
                close={() => M("")}
                smartSummary={reportPage ? smart.view.report?.summary : null}
              />
            ) : (
              <>
                <p>
                  导入数据后，点击「AI
                  一键智能分析」。本地规则自动筛选字段，计算适用的方法并生成报告。点击「载入方法页」可替换对应页的设置，调整参数后重新运行。刷新页面将恢复模拟数据。
                </p>
                <p>
                  在线版可在概览直接勾选 DeepSeek
                  解读。问答和解读共用额度，同一公网 IP 每天 10 次、每 60 秒 3
                  次，全站每天 50
                  次，北京时间零点重置。也可先免费生成本地报告，再预览摘要并选择是否发送。导出报告含字段名、图表和统计结果，分享前请检查敏感信息。
                </p>
                <p>
                  在「数据清洗」先预览再确认，随时可恢复本次导入的原表。「描述统计」按列计算四分位数等指标，「相关性热力图」按字段对显示系数和有效数。概览可指定目的、目标和特征，或保持自动推荐。分组默认忽略数字末尾多余的小数零，可在方法页选择原始文本。
                </p>
                {pages.slice(2).map(([key, label, , desc]) => (
                  <p key={key}>
                    <b>{label}　</b>
                    {desc}
                  </p>
                ))}
                <p>
                  回归、分类与聚类的特征应为数值。请勿选择编号、结果衍生列或含有未来信息的字段。分类目标可以是文字。模型不自动填补缺失值。
                </p>
                <button onClick={() => download("电商用户行为.csv", demo())}>
                  <Download />
                  下载模拟数据
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
