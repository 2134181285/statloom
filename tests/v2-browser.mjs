import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import fs from "node:fs";
import assert from "node:assert/strict";
import { demo, csv } from "../src/data.js";
fs.mkdirSync("tmp", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 1.5,
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(8500);
  const url = "https://2134181285.github.io/statloom/";
  if (!process.argv[2])
    await p.route(url, (r) =>
      r.fulfill({
        contentType: "text/html",
        body: fs.readFileSync("docs/index.html"),
      }),
    );
  await p.route("https://**.workers.dev/**", (r) => r.abort());
  await p.goto(process.argv[2] || url, { timeout: 50000 });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const up = async (rows) => {
    await click("导入数据");
    await p
      .locator("input[type=file]")
      .setInputFiles({
        name: "演示数据.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(csv(rows)),
      });
    await p.locator(".dialog").waitFor({ state: "hidden" });
  };
  const shot = async (name, sel) => {
    await p.waitForTimeout(250);
    await (sel ? p.locator(sel) : p).screenshot({
      path: "tmp/v2-" + name + ".png",
    });
  };
  const width = async () =>
    assert.ok(
      await p.evaluate(() => document.body.scrollWidth <= innerWidth + 1),
    );
  await p.locator(".graphs canvas").first().waitFor();
  await shot("home");
  await click("描述统计");
  await shot("stats", "section.lab");
  assert.equal(await p.locator(".lab tbody tr").count(), 4);
  const wait = p.waitForEvent("download");
  await click("导出统计");
  assert.match(
    fs.readFileSync(await (await wait).path(), "utf8"),
    /样本标准差/,
  );
  await click("相关性热力图");
  await p.locator(".heatTable td button").nth(3).click();
  await shot("heat", "section.heat");
  assert.match(await p.locator(".finding").innerText(), /有效 360/);
  await p.setViewportSize({ width: 390, height: 844 });
  await width();
  await shot("mobile");
  await p.setViewportSize({ width: 1280, height: 900 });
  await click("预测性回归");
  await click("运行分析");
  await p.locator(".chart canvas").waitFor();
  await shot("reg", ".chart");
  await click("数据概览");
  await p.getByLabel("分析目的").selectOption("class");
  await shot("goal", ".smartStart");
  await click("AI 一键智能分析");
  await p.locator("#run-class").waitFor();
  assert.equal(await p.locator(".runCard").count(), 1);
  await click("数据概览");
  await click("更换分析目标");
  await p.getByLabel("分析目的").selectOption("cluster");
  await click("AI 一键智能分析");
  await p.locator(".smartPlots").waitFor();
  await shot("cluster", ".smartPlots");
  const typo = demo();
  typo[1][7] = "填错";
  await up(typo);
  await click("数据清洗");
  await click("填错 · 1");
  await p.getByPlaceholder("输入正确类别").fill("否");
  await click("预览变更");
  await p.locator("article .lab").nth(1).waitFor();
  await shot("clean", "article");
  await click("确认应用");
  await p.getByText(/合并或更正类别 · 1 条/).waitFor();
  p.once("dialog", (d) => d.accept());
  await click("恢复原表");
  await p.getByText("填错 · 1").waitFor();
  await up([
    ["组", "得分"],
    ["1", 21],
    ["1.0", 33],
    ["2", 50],
    ["2.0", 58],
  ]);
  await click("t 检验");
  await click("运行分析");
  await p.locator(".metrics").waitFor();
  assert.match(await p.locator(".metrics").innerText(), /-27/);
  await p.getByRole("checkbox").check();
  await click("运行分析");
  await p.getByRole("alert").waitFor();
  assert.match(await p.getByRole("alert").innerText(), /4 个/);
  await up([
    ["学生编号", "年龄", "学习时间", "成绩", "是否及格"],
    ...Array.from({ length: 60 }, (_, i) => [
      10001 + i,
      18 + (i % 13),
      100 + (i % 17),
      10 + ((i * 37) % 95),
      +(10 + ((i * 37) % 95) >= 60),
    ]),
  ]);
  await click("解释性回归");
  assert.equal(await p.locator("select").first().inputValue(), "3");
  assert.deepEqual(await p.locator(".chips .on").allTextContents(), [
    "年龄",
    "学习时间",
  ]);
  await up([
    ["学号", "平时成绩", "期末成绩", "总成绩"],
    ...Array.from({ length: 55 }, (_, i) => [
      5000 + i,
      70 + (i % 22),
      63 + (i % 29),
      68 + (i % 24),
    ]),
  ]);
  await p.getByLabel("分析目的").selectOption("ols");
  await click("平时成绩");
  await click("期末成绩");
  await click("AI 一键智能分析");
  await p.locator("#run-ols").waitFor();
  assert.match(await p.locator(".smartLead").innerText(), /总成绩/);
  if (process.env.CUSTOMERS_CSV) {
    await p.context().setOffline(true);
    await click("导入数据");
    await p
      .locator("input[type=file]")
      .setInputFiles(process.env.CUSTOMERS_CSV);
    await p.locator(".dialog").waitFor({ state: "hidden" });
    await click("AI 一键智能分析");
    await p.locator(".smartPlots").waitFor();
    await shot("hotel", ".smartPlots");
    assert.match(await p.locator(".smartLead").innerText(), /0.25679/);
  }
  assert.deepEqual(errors, []);
  console.log("V2 browser checks OK");
} finally {
  await browser.close();
}
