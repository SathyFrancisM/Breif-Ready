import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
process.env.NODE_ENV = "test";
const { AnalysisSchema, InputSchema, normalizeAndVerify, app } = await import("../src/index.js");

function analysis(overrides: Record<string, unknown> = {}) {
  return {
    projectOverview: "A website project.",
    requirements: [],
    missingDecisions: [],
    clientQuestions: [],
    ...overrides,
  };
}

test("validates message length and structured analysis shape", () => {
  assert.equal(InputSchema.safeParse({ message: "Too short" }).success, false);
  assert.equal(InputSchema.safeParse({ message: "A sufficiently detailed client request." }).success, true);
  assert.equal(InputSchema.safeParse({ message: "x".repeat(12001) }).success, false);
  assert.equal(AnalysisSchema.safeParse(analysis()).success, true);
  assert.equal(AnalysisSchema.safeParse(analysis({ requirements: [{ title: "Bad status", category: "Scope", status: "maybe", evidence: "x", reason: "", suggestedClarification: "" }] })).success, false);
});

test("rejects evidence that is not an exact substring of the message", () => {
  const parsed = AnalysisSchema.parse(analysis({
    requirements: [{ title: "Website", category: "Pages and scope", status: "confirmed", evidence: "website!", reason: "Explicitly requested.", suggestedClarification: "" }],
  }));
  assert.throws(() => normalizeAndVerify(parsed, "Build a website for my shop."), /quote could not be verified/);
});

test("demotes unsupported confirmed items and flags the human review", () => {
  const parsed = AnalysisSchema.parse(analysis({
    requirements: [{ title: "Online payment", category: "Functionality", status: "confirmed", evidence: "online ordering", reason: "The client requests online payment.", suggestedClarification: "" }],
  }));
  const result = normalizeAndVerify(parsed, "Add online ordering to a bakery website.");
  assert.equal(result.requirements[0].status, "unclear");
  assert.match(result.reviewFlags.join(" "), /changed to unclear/);
});

test("independently detects vague words and preserves exact spelling in evidence", () => {
  const parsed = AnalysisSchema.parse(analysis());
  const result = normalizeAndVerify(parsed, "Please make a Modern website and launch it quickly.");
  const modern = result.requirements.find((item) => item.title.startsWith("Modern"));
  const quickly = result.requirements.find((item) => item.title.startsWith("quickly"));
  assert.equal(modern?.status, "unclear");
  assert.equal(modern?.evidence, "Modern");
  assert.equal(quickly?.evidence, "quickly");
  assert.match(quickly?.suggestedClarification ?? "", /date/i);
});

test("keeps broad pages unresolved when the client only asks for a website", () => {
  const parsed = AnalysisSchema.parse(analysis({
    missingDecisions: [{ title: "Pages", category: "Pages and scope", reason: "No page list.", suggestedQuestion: "Which pages should be included?" }],
  }));
  const result = normalizeAndVerify(parsed, "Build a website for my bakery.");
  assert.equal(result.missingDecisions.some((item) => item.category === "Pages and scope"), true);
  assert.equal(result.missingDecisions.length, 11);
});

test("does not claim a missing budget when a concrete budget is stated", () => {
  const parsed = AnalysisSchema.parse(analysis({
    missingDecisions: [{ title: "Budget", category: "Budget", reason: "No budget.", suggestedQuestion: "What is the budget?" }],
  }));
  const result = normalizeAndVerify(parsed, "Build a site with a $500 budget.");
  assert.equal(result.missingDecisions.some((item) => item.category === "Budget"), false);
});

test("keeps payment method and fulfilment decisions open even when ordering is confirmed", () => {
  const parsed = AnalysisSchema.parse(analysis({
    requirements: [{ title: "Online ordering", category: "Functionality", status: "confirmed", evidence: "online ordering", reason: "Explicitly requested.", suggestedClarification: "" }],
    missingDecisions: [
      { title: "Payment methods", category: "Functionality", reason: "The payment method is not specified.", suggestedQuestion: "Which payment methods should be offered?" },
      { title: "Pickup or delivery", category: "Functionality", reason: "The fulfilment approach is not specified.", suggestedQuestion: "Will customers pick up or receive delivery?" },
    ],
  }));
  const result = normalizeAndVerify(parsed, "Add online ordering to my bakery website.");
  assert.deepEqual(result.missingDecisions.map((item) => item.title), ["Payment methods", "Pickup or delivery", "Website pages", "Content ownership", "Design references", "Deadline", "Budget", "Hosting", "Domain", "Revisions", "Client approvals", "Definition of done"]);
});

