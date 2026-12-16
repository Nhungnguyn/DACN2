// Real StudyAI Expo and FastAPI over localhost. Writes only the dedicated TEST account's records.
import assert from "node:assert/strict";
import {spawn, spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import {mkdir, writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const web = "http://localhost:8081";
const api = "http://localhost:18000";
const backend = fileURLToPath(new URL("../../backend/", import.meta.url));
const run = path.join(backend, ".test-artifacts", `neon-chrome-${randomUUID()}`);
const subject = "Cơ sở dữ liệu — kiểm thử Neon";
const lesson = "Ôn thi cơ sở dữ liệu";
const question = "Khóa chính dùng để làm gì?";
const answer = "Định danh duy nhất mỗi bản ghi.";
const responses = [];
const forbidden = [];
const pending = new Map();
let chrome, socket, chooser, sequence = 0;

async function until(check, label) {
  const deadline = Date.now() + 60000;
  do {
    const value = await check();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 125));
  } while (Date.now() < deadline);
  throw new Error(`Timeout: ${label}`);
}

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Chrome timeout: ${method}`)); }, 15000);
    pending.set(id, {resolve, reject, timer});
    socket.send(JSON.stringify({id, method, params}));
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", {expression, returnByValue:true, userGesture:true});
  assert.ok(!result.exceptionDetails, "Chrome evaluation failed");
  return result.result.value;
}

const contents = () => evaluate("document.body?.innerText ?? ''");
const waitText = text => until(async () => (await contents()).includes(text), text);
const navigate = route => send("Page.navigate", {url:web + route});
const button = label => `[...document.querySelectorAll('button,a,[role=button],[role=tab]')].find(node => node.getClientRects().length && !node.closest('[aria-hidden=true]') && (node.textContent.trim() === ${JSON.stringify(label)} || node.getAttribute('aria-label') === ${JSON.stringify(label)}))`;
const click = label => until(() => evaluate(`(()=>{const n=${button(label)};if(!n || n.matches(':disabled,[aria-disabled=true]'))return false;n.scrollIntoView();n.click();return true})()`), label);

async function fill(label, value) {
  await until(() => evaluate(`(()=>{const n=[...document.querySelectorAll('input,textarea')].find(n=>n.getAttribute('aria-label') === ${JSON.stringify(label)} && n.getClientRects().length && !n.closest('[aria-hidden=true]'));if(!n)return false;n.focus();n.select();return document.activeElement===n})()`), label);
  await send("Input.insertText", {text:value});
  await until(() => evaluate(`[...document.querySelectorAll('input,textarea')].some(n=>
    n.getAttribute('aria-label')===${JSON.stringify(label)}&&n.getClientRects().length&&
    !n.closest('[aria-hidden=true]')&&n.value===${JSON.stringify(value)})`), `saved input ${label}`);
}

async function shot(name) {
  const {data} = await send("Page.captureScreenshot", {format:"png"});
  await writeFile(path.join(run, name), Buffer.from(data, "base64"));
}

try {
  const health = await fetch(`${api}/health`);
  assert.equal(health.status, 200);
  assert.equal((await health.json()).status, "ok");
  await mkdir(run, {recursive:true});
  const pdf = path.join(run, "co-so-du-lieu.pdf");
  const fixture = spawnSync(path.join(backend, ".venv/Scripts/python.exe"), ["-c",
    "from pathlib import Path; import sys; from testing.pdf_fixture import pdf_bytes; Path(sys.argv[1]).write_bytes(pdf_bytes('Primary keys uniquely identify records in a database.'))", pdf],
    {cwd:backend, windowsHide:true, stdio:"ignore"});
  assert.equal(fixture.status, 0);

  chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--remote-debugging-port=0",
    "--disable-default-apps", "--disable-background-networking", "--no-first-run", `--user-data-dir=${path.join(run, "chrome")}`, "about:blank"],
    {windowsHide:true, stdio:["ignore", "ignore", "pipe"]});
  let debug = "";
  chrome.stderr.on("data", chunk => { debug += chunk.toString(); });
  const cdp = await until(() => debug.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)?.[1], "Chrome DevTools");
  const pages = await (await fetch(`http://127.0.0.1:${cdp}/json/list`)).json();
  const target = pages.find(page => page.type === "page");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, {once:true}); socket.addEventListener("error", reject, {once:true}); });
  socket.addEventListener("message", message => {
    const event = JSON.parse(message.data);
    if (event.id) {
      const reply = pending.get(event.id);
      pending.delete(event.id);
      if (reply) {
        clearTimeout(reply.timer);
        if (event.error) reply.reject(new Error(event.error.message));
        else reply.resolve(event.result);
      }
    } else if (event.method === "Page.fileChooserOpened") chooser = event.params.backendNodeId;
    else if (event.method === "Network.responseReceived") responses.push(event.params.response);
    else if (event.method === "Fetch.requestPaused") {
      const {requestId, request, resourceType} = event.params;
      const url = new URL(request.url);
      const studySuggestion = ["GET", "OPTIONS"].includes(request.method) && /^\/study\/plans\/[^/]+\/suggestions$/.test(url.pathname);
      const blockedAiRoute = /^\/(chat\/ask|summaries|test\/gemini)/.test(url.pathname)
        || /\/(index|index-job|quiz-suggestions|suggestions)$/.test(url.pathname);
      const allowedApi = url.origin === api && (!blockedAiRoute || studySuggestion);
      const allowedWeb = url.origin === web && ["GET", "HEAD"].includes(request.method);
      if (allowedApi || allowedWeb) send("Fetch.continueRequest", {requestId}).catch(() => {});
      else {
        forbidden.push({origin:url.origin, resourceType});
        send("Fetch.failRequest", {requestId, errorReason:"BlockedByClient"}).catch(() => {});
      }
    }
  });

  await send("Page.enable");
  await send("Page.setInterceptFileChooserDialog", {enabled:true});
  await send("Network.enable");
  await send("Fetch.enable", {patterns:[{urlPattern:"http://*"}, {urlPattern:"https://*"}]});
  await send("Emulation.setDeviceMetricsOverride", {width:390, height:844, deviceScaleFactor:1, mobile:true});
  await navigate("/");
  await click("Chưa có tài khoản? Đăng ký");
  await fill("Tên hiển thị", "Sinh viên kiểm thử Neon");
  await fill("Email", `study-chrome-${randomUUID()}@example.com`);
  await fill("Mật khẩu", `Test-${randomUUID()}!`);
  await click("Tạo tài khoản");
  await click("Thêm tài liệu");
  await fill("Tên môn học", subject);
  await click("Lưu môn học");
  await waitText("Quản lý môn");

  await navigate("/study");
  await click("Tạo lộ trình học tập");
  await click(subject);
  await click("Tải PDF vào môn này");
  await click("Chọn PDF từ thiết bị");
  await send("DOM.setFileInputFiles", {backendNodeId:await until(() => chooser, "PDF chooser"), files:[pdf]});
  await waitText("đã chọn 1");
  await click("Tiếp tục");
  await waitText("Thiết lập mục tiêu");
  await fill("Tên kế hoạch", lesson);
  await fill("Ngày thi (YYYY-MM-DD)", new Date(Date.now() + 7 * 86400000).toISOString().slice(0,10));
  await fill("Điểm mục tiêu (thang 10)", "8.5");
  await click("Cần học nền tảng");
  await click("Tiếp tục");
  await waitText("Chọn cách lập lịch");
  await click("Tiếp tục");
  await click("Xem trước lịch học");
  await click("Lưu lộ trình");
  await waitText("8,5/10");
  const planRoute = await until(async () => {
    const route = await evaluate("location.pathname");
    return route.startsWith("/study/plans/") && route;
  }, "saved plan route");
  await click("Tiếp tục học");
  await click("Mở trang 1");
  await until(() => responses.some(r => r.url.startsWith(api) && r.url.endsWith("/file?page=1") && r.status === 200), "authenticated PDF page");
  const tabs = await send("Target.getTargets");
  for (const tab of tabs.targetInfos.filter(tab => tab.type === "page" && tab.targetId !== target.id)) await send("Target.closeTarget", {targetId:tab.targetId});
  await send("Page.bringToFront");
  await click("Hoàn thành bài học");
  await waitText("Đã lưu tiến độ tự đánh giá.");
  await navigate(planRoute);
  await waitText("8,5/10");
  await waitText("1/1 nhiệm vụ hoàn thành");
  await shot("lo-trinh-da-luu.png");
  await navigate("/");
  await waitText("1/1 bài đã hoàn thành");

  await click("Ôn tập");
  await click("Mở thẻ ghi nhớ");
  await click("+ Tạo bộ thẻ ghi nhớ");
  await fill("Tên bộ thẻ", "Kiểm tra lịch ôn Neon");
  await click(subject);
  await click("Tạo bộ thẻ");
  const deckRoute = await until(async () => {
    const route = await evaluate("location.pathname");
    return route.startsWith("/flashcards/decks/") && route;
  }, "saved deck");
  await click("+ Thêm thẻ thủ công");
  await fill("Câu hỏi", question);
  await fill("Đáp án", answer);
  await click("Lưu thẻ");
  await waitText("Đã lưu thẻ");
  await click("Lật thẻ và ôn");
  await click("Lật thẻ để xem đáp án");
  await waitText(answer);
  await click("Nhớ");
  await waitText("Đã lưu Nhớ");
  await navigate(deckRoute);
  await click("Lịch sử thẻ");
  await waitText(question);
  await waitText("Nhớ");
  await shot("lich-su-the-ghi-nho.png");

  const apiResponses = responses.filter(r => r.url.startsWith(`${api}/`));
  for (const route of ["/study/status", "/flashcards/status", "/study/plans/preview", "/study/plans"]) {
    assert.ok(apiResponses.some(r => new URL(r.url).pathname === route && r.status < 300), `Expected live API success at ${route}`);
  }
  assert.deepEqual(forbidden, []);
  const result = {result:"PASS", web, api, checked:["register", "upload PDF", "preview the schedule", "save goal and plan",
    "open protected PDF page", "complete lesson", "reload and verify persistence", "create/review flashcard and verify history"],
    realGeminiCalls:0, artifacts:run};
  await writeFile(path.join(run,"result.json"), JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
} catch (error) {
  if (socket?.readyState === WebSocket.OPEN) {
    await shot("failure.png").catch(() => {});
    console.error("Chrome screen:", (await contents().catch(() => "unavailable")).slice(0,2200));
    if (forbidden.length) console.error("Blocked destinations:", JSON.stringify(forbidden));
  }
  throw error;
} finally {
  if (socket?.readyState === WebSocket.OPEN) await send("Browser.close").catch(() => {});
  socket?.close();
  chrome?.kill();
}
