import React, { useRef, useEffect } from "react";
import * as E from "echarts/core";
import { BarChart, ScatterChart, PieChart, LineChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
E.use([
  BarChart,
  ScatterChart,
  PieChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  CanvasRenderer,
]);
export const colors = [
  "#6556e8",
  "#28b6a0",
  "#ffb659",
  "#86a9ff",
  "#ee81a4",
  "#9273bf",
  "#4d7d9c",
];
export const fmt = (v) =>
  typeof v !== "number"
    ? (v ?? "—")
    : !Number.isFinite(v)
      ? "—"
      : v !== 0 && Math.abs(v) < 0.0001
        ? v.toExponential(4)
        : Number(v.toFixed(5)).toLocaleString("en-US", {
            maximumFractionDigits: 5,
          });
export function Chart({ option, height = 220 }) {
  const el = useRef();
  useEffect(() => {
    const chart = E.init(el.current);
    chart.setOption({
      animation: false,
      color: colors,
      textStyle: {
        fontFamily: "Microsoft YaHei, sans-serif",
        color: "#73798f",
        fontSize: 12,
      },
      tooltip: { trigger: "item", renderMode: "richText", confine: true },
      ...option,
    });
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(el.current);
    return () => {
      resize.disconnect();
      chart.dispose();
    };
  }, [option]);
  return (
    <div
      className="chartCanvas"
      ref={el}
      style={{ height, width: "100%", minWidth: 0 }}
    />
  );
}
const axis = {
  axisTick: { show: false },
  axisLine: { show: false },
  axisLabel: { color: "#82889a", fontSize: 11 },
  splitLine: { lineStyle: { type: "dashed", color: "#e7e9f2" } },
};
const grid = { left: 9, right: 19, top: 15, bottom: 6, containLabel: true };
export function Histogram({ nums }) {
  if (!nums.length) return <p>没有可用的数值</p>;
  const lo = Math.min(...nums),
    hi = Math.max(...nums),
    n = hi === lo ? 1 : Math.min(18, Math.ceil(Math.sqrt(nums.length)));
  const step = (hi - lo) / n || 1,
    bins = Array(n).fill(0);
  nums.forEach((v) => bins[Math.min(n - 1, Math.floor((v - lo) / step))]++);
  const labels = bins.map((_, i) => fmt(+(lo + i * step).toPrecision(3)));
  const max = Math.max(...bins);
  return (
    <Chart
      option={{
        grid,
        xAxis: {
          ...axis,
          type: "category",
          data: labels,
          splitLine: { show: false },
        },
        yAxis: { ...axis, type: "value", minInterval: 1 },
        tooltip: {
          trigger: "axis",
          renderMode: "richText",
          confine: true,
          formatter: (a) => {
            let i = a[0].dataIndex;
            return (
              fmt(lo + i * step) +
              " – " +
              fmt(lo + (i + 1) * step) +
              "\n频数  " +
              bins[i]
            );
          },
        },
        series: [
          {
            type: "bar",
            barWidth: "72%",
            itemStyle: {
              borderRadius: [5, 5, 0, 0],
              color: (p) =>
                p.value === max
                  ? "#5945db"
                  : "rgba(109,91,234," + (0.36 + (0.56 * p.value) / max) + ")",
            },
            data: bins,
          },
        ],
      }}
    />
  );
}
export function Donut({ rows, index }) {
  const counts = new Map();
  rows.forEach((r) => {
    let k = String(r[index] ?? "（缺失）");
    counts.set(k, (counts.get(k) || 0) + 1);
  });
  const entries = [...counts].sort((a, b) => b[1] - a[1]);
  const list =
    entries.length > 5
      ? [
          ...entries.slice(0, 4),
          ["其他（合并）", entries.slice(4).reduce((s, a) => s + a[1], 0)],
        ]
      : entries;
  return (
    <div className="donut">
      <div>
        <Chart
          option={{
            series: [
              {
                type: "pie",
                radius: ["65%", "88%"],
                padAngle: 2,
                label: { show: false },
                itemStyle: { borderRadius: 4 },
                data: list.map(([name, value]) => ({ name, value })),
              },
            ],
          }}
        />
        <strong>
          {fmt(rows.length)}
          <small>总记录数</small>
        </strong>
      </div>
      <section>
        {list.map(([name, v], i) => (
          <div className="legend" key={i}>
            <i style={{ background: colors[i] }} />
            <span title={name}>{name}</span>
            <b>{((100 * v) / rows.length).toFixed(1)}%</b>
          </div>
        ))}
      </section>
    </div>
  );
}
export function ResultChart({ spec: s }) {
  const scatter = s.type === "scatter",
    multi = s.groups || s.series;
  let series = scatter
    ? (s.groups || [{ data: s.data, name: "样本" }]).map((g) => ({
        ...g,
        type: "scatter",
        symbolSize: 7,
        itemStyle: { opacity: 0.7 },
      }))
    : (s.series || [{ name: "均值", data: s.values }]).map((g) => ({
        ...g,
        type: "bar",
        stack: "total",
        barMaxWidth: 68,
      }));
  if (s.diag) {
    let v = s.data.flat();
    series.push({
      type: "line",
      name: "理想值",
      data: [Math.min(...v), Math.max(...v)].map((x) => [x, x]),
      symbol: "none",
      lineStyle: { type: "dashed", color: colors[1] },
    });
  }
  const ax = {
    ...axis,
    nameLocation: "middle",
    nameGap: 32,
    nameTextStyle: { color: "#73798f" },
  };
  return (
    <section className="panel chart">
      <h3>{s.title}</h3>
      <Chart
        height={330}
        option={{
          legend: multi ? { type: "scroll", top: 5 } : undefined,
          grid: {
            ...grid,
            top: multi ? 50 : 20,
            left: 40,
            bottom: 35,
            right: 28,
          },
          xAxis: {
            ...ax,
            type: scatter ? "value" : "category",
            data: s.labels,
            scale: scatter,
            name: s.axis?.[0],
            axisLabel: { ...axis.axisLabel, width: 90, overflow: "truncate" },
          },
          yAxis: {
            ...ax,
            type: "value",
            scale: scatter,
            name: s.axis?.[1],
            nameGap: 55,
          },
          series,
        }}
      />
    </section>
  );
}
