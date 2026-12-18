// Signs in interactively. Credentials and response bodies are only handled by Chrome.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const origin = "http://localhost:8081";
const api = "http://localhost:18000";
const documentId = process.env.STUDYAI_DEFENSE_DOCUMENT;
assert.match(documentId ?? "", /^[0-9a-f-]{36}$/);
assert.equal(process.env.STUDYAI_DEFENSE_APPROVED, "1");
const root = fileURLToPath(new URL("../../backend/.test-artifacts/", import.meta.url));
const resume = process.env.STUDYAI_DEFENSE_RESUME;
if (resume) assert.match(resume, /^defense-chrome-[0-9a-f-]{36}$/);
const summaryOnly = process.env.STUDYAI_DEFENSE_SUMMARY_ONLY === "1";
const verifyOnly = process.env.STUDYAI_DEFENSE_VERIFY_ONLY === "1";
const artifacts = path.join(root, resume ?? `defense-chrome-${randomUUID()}`);
await mkdir(artifacts, { recursive: true });
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [
  ...(verifyOnly ? ["--headless=new"] : []),
  "--remote-debugging-port=0", "--no-first-run", "--disable-default-apps", "--disable-background-networking",
  `--user-data-dir=${path.join(artifacts, "profile")}`, origin,
], { stdio: ["ignore", "ignore", "pipe"] });
let cdpPort, ws, nextId = 0;
let aiSupported = false;
const pending = new Map();
const responses = [];
const checks = {};
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
chrome.stderr.on("data", value => {
  cdpPort ??= value.toString().match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)?.[1];
});
async function wait(label, condition, timeout = 25000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await condition();
    if (result) return result;
    await pause(150);
  }
  throw new Error(label);
}
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(method)); }, 15000);
    pending.set(id, { resolve, reject, timer });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const response = await send("Runtime.evaluate", { expression, returnByValue: true, userGesture: true });
  if (response.exceptionDetails) throw new Error("Chrome evaluation failed.");
  return response.result.value;
}
const body = () => evaluate("document.body.innerText");
const waitText = label => wait(label, async () => (await body()).includes(label));
const route = value => send("Page.navigate", { url: origin + value });
const button = label => `[...document.querySelectorAll('[role=button],[role=tab],button,a')].find(e=>e.getClientRects().length&&!e.closest('[aria-hidden=true]')&&(e.textContent.trim()===${JSON.stringify(label)}||e.getAttribute('aria-label')===${JSON.stringify(label)}))`;
const click = label => wait(label, () => evaluate(`(()=>{const e=${button(label)};if(!e||e.matches(':disabled,[aria-disabled=true]'))return false;e.scrollIntoView();e.click();return true;})()`));
async function fill(label, value) {
  const selector = `[...document.querySelectorAll('input,textarea')].find(e=>e.getClientRects().length&&e.getAttribute('aria-label')===${JSON.stringify(label)})`;
  await wait(label, () => evaluate(`(()=>{const e=${selector};if(!e)return false;e.focus();e.select();return true;})()`));
  await send("Input.insertText", { text: value });
  await wait(label, () => evaluate(`(${selector})?.value===${JSON.stringify(value)}`));
}
async function response(prefix, method, after, expected = 200) {
  const delivery = await wait(`${method} ${prefix}`, () => responses.slice(after).find(item =>
    item.url.startsWith(api + prefix) && item.method === method && item.done), 100000);
  assert.equal(delivery.status, expected, `${method} ${prefix} returned HTTP ${delivery.status}`);
  if (expected === 204) return;
  const result = await send("Network.getResponseBody", { requestId: delivery.id });
  return JSON.parse(result.base64Encoded ? Buffer.from(result.body, "base64").toString("utf8") : result.body);
}
async function shot(name) {
  const result = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(path.join(artifacts, name + ".png"), Buffer.from(result.data, "base64"));
}

