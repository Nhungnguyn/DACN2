// Actual Chrome + Expo UI with HTTP fixtures. No Neon, real auth or AI provider.
// Build with EXPO_PUBLIC_WEB_API_URL=http://127.0.0.1:18100 into dist-phase5-e2e.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.join(project, "dist-phase5-e2e");
const run = path.resolve(project, "../backend/.test-artifacts", `flashcard-ui-${randomUUID()}`);
await mkdir(run, { recursive: true });
const origin = "http://127.0.0.1:18101";
const fixtureUser = { id: randomUUID(), email: "fixture@example.com", display_name: "UI Fixture", role: "student", is_active: true };
const now = new Date().toISOString();
const cards = Array.from({ length: 4 }, (_, index) => ({
  id: randomUUID(), deck_id: randomUUID(), question: `UI question ${index + 1}`, answer: `UI answer ${index + 1}`,
  topic: null, source_document_id: null, source_chunk_id: null, source_page: null,
  due_at: now, created_at: now, updated_at: now, interval_minutes: 0, repetitions: 0, lapses: 0, version: 0,
}));
let enabled = true;
const recorded = new Map();
const posts = [];
let failedFirst = false;
let api, web, chrome, socket;
let nextId = 0;
const pending = new Map();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function until(check, name) {
  const end = Date.now() + 25000;
  while (Date.now() < end) { const result = await check(); if (result) return result; await sleep(150); }
  throw new Error(`Timeout: ${name}`);
}
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 45000);
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error("Browser evaluation failed");
  return result.result?.value;
}
const text = () => evaluate("document.body.innerText");
const waitText = value => until(async () => (await text())?.includes(value), value);
async function click(label) {
  const found = await evaluate(`(() => { const e=[...document.querySelectorAll('[role="button"],button')].find(e=>e.textContent.trim()===${JSON.stringify(label)} || e.getAttribute('aria-label')===${JSON.stringify(label)}); if(!e || e.getAttribute('aria-disabled')==='true') return false; e.scrollIntoView({block:'center'}); e.click(); return true; })()`);
  assert.ok(found, `Missing enabled button: ${label}`);
  await sleep(100);
}
async function shot(name) {
  const result = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(path.join(run, name), Buffer.from(result.data, "base64"));
}
try {
  for (const port of [18100, 18101, 18102]) {
    const probe = createServer();
    await new Promise((resolve, reject) => probe.once("error", reject).listen(port, "127.0.0.1", resolve));
    await new Promise(resolve => probe.close(resolve));
  }
  api = createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Headers", "authorization,content-type");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    const json = (status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    const pathname = new URL(req.url, origin).pathname;
    if (pathname === "/auth/refresh") return json(200, { access_token: "flashcard-browser-fixture", token_type: "bearer", expires_in: 900, refresh_token: null, user: fixtureUser });
    if (req.headers.authorization !== "Bearer flashcard-browser-fixture") return json(401, { detail: "Fixture authentication required" });
    if (pathname === "/auth/me") return json(200, fixtureUser);
    if (pathname === "/flashcards/status") return json(200, { enabled, ai_suggestions_enabled: false, message: "Fixture: chờ duyệt migration" });
    if (pathname === "/flashcards/cards") return json(200, cards.filter(item => !recorded.has(item.id)));
    if (/^\/flashcards\/cards\/[^/]+\/reviews$/.test(pathname) && req.method === "POST") {
      const parts = []; for await (const part of req) parts.push(part);
      const payload = JSON.parse(Buffer.concat(parts).toString());
      posts.push(payload);
      const cardId = pathname.split("/")[3];
      if (recorded.has(cardId)) assert.deepEqual(payload, recorded.get(cardId).input);
      else recorded.set(cardId, { input: payload, id: randomUUID() });
      if (!failedFirst) { failedFirst = true; return json(503, { detail: "Fixture: thử gửi lại cùng kết quả" }); }
      return json(200, { id: recorded.get(cardId).id, card_id: cardId, rating: payload.rating, card_version: payload.expected_version,
        question_snapshot: cards.find(item => item.id === cardId).question, previous_due_at: now, next_due_at: now, interval_minutes: 1440, reviewed_at: now });
    }
    if (pathname === "/subjects" || pathname === "/documents") return json(200, []);
    if (pathname === "/library/overview") return json(200, { subject_count: 0, document_count: 0, ready_document_count: 0, recent_documents: [] });
    return json(404, { detail: "Unknown fixture endpoint" });
  });
  await new Promise(resolve => api.listen(18100, "127.0.0.1", resolve));
  web = createServer(async (req, res) => {
    try {
      let target = path.resolve(site, "." + decodeURIComponent(new URL(req.url, origin).pathname));
      if (!target.startsWith(site + path.sep) && target !== site) return res.writeHead(403).end();
      let body;
      try { body = await readFile(target); } catch { target = path.join(site, "index.html"); body = await readFile(target); }
      const mime = { ".js": "text/javascript", ".html": "text/html", ".png": "image/png", ".css": "text/css", ".ico": "image/x-icon" }[path.extname(target)] ?? "application/octet-stream";
      res.writeHead(200, { "Content-Type": mime }).end(body);
    } catch { res.writeHead(500).end(); }
  });
  await new Promise(resolve => web.listen(18101, "127.0.0.1", resolve));
  chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", "--disable-background-networking", "--disable-component-update", "--remote-debugging-port=18102", "--remote-debugging-address=127.0.0.1", `--user-data-dir=${path.join(run, "chrome-profile")}`, "--no-first-run", "--disable-default-apps", "--window-size=500,960", "about:blank"], { windowsHide: true, stdio: "ignore" });
  const target = await until(async () => { try { return (await (await fetch("http://127.0.0.1:18102/json")).json()).find(page => page.type === "page"); } catch { return false; } }, "Chrome");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  socket.addEventListener("message", event => { const value = JSON.parse(event.data); if (value.id) { const request = pending.get(value.id); pending.delete(value.id); value.error ? request?.reject(new Error(value.error.message)) : request?.resolve(value.result); } });
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send("Page.navigate", { url: origin + "/flashcards/review" });
  const grades = ["Nhớ", "Khó", "Dễ", "Quên"];
  for (let index = 0; index < cards.length; index++) {
    await waitText(cards[index].question);
    assert.ok(!(await text()).includes(cards[index].answer), "Answer should be hidden before flipping");
    await click("Lật thẻ để xem đáp án");
    await waitText(cards[index].answer);
    for (const label of grades) assert.ok((await text()).includes(label));
    if (index === 0) {
      assert.ok(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "Phone viewport must not overflow");
      await shot("review-revealed.png");
    }
    await click(grades[index]);
    if (index === 0) { await waitText("Gửi lại kết quả: Nhớ"); await click("Gửi lại kết quả: Nhớ"); }
  }
  await waitText("Đã hết thẻ đến hạn trong lượt này");
  assert.equal(recorded.size, 4); assert.equal(posts.length, 5);
  assert.deepEqual(posts[0], posts[1], "Retry must preserve idempotency key, grade and card version");
  await shot("review-complete.png");
  enabled = false;
  await send("Page.navigate", { url: origin + "/flashcards/review" });
  await waitText("Tính năng đang được hoàn thiện.");
  assert.ok(!/migration|schema|database/i.test(await text()));
  assert.ok(!(await text()).includes("UI question"));
  console.log("PASS: actual browser flip, four ratings, retry payload, due-empty state, 390px viewport and feature gate.");
  console.log("HTTP fixtures only. PostgreSQL, real Authentication and Expo Go remain NOT TESTED.");
  console.log("Screenshots:", path.relative(project, run));
} catch (error) {
  if (socket?.readyState === WebSocket.OPEN) await shot("failure.png").catch(() => {});
  console.error("Flashcard UI test failed:", error.message);
  console.error("Artifacts:", path.relative(project, run));
  process.exitCode = 1;
} finally {
  if (socket?.readyState === WebSocket.OPEN) await send("Browser.close").catch(() => {});
  socket?.close(); chrome?.kill();
  if (api) await new Promise(resolve => api.close(resolve));
  if (web) await new Promise(resolve => web.close(resolve));
}
