import test from "node:test";
import assert from "node:assert/strict";
import { analyzeLead, createServer, improveDraft } from "../src/server.js";

test("urgent lead is prioritized", () => {
  const result = analyzeLead({
    name: "Sam",
    message: "We need urgent help today."
  });
  assert.equal(result.priority, "urgent");
  assert.equal(result.intent, "question");
  assert.match(result.draft, /Sam/);
});

test("sales intent is detected", () => {
  const result = analyzeLead({
    name: "Alex",
    message: "Please send a quote and schedule a demo."
  });
  assert.equal(result.priority, "normal");
  assert.equal(result.intent, "sales");
});

test("spam is excluded from draft responses", () => {
  const result = analyzeLead({
    message: "Free bitcoin with cheap traffic and SEO guarantee."
  });
  assert.equal(result.priority, "spam");
  assert.equal(result.draft, "");
});

test("health endpoint responds", async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("draft improvement is deterministic without provider credentials", async () => {
  const lead = analyzeLead({ name: "Alex", message: "Please send a quote." });
  assert.equal(await improveDraft(lead), lead.draft);
});

test("localized sales drafts are supported", () => {
  const spanish = analyzeLead({
    name: "Alex",
    message: "Necesito cotización y una demo.",
    locale: "es"
  });
  assert.equal(spanish.locale, "es");
  assert.match(spanish.draft, /Alex/);
});
