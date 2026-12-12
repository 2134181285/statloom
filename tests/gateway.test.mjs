import test from "node:test";
import assert from "node:assert/strict";
import { handle, takeSlot } from "../proxy/gateway.js";
const origin = "https://2134181285.github.io";
const owner = "x".repeat(24),
  teacher = "y".repeat(24);
const example = { summary: { 记录数: 6 }, question: "统计说明" };
function gateway() {
  const slots = new Map();
  let sent = [];
  const env = {
    OWNER_CODE: owner,
    TEACHER_CODE: teacher,
    DEEPSEEK_API_KEY: "placeholder",
    QUOTA: {
      getByName(role) {
        return {
          take() {
            const { next, ...answer } = takeSlot(slots.get(role), 1000);
            if (next) slots.set(role, next);
            return answer;
          },
        };
      },
    },
  };
  const call = async (
    body = example,
    token = owner,
    from = origin,
    upstream = 200,
  ) => {
    const request = new Request("https://example.org/ask", {
      method: "POST",
      headers: {
        Origin: from,
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return handle(request, env, async (url, options) => {
      sent.push({ url, options });
      return Response.json(
        { choices: [{ message: { content: "模型回答" } }] },
        { status: upstream },
      );
    });
  };
  return { sent, call };
}
test("拒绝错误来源、错误访问码、越权消息和超大请求", async () => {
  const { sent, call } = gateway();
  assert.equal(
    (await call(example, teacher, "https://other.example")).status,
    403,
  );
  assert.equal((await call(example, "wrong")).status, 401);
  assert.equal(
    (await call({ ...example, history: [{ role: "system", content: "hi" }] }))
      .status,
    400,
  );
  assert.equal(
    (await call({ ...example, summary: { a: "a".repeat(6001) } })).status,
    413,
  );
  assert.equal(
    (await call({ ...example, question: "a".repeat(25000) })).status,
    400,
  );
  assert.equal(sent.length, 0);
});
test("访问码检查不计次，两码独立，不能覆盖上游模型和输出限制", async () => {
  const { sent, call } = gateway();
  for (let i = 0; i < 6; i++)
    assert.equal((await call({ check: true })).status, 200);
  for (let i = 0; i < 3; i++)
    assert.equal(
      (await call({ ...example, model: "other", max_tokens: 9999 })).status,
      200,
    );
  assert.equal((await call()).status, 429);
  assert.equal((await call(example, teacher)).status, 200);
  assert.equal(sent.length, 4);
  const { url, options } = sent[0];
  assert.equal(url, "https://api.deepseek.com/chat/completions");
  assert.equal(options.redirect, "manual");
  assert.ok(!JSON.stringify(options).includes(owner));
  assert.equal(JSON.parse(options.body).model, "deepseek-flash");
  assert.equal(JSON.parse(options.body).max_tokens, 1200);
});
test("20 次每日上限按北京时间重置，滚动分钟限制在午夜保留", () => {
  let slot,
    now = Date.parse("2026-12-11T15:40:00Z");
  for (let i = 0; i < 20; i++) slot = takeSlot(slot, now + i * 60000).next;
  assert.equal(takeSlot(slot, now + 1199999).error, "daily_limit");
  assert.equal(takeSlot(slot, now + 1200000).remaining, 19);
  const midnight = now + 1200000;
  let state;
  for (let i = 0; i < 3; i++) state = takeSlot(state, midnight - 1000).next;
  assert.equal(takeSlot(state, midnight).error, "minute_limit");
  assert.equal(takeSlot(state, midnight + 60000).remaining, 19);
});
test("上游错误只返回限定的错误信息", async () => {
  const { call } = gateway();
  const r = await call(example, teacher, origin, 402);
  assert.equal(r.status, 502);
  const body = await r.json();
  assert.equal(body.error, "balance");
  assert.equal(body.remaining, 19);
  assert.ok(!JSON.stringify(body).includes("placeholder"));
});
