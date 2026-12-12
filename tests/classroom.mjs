import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
const url = "https://2134181285.github.io/statloom/";
const worker = "https://statloom-ai-2134181285.statloom.workers.dev/ask";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const code = "x".repeat(24);
  let count = 0;
  await p.route(url, (r) =>
    r.fulfill({
      contentType: "text/html",
      body: fs.readFileSync("docs/index.html"),
    }),
  );
  await p.route(worker, async (route) => {
    const req = route.request(),
      payload = req.postDataJSON();
    assert.equal(req.headers().authorization, "Bearer " + code);
    assert.ok(
      !req.postData().includes(code) && !req.postData().includes("U1001"),
    );
    assert.equal(payload.history.length, count * 2);
    assert.equal(payload.summary.记录数, 360);
    count++;
    await route.fulfill({
      json: { remaining: 20 - count, answer: "回答 " + count },
    });
  });
  await p.goto(url);
  await click("解释性回归");
  await click("运行分析");
  await p.locator(".metrics").waitFor();
  await click("AI 助手");
  const field = p.getByPlaceholder("输入个人码或教师码，无需 API Key");
  await field.fill("sk-" + code);
  await click("解读结果");
  await click("发送问题");
  await p.getByRole("alert").waitFor();
  assert.equal(count, 0);
  await field.fill(code);
  await click("解读结果");
  await click("发送问题");
  await p.getByText("回答 1", { exact: true }).waitFor();
  await p.screenshot({ path: "tmp/ai-desktop.png" });
  await p.locator("textarea").fill("再讲讲");
  await click("发送问题");
  await p.getByText("回答 2", { exact: true }).waitFor();
  assert.equal(count, 2);
  const pending = p.waitForEvent("download");
  await click("导出问答");
  const download = await pending;
  const output = fs.readFileSync(await download.path(), "utf8");
  assert.ok(output.includes("回答 2") && !output.includes(code));
  await p.setViewportSize({ width: 390, height: 844 });
  await p.screenshot({ path: "tmp/ai-phone.png" });
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await click("清空设置");
  assert.equal(await field.inputValue(), "");
  assert.equal(await p.locator(".msg").count(), 0);
  console.log("Classroom UX, privacy and history OK");
} finally {
  await browser.close();
}
