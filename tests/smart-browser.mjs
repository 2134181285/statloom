import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import fs from "node:fs";
fs.mkdirSync("tmp", { recursive: true });
const url = "https://2134181285.github.io/statloom/";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 920 } });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const screenshot = (name) =>
    p.screenshot({ path: "tmp/smart-" + name + ".png" });
  const checkWidth = async () =>
    assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  const upload = async (file) => {
    await click("导入数据");
    await p.locator("input[type=file]").setInputFiles(file);
    await p.locator(".dialog").waitFor({ state: "hidden" });
    await p.locator(".smartStart").waitFor();
  };
  const code = "x".repeat(24);
  let count = 0;
  if (!process.argv[2])
    await p.route(url, (r) =>
      r.fulfill({
        contentType: "text/html",
        body: fs.readFileSync("docs/index.html"),
      }),
    );
  await p.route(
    "https://statloom-ai-2134181285.statloom.workers.dev/**",
    async (route) => {
      const req = route.request(),
        body = req.postDataJSON();
      assert.equal(req.headers().authorization, "Bearer " + code);
      assert.equal(body.summary.记录数, 360);
      assert.equal(body.summary.分析.length, 6);
      assert.ok(
        !/U1001|普通会员|自然搜索|电商用户行为|xxxxxx/.test(req.postData()),
      );
      assert.ok(req.postDataBuffer().length < 24576);
      count++;
      await route.fulfill({
        status: count === 1 ? 429 : 200,
        json:
          count === 1
            ? { error: "minute_limit", remaining: 19 }
            : {
                answer: "模拟综合解读 <img src=x onerror=alert(1)>",
                remaining: 18,
              },
      });
    },
  );
  await p.goto(process.argv[2] || url, { timeout: 60000 });
  await p.locator(".smartStart").waitFor();
  await screenshot("start");
  await click("AI 一键智能分析");
  await p.locator("#run-cluster canvas").first().waitFor();
  assert.equal(count, 0);
  assert.equal(await p.locator(".runCard").count(), 6);
  await screenshot("local");
  await p.locator("#run-cluster").scrollIntoViewIfNeeded();
  await screenshot("cluster");
  await p.locator("#run-cluster button").click();
  assert.match(await p.locator(".metrics").innerText(), /0.37416/);
  await click("智能分析");
  await click("配置 AI 助手");
  await p.getByPlaceholder("输入个人码或教师码，无需 API Key").fill(code);
  await click("关闭");
  await click("使用 DeepSeek 解读");
  await p.getByRole("alert").waitFor();
  assert.equal(await p.locator(".runCard").count(), 6);
  await click("使用 DeepSeek 解读");
  await p.locator(".answer").waitFor();
  assert.equal(count, 2);
  const pending = p.waitForEvent("download");
  await click("导出报告");
  const download = await pending;
  const html = fs.readFileSync(await download.path(), "utf8");
  assert.ok(
    !html.includes(code) &&
      !html.includes("<script") &&
      !html.includes("U1001"),
  );
  await download.saveAs("tmp/smart-report.html");
  const file = await browser.newPage();
  await file.goto(pathToFileURL("tmp/smart-report.html").href);
  assert.equal(await file.locator("img").count(), 7);
  assert.ok(
    await file.evaluate(() =>
      [...document.images].every((img) => img.naturalWidth > 0),
    ),
  );
  assert.ok((await file.locator("body").innerText()).includes("模拟综合解读"));
  await file.pdf({
    path: "tmp/smart-report.pdf",
    format: "A4",
    margin: { top: "15mm", right: "12mm", bottom: "15mm", left: "12mm" },
  });
  await file.close();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(250);
  await screenshot("phone");
  await checkWidth();
  await upload("docs/电商用户行为.csv");
  assert.equal(await p.locator("input[type=checkbox]").isChecked(), false);
  await p.getByRole("checkbox").check();
  await click("AI 一键智能分析");
  await p.locator(".answer").waitFor();
  assert.equal(count, 3);
  await checkWidth();
  await upload({
    name: "unknown.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id,备注,空列\n1,abcdef,\n2,ghijkl,"),
  });
  await click("AI 一键智能分析");
  await p.getByText(/暂不适合自动建模/).waitFor();
  await checkWidth();
  assert.equal(count, 3);
  if (process.env.CUSTOMERS_CSV) {
    await p.context().setOffline(true);
    await p.setViewportSize({ width: 1366, height: 920 });
    await upload(process.env.CUSTOMERS_CSV);
    await click("AI 一键智能分析");
    await p
      .getByText(/轮廓系数.*0.25679/)
      .first()
      .waitFor();
    await screenshot("hotel");
    assert.equal(count, 3);
  }
  assert.deepEqual(errors, []);
  console.log(
    "Smart local, manual handoff, mocked AI, consent, fallback, export, mobile and new data OK",
  );
} finally {
  await browser.close();
}
