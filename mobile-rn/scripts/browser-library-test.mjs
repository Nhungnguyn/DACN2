// Actual Chrome + exported Expo Web + FastAPI + Neon. No browser package needed.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backend = path.resolve(project, "../backend");
const preflight = spawnSync(path.join(backend, ".venv/Scripts/python.exe"), ["scripts/check_test_database.py", "--config-only"], { cwd: backend, windowsHide: true, encoding: "utf8" });
if (preflight.status !== 0) {
  console.error(preflight.stdout?.trim() || "NOT TESTED: separate test database is required.");
  process.exit(2);
}
const run = path.join(backend, ".test-artifacts", `browser-${randomUUID()}`);
await mkdir(run, { recursive: true });
const site = path.join(project, "dist-phase5-e2e");
const origin = "http://127.0.0.1:18081";
const accountEmail = `browser-${randomUUID()}@example.com`;
const accountPassword = "Browser-test-password-2026!";
const events = [];
let socket;
let webServer;
let api;
let chrome;
let commandId = 0;
const pending = new Map();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function until(check, description, timeout = 25000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await sleep(150);
  }
  throw new Error(`Timeout: ${description}`);
}

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++commandId;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 20000);
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error("Browser script failed");
  return result.result?.value;
}

const textExpression = "document.body.innerText";
const waitText = text => until(async () => (await evaluate(textExpression))?.includes(text), `visible text: ${text}`);

async function click(text) {
  const clicked = await evaluate(`(() => { const el = [...document.querySelectorAll('[role="button"],button,a')].find(e => e.textContent.trim() === ${JSON.stringify(text)}); if (!el) return false; el.scrollIntoView({block:'center'}); el.click(); return true; })()`);
  assert.ok(clicked, `Missing clickable control: ${text}`);
  await sleep(150);
}

async function fill(selector, value, index = 0) {
  const ok = await evaluate(`(() => { const elements = [...document.querySelectorAll(${JSON.stringify(selector)})].filter(e => e.getClientRects().length > 0 && !e.closest('[aria-hidden="true"]')); const el = elements[${index}]; if (!el) return false; el.focus(); el.select(); return document.activeElement === el; })()`);
  assert.ok(ok, "Missing form field");
  await send("Input.insertText", { text: value });
  await sleep(150);
}

async function screenshot(name) {
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
  await writeFile(path.join(run, name), Buffer.from(shot.data, "base64"));
}

