import Papa from "papaparse";
import * as XLSX from "@e965/xlsx";
export function random(seed = 42) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export const demoFields = [
  "用户编号",
  "会员类型",
  "获客渠道",
  "月访问次数",
  "浏览时长(分)",
  "加购次数",
  "月消费额(元)",
  "是否复购",
];
export function demo() {
  const rng = random(829),
    rows = [demoFields];
  for (let i = 1; i <= 360; i++) {
    const vip = rng() < 0.39,
      p = rng(),
      channel =
        p < 0.41
          ? "自然搜索"
          : p < 0.69
            ? "社交媒体"
            : p < 0.88
              ? "广告投放"
              : "好友推荐";
    const normal = () =>
      Math.sqrt(-2 * Math.log(1 - rng())) * Math.sin(6.283185307 * rng());
    const visits = Math.max(1, Math.round(12 + 5 * normal() + 4 * vip)),
      minutes = Math.round(Math.max(2, visits * 2.8 + normal() * 14 + 22)),
      cart = Math.max(0, Math.round(2 + visits * 0.43 + normal() * 3));
    const spend = Math.max(
      15,
      60 + 8 * visits + minutes * 1.8 + cart * 25 + 95 * vip + 80 * normal(),
    );
    const again =
      rng() <
      1 / (1 + Math.exp(-(0.09 * visits + 0.2 * cart + 1.1 * vip - 3.15)));
    rows.push([
      "U" + (1000 + i),
      vip ? "高级会员" : "普通会员",
      channel,
      visits,
      minutes,
      cart,
      +spend.toFixed(2),
      again ? "是" : "否",
    ]);
  }
  return rows;
}
export const empty = (v) =>
  v == null ||
  /^(?:|na|n\/a|null|nan|#n\/a|undefined)$/i.test(String(v).trim());
export const numeric = (v) =>
  !empty(v) &&
  /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(String(v).trim()) &&
  Number.isFinite(Number(v));
// Only trim decimal zeros on ordinary, safely represented numeric codes.
// Preserve leading zeros, long identifiers, scientific notation and the original cells.
export function categoryKey(v) {
  const t = String(v);
  if (!/^-?(?:0|[1-9]\d*)\.\d+$/.test(t) || t.length > 16) return t;
  return t.replace(/0+$/, "").replace(/\.$/, "");
}
export function dataset(raw, name, example = false) {
  let a = raw.filter((r) => r.some((v) => !empty(v)));
  if (a.length < 2) throw Error("请保留首行字段名，并提供至少一行有效数据。");
  const w = Math.max(...a.slice(0, 50001).map((r) => r.length));
  if (w > 200 || a.length > 50001 || w * a.length > 1000000)
    throw Error("请将数据拆分至 5 万行、200 列及 100 万个单元格以内。");
  const h = a.shift(),
    seen = new Set();
  const rows = a.map((row) =>
    Array.from({ length: w }, (_, i) =>
      empty(row[i])
        ? null
        : typeof row[i] === "number"
          ? row[i]
          : String(row[i]).trim(),
    ),
  );
  const cols = Array.from({ length: w }, (_, i) => {
    let title = String(h[i] ?? "").trim() || "字段" + (i + 1);
    while (seen.has(title)) title += "_2";
    seen.add(title);
    const arr = rows.map((r) => r[i]).filter((v) => v !== null),
      nums = arr.filter(numeric).map(Number);
    const rawUnique = new Set(arr.map(String)).size,
      unique = new Set(arr.map(categoryKey)).size,
      number = nums.length > 0 && nums.length >= arr.length * 0.8;
    let outliers = 0;
    if (number && nums.length >= 4) {
      const sorted = nums.slice().sort((a, b) => a - b);
      const quantile = (p) => {
        let f = (sorted.length - 1) * p,
          i = Math.floor(f);
        return sorted[i] + (sorted[i + 1] - sorted[i]) * (f - i);
      };
      const q1 = quantile(0.25),
        q3 = quantile(0.75),
        step = 1.5 * (q3 - q1);
      outliers = nums.filter((v) => v < q1 - step || v > q3 + step).length;
    }
    return {
      i,
      title,
      number,
      unique,
      rawUnique,
      outliers,
      missing: rows.length - arr.length,
      invalid: number ? arr.length - nums.length : 0,
      nums,
    };
  });
  return {
    cols,
    rows,
    name,
    example,
    standard:
      cols.length === demoFields.length &&
      cols.every((c, i) => c.title === demoFields[i]),
  };
}
export function parseFile(buf, name, sheet) {
  if (buf.byteLength > 12 * 1024 * 1024)
    throw Error("单个文件不能超过 12 MB。");
  let raw,
    sheets = [];
  if (/\.csv$/i.test(name)) {
    let txt;
    try {
      txt = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    } catch {
      txt = new TextDecoder("gb18030").decode(buf);
    }
    const res = Papa.parse(txt, {
      skipEmptyLines: "greedy",
      dynamicTyping: false,
    });
    if (res.errors.some((e) => e.type === "Quotes"))
      throw Error("CSV 引号不匹配，请核对文件格式。");
    raw = res.data;
  } else if (/\.xlsx?$/i.test(name)) {
    const book = XLSX.read(buf, {
      type: "array",
      sheetRows: 50002,
      cellDates: true,
      cellHTML: false,
    });
    sheets = book.SheetNames;
    if (!sheet && sheets.length > 1) return { sheets };
    const ws = book.Sheets[sheet || sheets[0]];
    const range = XLSX.utils.decode_range(
      ws?.["!fullref"] || ws?.["!ref"] || "A1",
    );
    if (
      range.e.c >= 200 ||
      range.e.r > 50000 ||
      (range.e.c + 1) * (range.e.r + 1) > 1000000
    )
      throw Error("工作表范围过大，请删除多余的行列。");
    raw = XLSX.utils
      .sheet_to_json(ws, { header: 1, defval: null, blankrows: false })
      .map((r) =>
        r.map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v)),
      );
  } else throw Error("支持 .csv、.xls 或 .xlsx 文件。");
  return dataset(raw, name + (sheet ? " · " + sheet : ""));
}
export const csv = (matrix) =>
  "\uFEFF" + Papa.unparse(matrix, { escapeFormulae: true });