test("recovers omitted fixed decision areas without duplicating identified decisions", () => {
  const parsed = AnalysisSchema.parse(analysis({
    requirements: [{ title: "Bakery website", category: "Pages and scope", status: "confirmed", evidence: "website for my bakery", reason: "Explicitly requested.", suggestedClarification: "" }],
    missingDecisions: [{ title: "Payment methods", category: "Functionality", reason: "Unspecified.", suggestedQuestion: "Which payment methods?" }],
  }));
  const result = normalizeAndVerify(parsed, "Build a website for my bakery with online ordering.");
  assert.equal(result.missingDecisions.filter((item) => item.title === "Payment methods").length, 1);
  assert.equal(result.missingDecisions.some((item) => item.title === "Website pages"), true);
  assert.equal(result.missingDecisions.some((item) => item.title === "Functionality"), false);
});

test("flags repeated statements for human review", () => {
  const parsed = AnalysisSchema.parse(analysis());
  const result = normalizeAndVerify(parsed, "Build a bakery site. Build a bakery site.");
  assert.match(result.reviewFlags.join(" "), /repeats one or more statements/);
});

test("serves verified live analysis and fails closed on fabricated AI evidence", async (context) => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => new Promise<void>((resolve) => server.close(() => resolve())));

  const address = server.address();
  assert.ok(address && typeof address === "object");
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.LLM_API_KEY;
  const originalBase = process.env.LLM_BASE_URL;
  process.env.LLM_API_KEY = "unit-test-key";
  process.env.LLM_BASE_URL = "https://provider.test/v1";
  let evidence = "bakery website";
  let providerStatus = 200;
  let providerContent: string | null = null;
  globalThis.fetch = async (input, init) => {
    if (String(input) !== "https://provider.test/v1/chat/completions") return originalFetch(input, init);
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer unit-test-key");
    const output = {
      projectOverview: "A bakery website; delivery timing needs clarification.",
      requirements: [{ title: "Bakery website", category: "Pages and scope", status: "confirmed", evidence, reason: "Explicitly requested.", suggestedClarification: "" }],
      missingDecisions: [{ title: "Pages", category: "Pages and scope", reason: "No page list.", suggestedQuestion: "Which pages should be included?" }],
      clientQuestions: [{ question: "What is the target delivery date?", priority: "high", reason: "“Quickly” is not a date.", relatedRequirement: "Delivery timing" }],
    };
    return new Response(JSON.stringify({ choices: [{ message: { content: providerContent ?? JSON.stringify(output) } }] }), { status: providerStatus });
  };

  try {
    const endpoint = `http://127.0.0.1:${address.port}/api/analyze`;
    const overlong = await originalFetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "x".repeat(12001) }) });
    assert.equal(overlong.status, 400);
    const originalMessage = "  Build a bakery website quickly.  ";
    const good = await originalFetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: originalMessage }) });
    const response = await good.json() as { originalMessage: string; analysis: { requirements: { status: string; evidence: string }[]; missingDecisions: { title: string }[] } };
    assert.equal(good.status, 200);
    assert.equal(response.originalMessage, originalMessage);
    assert.equal(response.analysis.requirements.find((item) => item.evidence === "quickly")?.status, "unclear");
    assert.equal(response.analysis.requirements.find((item) => item.evidence === "bakery website")?.status, "confirmed");
    assert.equal(response.analysis.missingDecisions.some((item) => item.title === "Pages"), true);
    assert.equal(response.analysis.missingDecisions.some((item) => item.title === "Website pages"), false);

    evidence = "not in the client's message";
    const fabricated = await originalFetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "Build a bakery website quickly." }) });
    assert.equal(fabricated.status, 502);
    assert.match((await fabricated.json() as { error: string }).error, /quote could not be verified/);

    evidence = "bakery website";
    providerContent = "not valid JSON";
    const invalidJson = await originalFetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "Build a bakery website quickly." }) });
    assert.equal(invalidJson.status, 502);
    assert.match((await invalidJson.json() as { error: string }).error, /not valid JSON/);

    providerContent = null;
    providerStatus = 503;
    const outage = await originalFetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "Build a bakery website quickly." }) });
    assert.equal(outage.status, 502);
    assert.match((await outage.json() as { error: string }).error, /could not complete this analysis/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.LLM_API_KEY; else process.env.LLM_API_KEY = originalKey;
    if (originalBase === undefined) delete process.env.LLM_BASE_URL; else process.env.LLM_BASE_URL = originalBase;
  }
});