try {
  // Refuse port collisions rather than talking to an unrelated service.
  for (const port of [18000, 18081, 18082]) {
    const probe = createServer();
    await new Promise((resolve, reject) => probe.once('error', reject).listen(port, '127.0.0.1', resolve));
    await new Promise(resolve => probe.close(resolve));
  }
  api = spawn(path.join(backend, ".venv/Scripts/python.exe"), ["scripts/browser_test_server.py"], {
    cwd: backend, windowsHide: true, stdio: "ignore",
    env: { ...process.env, STUDYAI_BROWSER_TEST: "1", STUDYAI_BROWSER_ARTIFACTS: run, CORS_ORIGINS: JSON.stringify([origin]) },
  });
  await until(async () => { try { return (await fetch("http://127.0.0.1:18000/health")).ok; } catch { return false; } }, "test backend startup");
  webServer = createServer(async (req, res) => {
    try {
      const relative = decodeURIComponent(new URL(req.url, origin).pathname);
      let target = path.resolve(site, "." + relative);
      if (!target.startsWith(site + path.sep) && target !== site) { res.writeHead(403).end(); return; }
      let contents;
      try { contents = await readFile(target); }
      catch { target = path.join(site, "index.html"); contents = await readFile(target); }
      const mime = { '.js': 'text/javascript', '.html': 'text/html', '.png': 'image/png', '.css': 'text/css', '.ico': 'image/x-icon' }[path.extname(target)] ?? 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime }).end(contents);
    } catch { res.writeHead(500).end(); }
  });
  await new Promise(resolve => webServer.listen(18081, "127.0.0.1", resolve));
  chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--remote-debugging-port=18082", "--remote-debugging-address=127.0.0.1", `--user-data-dir=${path.join(run, 'chrome-profile')}`, "--no-first-run", "--disable-default-apps", "--window-size=1280,960", "about:blank"], { windowsHide: true, stdio: "ignore" });
  const target = await until(async () => { try { const pages = await (await fetch("http://127.0.0.1:18082/json")).json(); return pages.find(p => p.type === "page"); } catch { return false; } }, "Chrome startup");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  socket.addEventListener("message", message => { const value = JSON.parse(message.data); if (value.id) { const p = pending.get(value.id); pending.delete(value.id); if (value.error) p?.reject(new Error(value.error.message)); else p?.resolve(value.result); } else events.push(value); });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.setInterceptFileChooserDialog", { enabled: true });
  await send("Page.navigate", { url: origin });
  await waitText("Chào mừng trở lại");
  await click("Chưa có tài khoản? Đăng ký");
  await waitText("Tạo tài khoản học tập");
  await fill('input[placeholder="Nguyễn Văn An"]', "Browser test student");
  await fill('input[placeholder="banhoc@example.com"]', accountEmail);
  await fill('input[type="password"]', accountPassword);
  await click("Tạo tài khoản");
  await waitText("Chào Browser test student!");
  console.log("PASS: real browser registration, protected home and profile");
  await screenshot("home-desktop.png");
  await sleep(3500);
  await click("Môn học");
  await waitText("Một nơi gọn gàng cho từng môn bạn đang học.");
  console.log("PASS: expired access token refreshes automatically");
  const addLabel = await until(async () => evaluate(`(() => { const buttons=[...document.querySelectorAll('[role="button"],button')]; return buttons.some(e=>e.textContent.trim()==='+ Thêm môn học') ? '+ Thêm môn học' : buttons.some(e=>e.textContent.trim()==='Tạo môn học đầu tiên') ? 'Tạo môn học đầu tiên' : null; })()`), "create subject action");
  await click(addLabel);
  await until(async () => await evaluate("!!document.querySelector('[role=dialog] input')"), "subject form");
  await fill('[role="dialog"] input', "Browser PDF course");
  await fill('[role="dialog"] textarea', "Created by actual browser E2E test");
  await click("Lưu môn học");
  await waitText("Browser PDF course");
  const opened = await evaluate(`(() => { const el = [...document.querySelectorAll('[role="button"]')].find(e => e.textContent.includes('Browser PDF course') && e.textContent.includes('tài liệu PDF')); if(!el) return false; el.click(); return true; })()`);
  assert.ok(opened, "Course card missing");
  await waitText("+ Thêm tài liệu PDF");
  console.log("PASS: real browser subject creation and detail");
  await click("+ Thêm tài liệu PDF");
  const chooser = await until(() => events.find(event => event.method === "Page.fileChooserOpened"), "DocumentPicker file input");
  await send("DOM.setFileInputFiles", { backendNodeId: chooser.params.backendNodeId, files: [path.join(run, "studyai-browser-test.pdf")] });
  await waitText("Đã lưu và trích xuất:");
  console.log("PASS: Expo DocumentPicker web -> multipart upload -> pypdf -> Neon");
  await screenshot("subject-upload.png");
  const docOpened = await evaluate(`(() => { const el = [...document.querySelectorAll('[role="button"]')].find(e => e.textContent.includes('studyai-browser-test') && e.textContent.includes('PDF')); if (!el) return false; el.click(); return true; })()`);
  assert.ok(docOpened, "Document card missing");
  await waitText("StudyAI browser upload integration verified.");
  await screenshot("document-text.png");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(250);
  assert.ok(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "Mobile overflow");
  await screenshot("document-mobile.png");
  await click("Xóa tài liệu PDF");
  await waitText("Xác nhận xóa");
  await click("Xác nhận xóa");
  await waitText("Chưa có tài liệu cho môn này");
  await click("Xóa môn học");
  await waitText("Xác nhận xóa");
  await click("Xác nhận xóa");
  await waitText("Một nơi gọn gàng cho từng môn bạn đang học.");
  console.log("PASS: confirmed PDF deletion, subject deletion and FK integrity");
  await send("Page.reload");
  await waitText("Một nơi gọn gàng cho từng môn bạn đang học.");
  console.log("PASS: HttpOnly cookie restores session after reload");
  const homeLink = await evaluate(`(() => { const el = [...document.querySelectorAll('a')].find(e => e.textContent.includes('Trang chủ')); if(!el) return false; el.click(); return true; })()`);
  assert.ok(homeLink, "Home tab link missing");
  await waitText("Chào Browser test student!");
  await click("Đăng xuất");
  await waitText("Chào mừng trở lại");
  console.log("PASS: logout returns to login");
  if (process.argv.includes("--auth-check")) {
    await click("Đăng nhập");
    await waitText("Vui lòng nhập email hợp lệ.");
    await fill('input[placeholder="banhoc@example.com"]', accountEmail.toUpperCase());
    await fill('input[type="password"]', "Incorrect-test-password");
    await click("Đăng nhập");
    await waitText("Email hoặc mật khẩu không chính xác.");
    console.log("PASS: incorrect password stays on login with error");
    await fill('input[type="password"]', accountPassword);
    await click("Đăng nhập");
    await waitText("Chào Browser test student!");
    console.log("PASS: case-insensitive login opens protected home");
    await send("Network.enable");
    await send("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await click("Đăng xuất");
    await waitText("Không thể kết nối FastAPI.");
    assert.ok((await evaluate(textExpression)).includes("Chào Browser test student!"), "Failed logout must keep session for retry");
    await send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await click("Đăng xuất");
    await waitText("Chào mừng trở lại");
    console.log("PASS: offline logout reports error; retry revokes session");
    await click("Chưa có tài khoản? Đăng ký");
    await waitText("Tạo tài khoản học tập");
    await fill('input[placeholder="Nguyễn Văn An"]', "Duplicate test account");
    await fill('input[placeholder="banhoc@example.com"]', accountEmail.toUpperCase());
    await fill('input[type="password"]', accountPassword);
    await click("Tạo tài khoản");
    await waitText("Email này đã được đăng ký.");
    console.log("PASS: duplicate email with different casing rejected in browser");
    await send("Page.navigate", { url: origin + "/subjects" });
    await waitText("Chào mừng trở lại");
    console.log("PASS: logged-out direct URL cannot open protected screen");
    await screenshot("auth-login.png");
  }
  console.log("Browser E2E passed. Database transaction will roll back. Screenshots:", path.relative(project, run));
} catch (error) {
  if (socket?.readyState === WebSocket.OPEN) await screenshot("failure.png").catch(() => {});
  console.error("Browser E2E failed:", error.message);
  console.error("Artifacts:", path.relative(project, run));
  process.exitCode = 1;
} finally {
  if (socket?.readyState === WebSocket.OPEN) await send("Browser.close").catch(() => {});
  socket?.close();
  chrome?.kill();
  api?.kill();
  if (webServer) await new Promise(resolve => webServer.close(resolve));
}
