import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import * as XLSX from "@e965/xlsx";
import { demo } from "../src/data.js";
mkdirSync("tmp", { recursive: true });
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "chrome",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  page.setDefaultTimeout(7000);
  await page.goto(process.argv[2] || pathToFileURL("docs/index.html").href, {
    timeout: 60000,
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const shot = (name) => page.screenshot({ path: "tmp/" + name + ".png" });
  await page.locator("canvas").first().waitFor();
  await shot("desktop");
  for (const method of [
    "t 检验",
    "卡方检验",
    "解释性回归",
    "预测性回归",
    "分类模型",
    "聚类分析",
  ]) {
    await click(method);
    await click("运行分析");
    await page.locator(".metrics").waitFor();
    console.log(method, await page.locator(".metrics").innerText());
    if (method === "分类模型") {
      for (const input of await page.locator(".predict input").all())
        await input.fill("15");
      await click("预测类别");
      await page.locator(".predict strong").waitFor();
    }
    if (method === "预测性回归") await shot("model");
    await page.locator(".chart canvas").waitFor();
    if (["预测性回归", "聚类分析", "t 检验", "分类模型"].includes(method)) {
      const name = {
        预测性回归: "reg",
        聚类分析: "cluster",
        "t 检验": "tt",
        分类模型: "cls",
      }[method];
      await page.locator(".chart").screenshot({ path: "tmp/" + name + ".png" });
    }
    if (method === "聚类分析") {
      const wait = page.waitForEvent("download");
      await click("导出结果");
      const f = await wait;
      assert.equal(f.suggestedFilename(), "聚类分析.csv");
    }
  }
  await click("AI 助手");
  await page.route("https://example.org/v1/chat/completions", async (route) => {
    const req = route.request().postDataJSON();
    assert.ok(!JSON.stringify(req).includes("U1001"));
    await route.fulfill({
      json: { choices: [{ message: { content: "模拟响应成功" } }] },
    });
  });
  await click("自定义接口");
  const fields = page.locator(".dialog input");
  await fields.nth(0).fill("https://example.org/v1/chat/completions");
  await fields.nth(1).fill("mock");
  await page.locator("textarea").fill("请解释");
  await click("发送问题");
  await page.getByText("模拟响应成功", { exact: true }).waitFor();
  await click("关闭");
  await click("导入数据");
  const book = XLSX.utils.book_new();
  const matrix = demo();
  matrix[1][3] = null;
  matrix[2][3] = "错";
  for (let name of ["表一", "表二"])
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(matrix), name);
  await page.locator("input[type=file]").setInputFiles({
    name: "sample.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
  });
  await click("表二");
  await page.getByText(/1 个缺失值和 1 个/).waitFor();
  await click("解释性回归");
  await click("运行分析");
  await page.getByText(/有效 358 条/).waitFor();
  await click("导入数据");
  await page.locator("input[type=file]").setInputFiles("docs/电商用户行为.csv");
  await page.locator(".dialog").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".stat b").first().innerText(), "360");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await shot("phone");
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await click("切换导航");
  await click("数据管理");
  await click("字段统计");
  assert.deepEqual(errors, []);
  console.log("browser test OK");
} finally {
  await browser.close();
}
