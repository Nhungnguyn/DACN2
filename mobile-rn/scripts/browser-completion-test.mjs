// Real Expo Web -> real FastAPI -> isolated SQLite/files. AI/distance are mocks.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";

const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const backend=path.resolve(project,"../backend");
const run=path.join(backend,".test-artifacts",`completion-${randomUUID()}`);
const site=path.join(project,"dist/completion-e2e");
const origin="http://127.0.0.1:18116";
const marker=randomUUID();
let api,web,chrome,socket,nextId=0;
const pending=new Map(),events=[],errors=[],requests=[];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,label,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){const value=await check();if(value)return value;await sleep(120);}throw new Error(`Timeout: ${label}`);}
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++nextId;const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`CDP timeout ${method}`));},20000);pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject});socket.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error("Browser evaluate failed");return r.result?.value;}
const body=()=>evaluate("document.body.innerText");
const waitText=text=>until(async()=>(await body()).includes(text),text);
async function click(text){assert.ok(await evaluate(`(()=>{const e=[...document.querySelectorAll('[role="button"],[role="tab"],button,a')].find(e=>e.getClientRects().length&&!e.closest('[aria-hidden="true"]')&&e.textContent.trim()===${JSON.stringify(text)});if(!e)return false;e.scrollIntoView({block:'center'});e.click();return true;})()`),`Missing ${text}`);await sleep(180);}
async function fill(label,text){assert.ok(await evaluate(`(()=>{const e=[...document.querySelectorAll('[aria-label]')].find(e=>e.getAttribute('aria-label')===${JSON.stringify(label)}&&e.getClientRects().length&&!e.closest('[aria-hidden="true"]'));if(!e)return false;e.focus();e.select();return true;})()`),`Missing input ${label}`);await send("Input.insertText",{text});await sleep(150);}
async function shot(name){const r=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await writeFile(path.join(run,name),Buffer.from(r.data,"base64"));}
async function navigate(route){await send("Page.navigate",{url:origin+route});}