try {
  await wait("Chrome DevTools", () => cdpPort);
  const pages = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
  const page = pages.find(item => item.type === "page" && item.url.startsWith(origin));
  assert.ok(page, "StudyAI Chrome tab missing");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener("open", resolve, { once: true }); ws.addEventListener("error", reject, { once: true }); });
  const methods = new Map();
  ws.addEventListener("message", event => {
    const item = JSON.parse(event.data);
    const command = pending.get(item.id);
    if (command) {
      clearTimeout(command.timer);
      pending.delete(item.id);
      if (item.error) command.reject(new Error("Chrome DevTools command rejected"));
      else command.resolve(item.result);
    }
    if (item.method === "Network.requestWillBeSent") methods.set(item.params.requestId, item.params.request.method);
    if (item.method === "Network.responseReceived" && item.params.response.url.startsWith(api)) {
      responses.push({ id: item.params.requestId, url: item.params.response.url,
        method: methods.get(item.params.requestId), status: item.params.response.status });
    }
    if (item.method === "Network.loadingFinished") {
      const itemResponse = responses.findLast(result => result.id === item.params.requestId);
      if (itemResponse) itemResponse.done = true;
    }
  });
  await send("Network.enable");
  console.log("Chrome ready for the owner to sign in.");
  await wait("Owner sign-in", async () => {
    try {
      const content = await body();
      return content.includes("Chào ") && content.includes("Gia sư AI");
    } catch {
      return false;
    }
  }, 300000);
  checks.login = "PASS";
  let start = responses.length;
  await route(`/documents/${documentId}`);
  const document = await response(`/documents/${documentId}`, "GET", start);
  assert.equal(document.title, "Báo cáo ĐACN 1");
  assert.equal(document.chunk_count, 102);
  assert.equal(document.embedded_chunk_count, 102);
  checks.ownerPdf = "PASS";
  await waitText(document.title);
  await shot("pdf");
  await click("Mở PDF");
  await wait("Protected original PDF", () => responses.some(result => result.url === `${api}/documents/${documentId}/file` && result.status === 200));
  await send("Page.bringToFront");
  checks.openPdf = "PASS";
  console.log("Owner PDF and 102 indexes verified. Waiting for the approved backend.");
  await wait("Guarded backend ready", async () => {
    try { return (await (await fetch(api + "/openapi.json")).json()).paths?.["/test/gemini-demo/status"]; }
    catch { return false; }
  }, 300000);
  if (verifyOnly) {
    await route("/");
    await waitText("Hội thoại gần đây");
    const previous = await wait("Saved defense conversation", () => evaluate(`[...document.querySelectorAll('[aria-label^="Mở hội thoại "]')].find(item=>
      item.getAttribute('aria-label').includes('tiền xử lý email'))?.getAttribute('aria-label')`));
    await click(previous);
    await waitText("Theo báo cáo, tiền xử lý văn bản email có vai trò gì");
    await waitText("Phiên Gemini đã dừng sau lỗi nhà cung cấp");
    const citation = await wait("Saved citation", () => evaluate(`[...document.querySelectorAll('[aria-label^="Mở nguồn "]')].find(item=>
      item.getAttribute("aria-label").includes("Báo cáo ĐACN 1"))?.getAttribute("aria-label")`));
    const openedAt = responses.length;
    await click(citation);
    await wait("Protected citation page", () => responses.slice(openedAt).some(result =>
      result.url.startsWith(`${api}/documents/${documentId}/file?page=`) && result.status === 200));
    await send("Page.bringToFront");
    await shot("chat-restored");
    checks.chatRestart = "PASS";
  } else {
  if (!summaryOnly) {
  await route(`/documents/${documentId}`);
  await waitText(document.title);
  start = responses.length;
  await click("Hỏi AI về tài liệu này");
  const status = await response("/chat/status", "GET", start);
  assert.ok(status.enabled && status.configured && status.automatic_indexing);
  aiSupported = true;
  const ask = async question => {
    await fill("Câu hỏi cho StudyAI", question);
    const cursor = responses.length;
    await click("Gửi");
    const answer = await response("/chat/ask", "POST", cursor);
    assert.ok(answer.answer.trim().length > 30 && answer.citations.length > 0);
    assert.ok(answer.citations.every(cite => cite.document_id === documentId && cite.page_start > 0 && cite.page_end <= 59));
    await waitText(answer.answer.slice(0, 35));
    return answer;
  };
  const first = await ask("Báo cáo mô tả những bước tiền xử lý email trước khi phát hiện thư rác như thế nào? Hãy giải thích ngắn gọn theo đúng đoạn có nguồn.");
  checks.chat = { pages: first.citations.map(cite => cite.page_start) };
  await shot("chat");
  await route(`/chat?conversationId=${first.conversation_id}`);
  await waitText(first.answer.slice(0, 35));
  const second = await ask("Theo báo cáo, tiền xử lý văn bản email có vai trò gì trong việc phát hiện thư rác? Chỉ trả lời khi tìm được căn cứ.");
  assert.equal(second.conversation_id, first.conversation_id);
  checks.chatFollowUp = { pages: second.citations.map(cite => cite.page_start) };
  await route(`/documents/${documentId}`);
  await waitText(document.title);
  await click("Tạo bài kiểm tra bằng AI");
  await fill("Tên bộ đề", "Bảo vệ · 5 câu từ Báo cáo ĐACN 1");
  await fill("Trang đầu (tùy chọn)", "17");
  await fill("Trang cuối (tùy chọn)", "19");
  start = responses.length;
  await click("Yêu cầu đề xuất AI");
  const draft = await response(`/documents/${documentId}/quiz-suggestions`, "POST", start);
  assert.equal(draft.questions.length, 5);
  assert.ok(draft.questions.every(q => q.options.length === 4 && q.explanation?.trim() && q.source_page >= 17 && q.source_page <= 19));
  await shot("quiz-generated");
  await click("Lưu bộ đề và mở bài làm");
  await waitText("Nộp bài để chấm điểm");
  const examRoute = await evaluate("location.pathname");
  for (let index = 0; index < 5; index++) {
    const current = await body();
    const question = draft.questions.find(item => current.includes(item.prompt));
    assert.ok(question, "Current screen has a generated question");
    const answer = index === 0 ? (question.correct_index + 1) % 4 : question.correct_index;
    await click(`${String.fromCharCode(65 + answer)}. ${question.options[answer]}`);
    if (index < 4) await click("Câu tiếp →");
  }
  start = responses.length;
  await click("Nộp bài để chấm điểm");
  await click("Xác nhận nộp bài");
  const result = await response("/quizzes/", "POST", start);
  assert.equal(result.score, 4);
  assert.equal(result.total, 5);
  await waitText("Kết quả bài làm");
  const resultsRoute = await evaluate("location.pathname");
  await shot("quiz-score");
  await route(examRoute);
  await waitText("Nộp bài để chấm điểm");
  await route(resultsRoute);
  await waitText("Kết quả bài làm");
  checks.quiz = { questions: 5, score: result.score, restored: true };
  }
  await route(`/learning/summary/${documentId}`);
  await click("Khoảng trang");
  await fill("Trang đầu (tùy chọn)", "17");
  await fill("Trang cuối (tùy chọn)", "19");
  start = responses.length;
  await click("Chuẩn bị phạm vi tóm tắt");
  const prepared = await response(`/documents/${documentId}/summaries`, "POST", start, 201);
  assert.equal(prepared.maximum_calls, 1, "Short summary must fit the authorized budget");
  start = responses.length;
  await click("Chỉ xử lý một phần AI");
  const summary = await response(`/summaries/${prepared.id}/advance`, "POST", start);
  assert.equal(summary.status, "completed");
  assert.ok(summary.sections.length && summary.sections.every(section =>
    section.sources.length && section.sources.every(source => source.page_start >= 17 && source.page_end <= 19)));
  await waitText("Đã có bản tóm tắt cuối");
  await shot("summary");
  checks.summary = { sections: summary.sections.length, range: [17, 19] };
  }
} catch (error) {
  checks.error = error.message;
  if (ws?.readyState === WebSocket.OPEN) await shot("blocked").catch(() => {});
  process.exitCode = 1;
} finally {
  await writeFile(path.join(artifacts, verifyOnly ? "restart-result.json" : summaryOnly ? "summary-result.json" : "result.json"), JSON.stringify({ aiSupported, checks }, null, 2));
  console.log(JSON.stringify({ aiSupported, checks, artifacts }, null, 2));
  ws?.close();
  chrome.kill();
}
