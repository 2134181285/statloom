import test from "node:test";
import assert from "node:assert/strict";
import { handle, takeSlot } from "../proxy/gateway.js";
const origin = "https://2134181285.github.io";
const client = "192.0.2.1",
  other = "2001:db8::1";
const example = { summary: { 记录数: 6 }, question: "统计说明" };
function gateway() {
  let slots;
  let sent = [];
  const env = {
    DEEPSEEK_API_KEY: "placeholder",
    QUOTA: {
      getByName(name) {
        assert.equal(name, "public-v1");
        return {
          take(ip, check) {
            const { next, ...answer } = takeSlot(slots, 1000, ip, check);
            if (next) slots = next;
            return answer;
          },
        };
      },
    },
  };
  const call = async (
    body = example,
    ip = client,
    from = origin,
    upstream = 200,
  ) => {
    const request = new Request("https://example.org/ask", {
      method: "POST",
      headers: {
        Origin: from,
        "CF-Connecting-IP": ip,
        "X-Forwarded-For": "203.0.113.42",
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
test("拒绝错误来源、缺失来源 IP、越权消息和超大请求", async () => {
  const { sent, call } = gateway();
  assert.equal(
    (await call(example, other, "https://other.example")).status,
    403,
  );
  assert.equal((await call(example, "")).status, 503);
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
test("免码检查不计次，分 IP 限流，不能覆盖上游模型和输出限制", async () => {
  const { sent, call } = gateway();
  for (let i = 0; i < 6; i++)
    assert.equal((await call({ check: true })).status, 200);
  for (let i = 0; i < 3; i++)
    assert.equal(
      (await call({ ...example, model: "other", max_tokens: 9999 })).status,
      200,
    );
  assert.equal((await call()).status, 429);
  assert.equal((await call(example, other)).status, 200);
  assert.equal(sent.length, 4);
  const { url, options } = sent[0];
  assert.equal(url, "https://api.deepseek.com/chat/completions");
  assert.equal(options.redirect, "manual");
  assert.ok(!JSON.stringify(options).includes(client));
  assert.equal(JSON.parse(options.body).model, "deepseek-flash");
  assert.equal(JSON.parse(options.body).max_tokens, 1200);
});
test("每日 10 次、全站 50 次，零点重置且保留滚动分钟限制", () => {
  const midnight = Date.parse("2026-12-11T16:00:00Z");
  let state;
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 5; j++) {
      state = takeSlot(state, midnight - (10 - i) * 60000, "ip" + j).next;
      assert.ok(state);
      if (i === 9 && j === 0)
        assert.equal(
          takeSlot(state, midnight - 59000, "ip0").error,
          "daily_limit",
        );
    }
  }
  assert.equal(takeSlot(state, midnight - 1, "new").error, "site_limit");
  assert.equal(takeSlot(state, midnight, "ip0").remaining, 9);
  let burst;
  for (let i = 0; i < 3; i++)
    burst = takeSlot(burst, midnight - 1000, client).next;
  assert.equal(takeSlot(burst, midnight, client).error, "minute_limit");
  assert.equal(takeSlot(burst, midnight + 59000, client).remaining, 9);
});
test("并发请求必须通过计数器，额度服务故障时不请求上游", async () => {
  const { call, sent } = gateway();
  const responses = await Promise.all(Array.from({ length: 8 }, () => call()));
  assert.equal(responses.filter((r) => r.status === 200).length, 3);
  assert.equal(sent.length, 3);
  const req = new Request("https://example.org/ask", {
    method: "POST",
    headers: {
      Origin: origin,
      "CF-Connecting-IP": client,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(example),
  });
  const bad = await handle(req, { DEEPSEEK_API_KEY: "mock" }, () =>
    sent.push({}),
  );
  assert.equal(bad.status, 503);
  assert.equal(sent.length, 3);
});
test("上游错误只返回限定的错误信息", async () => {
  const { call } = gateway();
  const r = await call(example, other, origin, 402);
  assert.equal(r.status, 502);
  const body = await r.json();
  assert.equal(body.error, "balance");
  assert.equal(body.remaining, 9);
  assert.ok(!JSON.stringify(body).includes("placeholder"));
});