try{
  await mkdir(run,{recursive:true});
  for(const port of [18115,18116,18117]){const probe=createServer();await new Promise((resolve,reject)=>probe.once("error",reject).listen(port,"127.0.0.1",resolve));await new Promise(resolve=>probe.close(resolve));}
  api=spawn(path.join(backend,".venv/Scripts/python.exe"),["scripts/local_e2e_server.py"],{cwd:backend,windowsHide:true,stdio:"ignore",env:{...process.env,STUDYAI_LOCAL_E2E:"1",STUDYAI_LOCAL_E2E_ROOT:run,STUDYAI_LOCAL_E2E_MARKER:marker}});
  await until(async()=>{try{const identity=await(await fetch("http://127.0.0.1:18115/__local_test_identity__")).json();return identity.marker===marker&&identity.database==="SQLite"&&identity.ai==="mock";}catch{return false;}},"isolated backend");
  web=createServer(async(req,res)=>{try{let target=path.resolve(site,"."+decodeURIComponent(new URL(req.url,origin).pathname));if(target!==site&&!target.startsWith(site+path.sep)){res.writeHead(403).end();return;}let bytes;try{bytes=await readFile(target);}catch{target=path.join(site,"index.html");bytes=await readFile(target);}res.writeHead(200,{"Content-Type":{'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.ico':'image/x-icon'}[path.extname(target)]??'application/octet-stream'}).end(bytes);}catch{res.writeHead(500).end();}});
  await new Promise((resolve,reject)=>web.once("error",reject).listen(18116,"127.0.0.1",resolve));
  chrome=spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",["--headless=new","--disable-background-networking","--no-first-run","--disable-default-apps","--remote-debugging-port=18117",`--user-data-dir=${path.join(run,"chrome")}`,"about:blank"],{windowsHide:true,stdio:"ignore"});
  const target=await until(async()=>{try{return(await(await fetch("http://127.0.0.1:18117/json/list")).json()).find(p=>p.type==="page");}catch{return false;}},"Chrome");
  socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
  socket.addEventListener("message",message=>{const v=JSON.parse(message.data);if(v.id){const p=pending.get(v.id);pending.delete(v.id);v.error?p?.reject(new Error(v.error.message)):p?.resolve(v.result);}else{events.push(v);if(v.method==="Runtime.exceptionThrown")errors.push(v.params.exceptionDetails.text);if(v.method==="Network.requestWillBeSent")requests.push(v.params.request.url);}});
  await send("Page.enable");await send("Runtime.enable");await send("Network.enable");await send("Page.setInterceptFileChooserDialog",{enabled:true});await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await navigate("/");await waitText("Chào mừng trở lại");await click("Chưa có tài khoản? Đăng ký");await waitText("Tạo tài khoản học tập");await fill("Tên hiển thị","Sinh viên kiểm thử");await fill("Email",`browser-${randomUUID()}@example.com`);await fill("Mật khẩu","Isolated-ui-password-2026!");await click("Tạo tài khoản");
  await waitText("Tạo môn học đầu tiên");await click("Tạo môn học đầu tiên");await fill("Tên môn học","Cơ sở dữ liệu E2E");await click("Lưu môn học");await waitText("Môn học gần đây");
  await click("Tài liệu");await waitText("+ Thêm tài liệu PDF");await click("+ Thêm tài liệu PDF");await waitText("Chọn PDF từ thiết bị");await click("Chọn PDF từ thiết bị");const chooser=await until(()=>events.find(e=>e.method==="Page.fileChooserOpened"),"picker");await send("DOM.setFileInputFiles",{backendNodeId:chooser.params.backendNodeId,files:[path.join(run,"e2e-course.pdf")]});
  await waitText("PDF đã được xử lý");await click("Mở tài liệu vừa tải");await waitText("Hỏi AI về tài liệu này");const documentRoute=await evaluate("location.pathname");await shot("document-real-api.png");
  await click("Hỏi AI về tài liệu này");await waitText("Chuẩn bị PDF cho AI");await fill("Câu hỏi cho StudyAI","Explain primary keys");await click("Chuẩn bị PDF cho AI");
  await until(()=>evaluate(`Array.from(document.querySelectorAll('[role="button"],button')).some(button => button.textContent.trim() === 'Gửi' && !button.matches(':disabled,[aria-disabled="true"]'))`),"sending enabled after indexing");
  await click("Gửi");await waitText("MOCK AI:");await shot("chat-real-api-mock-ai.png");
  await send("Runtime.evaluate",{expression:"document.querySelector('[aria-label^=\"Mở nguồn \"]').click()",userGesture:true});
  await until(()=>events.some(e=>e.method==="Network.responseReceived"&&e.params.response.url.endsWith('/file?page=1')&&e.params.response.status===200),"citation opens protected actual PDF page");
  const citationTabs=await send("Target.getTargets");
  for(const tab of citationTabs.targetInfos.filter(tab=>tab.type==="page"&&tab.targetId!==target.id&&(tab.url==="about:blank"||tab.url.startsWith("blob:"))))await send("Target.closeTarget",{targetId:tab.targetId});
  await send("Page.bringToFront");
  await navigate(documentRoute);await waitText("Tóm tắt bằng AI");await click("Tóm tắt bằng AI");await waitText("Chuẩn bị phạm vi tóm tắt");await click("Chuẩn bị phạm vi tóm tắt");await waitText("Tạo / tiếp tục bản tóm tắt");await click("Tạo / tiếp tục bản tóm tắt");await waitText("Đồng ý xử lý phần còn lại");await click("Đồng ý xử lý phần còn lại");await waitText("Đã có bản tóm tắt cuối");await shot("summary-real-api-mock-ai.png");
  await navigate(documentRoute);await waitText("Tạo Quiz bằng AI");await click("Tạo Quiz bằng AI");await waitText("Tên bộ đề");await fill("Tên bộ đề","Bài kiểm tra E2E");await click("Yêu cầu đề xuất AI");await waitText("MOCK AI question 5");
  await click("Sửa câu hỏi");await fill("Câu hỏi","Câu hỏi đã chỉnh sửa E2E");
  await fill("Các đáp án, mỗi dòng một đáp án","Edited A\nEdited B\nEdited C");
  await click("Giữ câu hỏi trong bản nháp");await waitText("cần đủ 4 đáp án khác nhau");
  await fill("Các đáp án, mỗi dòng một đáp án","Edited A\nEdited B\nEdited C\nEdited D");
  await fill("Số thứ tự đáp án đúng (bắt đầu từ 1)","2");
  await click("Giữ câu hỏi trong bản nháp");await waitText("Câu hỏi đã chỉnh sửa E2E");
  await click("Lưu bộ đề và mở bài làm");await waitText("Nộp bài để chấm điểm");await waitText("Câu hỏi đã chỉnh sửa E2E");
  const savedQuiz=events.find(e=>e.method==="Network.requestWillBeSent"&&e.params.request.url==="http://127.0.0.1:18115/quizzes"&&e.params.request.method==="POST");
  const savedQuestion=JSON.parse(savedQuiz.params.request.postData).questions.find(q=>q.prompt==="Câu hỏi đã chỉnh sửa E2E");
  assert.deepEqual(savedQuestion.options,["Edited A","Edited B","Edited C","Edited D"]);assert.equal(savedQuestion.correct_index,1);
  await click("1. A");await waitText("Đã chọn 1/5 câu");await click("Nộp bài để chấm điểm");await click("Xác nhận nộp bài");await waitText("Kết quả bài làm");await waitText("4 bỏ trống");await shot("quiz-result-real-api.png");await click("Tự luyện lại các câu sai");await waitText("Luyện nhanh trên snapshot");
  await navigate("/review");await waitText("Thống kê kết quả theo môn học");await click("Thống kê kết quả theo môn học");await waitText("1 lượt làm bài");await waitText("Cơ sở dữ liệu E2E");await shot("statistics-real-api.png");
  await navigate("/");await waitText("Tài khoản");await click("Tài khoản");await waitText("Tài khoản của bạn");await fill("Tên hiển thị","Tên đã cập nhật");await click("Lưu hồ sơ");await waitText("Đã lưu hồ sơ.");await navigate("/");await waitText("Chào Tên đã cập nhật!");
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth"));
  assert.ok(requests.filter(url=>/^https?:/.test(url)).every(url=>url.startsWith(origin)||url.startsWith("http://127.0.0.1:18115")),"External app request");assert.deepEqual(errors,[]);
  const report={result:"PASS",frontend:"Expo Web in Chrome 390px",backend:"Real FastAPI/JWT/Argon2/SQLAlchemy/file storage",database:"Isolated SQLite; NOT PostgreSQL",ai:"Mock; pgvector distance adapter mocked",neonWrites:0,realAiCalls:0,checks:["register/restore","create subject","pick/upload/parse PDF","index/mock RAG/citations","complete summary","generate/edit question/options/correct answer/save Quiz","take/submit/server grade/history/wrong review","subject statistics","update/restore profile"],artifacts:run};
  await writeFile(path.join(run,"result.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}catch(error){if(socket?.readyState===WebSocket.OPEN){await shot("failure.png").catch(()=>{});console.error("UI text:",(await body().catch(()=>"unavailable")).slice(-2200));}throw error;}
finally{if(socket?.readyState===WebSocket.OPEN)await send("Browser.close").catch(()=>{});socket?.close();chrome?.kill();api?.kill();if(web)await new Promise(resolve=>web.close(resolve));}
