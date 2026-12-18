// Frontend-only browser regression. HTTP fixtures are isolated from Neon/Gemini.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.resolve(project,process.argv[2] ?? "dist/ui-review");
const run = path.join(project,".expo/ui-review",randomUUID());
const origin = "http://127.0.0.1:18111";
const chromePort = 18112;
const date = "2026-11-30T10:00:00Z";
const user = {id:randomUUID(),email:"ui-fixture@example.com",display_name:"Sinh viên thử nghiệm",role:"student",is_active:true};
const session = {access_token:"isolated-ui-fixture-token",token_type:"bearer",expires_in:3600,refresh_token:null,user};
const data = { authenticated:false, subjects:[], documents:[], conversations:[], history:new Map(), ai:false, aiConfigured:true, failAiStatus:false, failSubjects:false, failHistoryOnce:true, delaySubjects:0, asks:0, indexes:0 };
const observed = [];
const approvedJobs = new Map();
let automaticIndexing = false;
let rejectIndexOnce = false;
let server, chrome, socket, commandId=0;
const pending = new Map(), events = [], errors = [], requests = [];
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
async function until(check,label,timeout=25000){const stop=Date.now()+timeout;while(Date.now()<stop){const value=await check();if(value)return value;await sleep(100);}throw new Error(`Timeout: ${label}`);}
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++commandId;const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`CDP timeout ${method}`));},20000);pending.set(id,{resolve:r=>{clearTimeout(timer);resolve(r);},reject});socket.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error("Browser evaluation failed");return r.result?.value;}
const body = () => evaluate("document.body.innerText");
const waitText = text => until(async()=>(await body()).includes(text),`text ${text}`);
async function click(text){assert.ok(await evaluate(`(()=>{const el=[...document.querySelectorAll('[role="button"],[role="tab"],button,a')].find(e=>e.getClientRects().length&&e.textContent.trim()===${JSON.stringify(text)});if(!el)return false;el.scrollIntoView({block:'center'});el.click();return true;})()`),`Missing ${text}`);await sleep(200);}
async function clickLabel(label){assert.ok(await evaluate(`(()=>{const el=document.querySelector('[aria-label='+${JSON.stringify(JSON.stringify(label))}+']');if(!el)return false;el.click();return true;})()`),`Missing label ${label}`);await sleep(150);}
const visibleElement = selector => `Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(element => element.getClientRects().length && !element.closest('[aria-hidden="true"]'))`;
async function fill(label,text){
  const input = visibleElement(`[aria-label=${JSON.stringify(label)}]`);
  assert.ok(await evaluate(`(()=>{const el=${input};if(!el)return false;el.focus();el.select();return document.activeElement===el;})()`));
  await send("Input.insertText",{text});
  await until(()=>evaluate(`(${input})?.value === ${JSON.stringify(text)}`),`input ${label} updated`);
}
const chatInput = `(${visibleElement('[aria-label="Câu hỏi cho StudyAI"]')})`;
const draftValue = () => evaluate(`${chatInput}?.value`);
function isSendDisabled() {
  return evaluate(`Array.from(document.querySelectorAll('[role="button"],button')).find(button => button.getClientRects().length && !button.closest('[aria-hidden="true"]') && button.textContent.trim() === 'Gửi')?.matches(':disabled,[aria-disabled="true"]')`);
}
async function shot(name){const image=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await writeFile(path.join(run,name),Buffer.from(image.data,"base64"));}
async function viewport(width,height){await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});await sleep(250);assert.ok(await evaluate("document.documentElement.scrollWidth<=window.innerWidth"),`Overflow ${width}`);}
function json(res,value,status=200){res.writeHead(status,{"Content-Type":"application/json"}).end(JSON.stringify(value));}
async function api(req,res,url){
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const raw=Buffer.concat(chunks);const content=req.headers["content-type"]??"";
  const input=content.includes("application/json")&&raw.length?JSON.parse(raw):{};
  const route=url.pathname.slice(4);observed.push({route,method:req.method,auth:req.headers.authorization,bytes:raw.length});
  if(route==="/auth/refresh")return json(res,data.authenticated?session:{detail:"Vui lòng đăng nhập"},data.authenticated?200:401);
  if(route==="/auth/login"||route==="/auth/register"){data.authenticated=true;return json(res,session);}
  if(route==="/auth/logout"){data.authenticated=false;res.writeHead(204).end();return;}
  assert.equal(req.headers.authorization,`Bearer ${session.access_token}`);
  if(route==="/library/overview")return json(res,{subject_count:data.subjects.length,document_count:data.documents.length,ready_document_count:data.documents.filter(d=>d.status==="ready").length,recent_documents:data.documents.slice().reverse()});
  if(route==="/subjects"){
    if(data.delaySubjects)await sleep(data.delaySubjects);
    if(data.failSubjects)return json(res,{detail:"Kết nối thử nghiệm bị gián đoạn."},503);
    if(req.method==="POST"){const subject={...input,id:randomUUID(),document_count:0,created_at:date,updated_at:date};data.subjects.push(subject);return json(res,subject,201);}
    return json(res,data.subjects);
  }
  if(/^\/subjects\/[^/]+$/.test(route))return json(res,data.subjects.find(s=>s.id===route.split("/")[2]));
  if(/^\/subjects\/[^/]+\/documents$/.test(route)&&req.method==="POST"){
    assert.ok(content.includes("multipart/form-data")&&raw.includes(Buffer.from("%PDF")));
    const doc={id:randomUUID(),subject_id:route.split("/")[2],title:"PDF kiểm thử giao diện",mime_type:"application/pdf",size_bytes:raw.length,page_count:1,status:"ready",processing_error:null,chunk_count:1,embedded_chunk_count:0,created_at:date,updated_at:date};
    data.documents.push(doc);data.subjects.find(s=>s.id===doc.subject_id).document_count++;return json(res,doc,201);
  }
  if(route==="/documents")return json(res,data.documents.filter(d=>!url.searchParams.get("subject_id")||d.subject_id===url.searchParams.get("subject_id")));
  if(/^\/documents\/[^/]+$/.test(route))return json(res,data.documents.find(d=>d.id===route.split("/")[2]));
  if(route.endsWith("/chunks"))return json(res,[{id:randomUUID(),chunk_index:0,text:"Nội dung PDF fixture để kiểm tra giao diện, không phải kết quả AI thật.",page_start:1,page_end:1}]);
  if(route.endsWith("/index-job")) {
    const document = data.documents.find(item => item.id === route.split("/")[2]);
    const job = approvedJobs.get(document.id);
    if (!job) return json(res, {detail:"PDF này chưa được duyệt cho Gemini DEMO."}, 403);
    if (req.method === "POST") { job.running = true; job.starts++; }
    else if (job.running) document.embedded_chunk_count++;
    if (document.embedded_chunk_count === document.chunk_count) job.running = false;
    const status = document.embedded_chunk_count === document.chunk_count ? "completed" : job.running ? "running" : "idle";
    return json(res, {status, chunk_count:document.chunk_count, embedded_chunk_count:document.embedded_chunk_count,
      error:null, can_chat:true, can_index:true}, req.method === "POST" ? 202 : 200);
  }
  if(route.endsWith("/index")){
    if(rejectIndexOnce){rejectIndexOnce=false;return json(res,{detail:"Gemini đang giới hạn lượt gọi hoặc quota của dự án."},429);}
    const doc=data.documents.find(d=>d.id===route.split("/")[2]);doc.embedded_chunk_count=doc.chunk_count;data.indexes++;
    return json(res,{document_id:doc.id,chunk_count:doc.chunk_count,embedded_chunk_count:doc.embedded_chunk_count,embedding_model:"mock-ui-only",embedding_dimensions:768});
  }
  if(route==="/chat/status"){
    if(data.failAiStatus)return json(res,{detail:"AI status fixture unavailable"},503);
    return json(res,{enabled:data.ai,configured:data.aiConfigured,automatic_indexing:automaticIndexing,embedding_model:"mock-ui-only",embedding_dimensions:768,chat_model:"mock-ui-only",message:"UI fixture"});
  }
  if(route==="/chat/conversations")return json(res,data.conversations);
  if(/^\/chat\/conversations\/[^/]+$/.test(route)){
    if(data.failHistoryOnce){data.failHistoryOnce=false;return json(res,{detail:"History GET interrupted after answer was received"},503);}
    return json(res,data.history.get(route.split("/")[3]));
  }
  if(route==="/chat/ask"){
    data.asks++;await sleep(1200);const doc=data.documents.find(d=>d.id===input.document_id)??data.documents[0];
    const id=input.conversation_id??randomUUID();const source={chunk_id:randomUUID(),document_id:doc.id,document_title:doc.title,page_start:1,page_end:1};
    const answer="Phản hồi HTTP fixture: đây là nội dung để kiểm tra bong bóng chat và nguồn trang.";
    const messages=[{id:randomUUID(),role:"user",content:input.question,created_at:date,sources:[]},{id:randomUUID(),role:"assistant",content:answer,created_at:date,sources:[source]}];
    data.history.set(id,{id,title:input.question,messages});data.conversations=[{id,title:input.question,scope_type:"document",scope_id:doc.id,scope_label:doc.title,updated_at:date}];return json(res,{conversation_id:id,answer,citations:[source]});
  }
  if(route==="/flashcards/status")return json(res,{enabled:false,ai_suggestions_enabled:false,message:"migration schema database technical text must not be shown"});
  if(route==="/study/status")return json(res,{enabled:false,flashcards_enabled:false,message:"migration schema database technical text must not be shown"});
  if(route==="/quizzes"||route==="/quiz-results"||route.endsWith("/summaries"))return json(res,[]);
  return json(res,{detail:`Unhandled UI fixture route ${route}`},404);
}

try{
  await mkdir(run,{recursive:true});
  for(const port of [18111,chromePort]){const probe=createServer();await new Promise((resolve,reject)=>probe.once("error",reject).listen(port,"127.0.0.1",resolve));await new Promise(resolve=>probe.close(resolve));}
  await writeFile(path.join(run,"ui-fixture.pdf"),"%PDF-1.4\nUI-only picker fixture\n%%EOF");
  server=createServer(async(req,res)=>{try{const url=new URL(req.url,origin);if(url.pathname.startsWith("/api/"))return await api(req,res,url);let target=path.resolve(site,"."+decodeURIComponent(url.pathname));if(target!==site&&!target.startsWith(site+path.sep)){res.writeHead(403).end();return;}let bytes;try{bytes=await readFile(target);}catch{target=path.join(site,"index.html");bytes=await readFile(target);}res.writeHead(200,{"Content-Type":{'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.ico':'image/x-icon','.ttf':'font/ttf'}[path.extname(target)]??'application/octet-stream'}).end(bytes);}catch(error){errors.push(String(error));res.writeHead(500).end();}});
  await new Promise((resolve,reject)=>server.once("error",reject).listen(18111,"127.0.0.1",resolve));
  chrome=spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",["--headless=new",`--remote-debugging-port=${chromePort}`,`--user-data-dir=${path.join(run,"chrome")}`,"--no-first-run","--disable-default-apps","--disable-background-networking","about:blank"],{windowsHide:true,stdio:"ignore"});
  const page=await until(async()=>{try{return (await(await fetch(`http://127.0.0.1:${chromePort}/json/list`)).json()).find(p=>p.type==="page");}catch{return null;}},"Chrome");
  socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
  socket.addEventListener("message",message=>{const value=JSON.parse(message.data);if(value.id){const callback=pending.get(value.id);pending.delete(value.id);if(value.error)callback?.reject(new Error(value.error.message));else callback?.resolve(value.result);}else{events.push(value);if(value.method==="Runtime.exceptionThrown")errors.push(value.params.exceptionDetails.text);if(value.method==="Network.requestWillBeSent")requests.push(value.params.request.url);}});
  await send("Page.enable");await send("Runtime.enable");await send("Network.enable");await send("Page.setInterceptFileChooserDialog",{enabled:true});
  await viewport(1440,1000);await send("Page.navigate",{url:origin});await waitText("Chào mừng trở lại");
  await fill("Email","ui-fixture@example.com");await fill("Mật khẩu","Ui-fixture-password-2026!");await click("Đăng nhập");
  await waitText("Bắt đầu từ tài liệu của bạn");
  await until(()=>evaluate("!!document.querySelector('[data-testid=desktop-sidebar]')"),"desktop sidebar");
  await shot("home-empty-desktop.png");await viewport(390,844);
  assert.deepEqual(await evaluate("[...document.querySelectorAll('[role=tab]')].filter(e=>e.getClientRects().length).map(e=>e.textContent.trim())"),["Trang chủ","Lộ trình","Học tập","Cá nhân"]);
  await shot("home-empty-mobile.png");
  await click("Gia sư AI");await waitText("Thêm PDF để bắt đầu hỏi đáp");
  await fill("Câu hỏi cho StudyAI","Bản nháp khi chưa có PDF");
  assert.equal(await draftValue(),"Bản nháp khi chưa có PDF");assert.equal(await isSendDisabled(),true);assert.equal(data.asks,0);await shot("chat-empty-mobile.png");
  await clickLabel("Quay lại");await waitText("Bắt đầu từ tài liệu của bạn");await click("Thêm tài liệu");await waitText("Tên môn học");
  await fill("Tên môn học","Cơ sở dữ liệu — UI fixture");await click("Lưu môn học");await waitText("Quản lý môn");assert.equal(data.subjects.length,1);
  await waitText("Chưa có PDF trong mục này");await click("+ Thêm tài liệu PDF");await waitText("Chọn PDF từ thiết bị");await shot("upload-mobile.png");
  await click("Chọn PDF từ thiết bị");const chooser=await until(()=>events.find(e=>e.method==="Page.fileChooserOpened"),"file picker");await send("DOM.setFileInputFiles",{backendNodeId:chooser.params.backendNodeId,files:[path.join(run,"ui-fixture.pdf")]});
  await waitText("PDF đã được xử lý");assert.equal(data.documents.length,1);await click("Mở tài liệu vừa tải");await waitText("Hỏi AI về tài liệu này");await click("Hỏi AI về tài liệu này");await waitText("AI đang tắt trên máy chủ StudyAI");
  assert.equal(await evaluate(`${chatInput}.disabled || ${chatInput}.readOnly`),false);
  const draft = "Giải thích nội dung trong PDF fixture";
  await fill("Câu hỏi cho StudyAI",draft);
  assert.equal(await draftValue(),draft);assert.equal(await isSendDisabled(),true);
  await click("Gửi");assert.equal(data.asks,0);assert.equal(data.indexes,0);await shot("chat-ai-off-mobile.png");
  data.failAiStatus=true;await click("Kiểm tra lại AI");await waitText("Không kiểm tra được trạng thái AI");
  assert.equal(await isSendDisabled(),true);assert.equal(await draftValue(),draft);
  data.failAiStatus=false;data.ai=true;data.aiConfigured=false;
  await click("Kiểm tra lại AI");await waitText("Máy chủ StudyAI chưa cấu hình AI");
  assert.equal(await isSendDisabled(),true);assert.equal(await draftValue(),draft);
  data.aiConfigured=true;await click("Kiểm tra lại AI");await waitText("PDF đã trích xuất văn bản; có thể chat ngay");
  assert.equal(await isSendDisabled(),false);assert.equal(await draftValue(),draft);
  rejectIndexOnce=true;
  await click("Chuẩn bị embedding cho tìm kiếm ngữ nghĩa");await waitText("Gemini đang giới hạn lượt gọi hoặc quota");
  assert.ok(!(await body()).includes("Đang lập chỉ mục PDF 1/1"));
  assert.equal(await isSendDisabled(),false);assert.equal(data.indexes,0);
  await shot("chat-quota-paused-mobile.png");
  assert.equal(await draftValue(),draft);assert.equal(data.asks,0);
  await click("Gửi");await waitText("Đang gửi câu hỏi");
  const nextDraft = "Câu hỏi tiếp theo đang soạn";
  await fill("Câu hỏi cho StudyAI",nextDraft);
  await waitText("Phản hồi HTTP fixture:");await waitText("Chưa đồng bộ được lịch sử");
  assert.equal(await draftValue(),nextDraft);assert.equal(await isSendDisabled(),true);
  assert.equal(data.asks,1);await shot("chat-history-interrupted-mobile.png");await click("Tải lại lịch sử");
  await until(async()=>!(await body()).includes("Tải lại lịch sử"),"history recovered using GET only");
  await shot("chat-ready-mobile.png");assert.equal(data.asks,1);assert.equal(data.indexes,0);
  automaticIndexing = true;
  const firstDocument = data.documents[0];
  const secondSubject = {...data.subjects[0], id:randomUUID(), name:"Toán rời rạc — UI fixture"};
  data.subjects.push(secondSubject);
  const secondDocument = {...firstDocument, subject_id:secondSubject.id, id:randomUUID(), title:"PDF thứ hai", chunk_count:3, embedded_chunk_count:0};
  data.documents.push(secondDocument);
  approvedJobs.set(firstDocument.id, {running:false, starts:0});
  await send("Page.navigate", {url:`${origin}/chat?documentId=${secondDocument.id}`});
  await waitText("PDF này chưa được duyệt cho Gemini DEMO.");
  const secondJob = {running:false, starts:0};
  approvedJobs.set(secondDocument.id, secondJob);
  await click("Kiểm tra lại PDF");await waitText("0/3 đoạn đã lập chỉ mục");
  await fill("Câu hỏi cho StudyAI","Giải thích PDF thứ hai");
  assert.equal(await isSendDisabled(),false);
  await click("Chuẩn bị PDF cho AI");await waitText("1/3 đoạn đã lập chỉ mục");
  await until(async()=>await isSendDisabled()===false,"second PDF becomes ready automatically");
  assert.equal(secondJob.starts,1);
  await fill("Câu hỏi cho StudyAI","cho tôi bài quiz");await click("Gửi");await waitText("Yêu cầu đề xuất AI");
  assert.equal(data.asks,1);
  await send("Page.navigate", {url:`${origin}/chat?documentId=${firstDocument.id}`});
  await waitText(firstDocument.title);
  await fill("Câu hỏi cho StudyAI","Giải thích PDF thứ nhất");
  await until(async()=>await isSendDisabled()===false,"returning to the already indexed PDF");
  assert.equal(approvedJobs.get(firstDocument.id).starts,0);
  await clickLabel("Chọn nguồn hỏi AI");
  await waitText("Phiên này hỗ trợ hỏi đáp theo từng PDF đã được duyệt.");
  assert.ok(!(await body()).includes("Theo môn học"),"a single-PDF session does not offer unsupported subject chat");
  await click("Đóng");
  await viewport(768,900);await shot("chat-ready-tablet.png");
  await viewport(1440,1000);await shot("chat-ready-desktop.png");
  await click("Quiz");await waitText("Tính năng đang được hoàn thiện.");assert.ok(!/migration|schema|database/i.test(await body()));await shot("review-desktop.png");
  for(const route of ["/flashcards","/flashcards/review","/flashcards/history","/flashcards/weaknesses",`/flashcards/decks/${randomUUID()}`,"/study","/study/new",`/study/plans/${randomUUID()}`,`/study/edit/${randomUUID()}`,`/study/tasks/${randomUUID()}`]){
    console.log('Checking deep link',route);await send("Page.navigate",{url:origin+route});await waitText("Tính năng đang được hoàn thiện.");assert.ok(!/migration|schema|database/i.test(await body()));
  }
  data.failSubjects=true;await send("Page.navigate",{url:origin+"/subjects"});await waitText("Kết nối thử nghiệm bị gián đoạn.");await shot("subjects-error-desktop.png");data.failSubjects=false;data.delaySubjects=900;await click("Thử lại");await waitText("Đang tải dữ liệu…");await shot("subjects-loading-desktop.png");await waitText("Cơ sở dữ liệu — UI fixture");data.delaySubjects=0;
  await viewport(320,740);await shot("subjects-small-mobile.png");await viewport(1440,1000);
  await send("Page.navigate",{url:origin+"/documents"});await waitText("Toán rời rạc — UI fixture");
  await click("Toán rời rạc — UI fixture");await waitText("Chi tiết môn đã chọn");
  await until(async()=>{const current=await body();return current.includes(secondDocument.title)&&!current.includes(firstDocument.title);},"filter second subject");
  await click("Cơ sở dữ liệu — UI fixture");
  await until(async()=>{const current=await body();return current.includes(firstDocument.title)&&!current.includes(secondDocument.title);},"switch back to first subject");
  await shot("documents-by-subject-desktop.png");
  await send("Page.navigate",{url:origin});await waitText("Tài liệu mới thêm");await shot("home-data-desktop.png");
  for(const width of [1023,1024,1366,1920,768,430,375,320]){
    await viewport(width,width<600?844:900);
    await until(()=>evaluate(`(()=>{
      const tabs=[...document.querySelectorAll('[role="tab"]')].filter(tab=>tab.getClientRects().length).map(tab=>tab.getBoundingClientRect());
      const content=document.querySelector('[aria-label^="Xin chào, "]')?.getBoundingClientRect();
      const sidebar=document.querySelector('[data-testid="desktop-sidebar"]')?.getBoundingClientRect();
      if(!content)return false;
      if(${width}>=1024)return tabs.length===0&&!!sidebar&&sidebar.right<=content.left;
      return tabs.length===5&&!sidebar&&tabs.every(tab=>tab.top===tabs[0].top)&&tabs[0].top>content.bottom&&tabs[0].bottom<=innerHeight;
    })()`),`navigation position at ${width}px`);
    if(width>=1366)await shot(`home-sidebar-${width}.png`);
  }
  await viewport(320,740);await shot("home-data-small-mobile.png");
  await clickLabel("Chọn PDF để tạo đề");await waitText("Chọn PDF để tạo đề");
  await until(()=>evaluate(`!!document.querySelector('[aria-label="Dùng PDF PDF thứ hai"]')`),"PDF choices loaded");
  await shot("home-quiz-picker-320.png");
  await clickLabel("Dùng PDF PDF thứ hai");await waitText("Tên bộ đề");
  assert.equal(await evaluate("new URLSearchParams(location.search).get('documentId')"),secondDocument.id);
  const originalStatuses=data.documents.map(document=>document.status);
  data.documents.forEach(document=>{document.status="uploaded";});
  await send("Page.navigate",{url:origin});await waitText("Tài liệu mới thêm");await clickLabel("Chọn PDF để tạo đề");
  await waitText("Chưa có PDF đã trích xuất văn bản để tạo đề");
  assert.equal(await evaluate(`document.querySelector('[aria-label="Dùng PDF PDF thứ hai"]').getAttribute('aria-disabled')`),"true");
  await viewport(390,844);await shot("home-quiz-unavailable-390.png");
  data.documents.forEach((document,index)=>{document.status=originalStatuses[index];});
  await click("Đóng");
  for (const [width,height] of [[320,740],[390,844]]) {
    await viewport(width,height);
    assert.ok(await evaluate(`(()=>{const row=[...document.querySelectorAll('[aria-label^="Mở hội thoại "]')].at(-1);
      const tab=document.querySelector('[role=tab]');if(!row||!tab)return false;
      row.scrollIntoView({block:'end'});const box=row.getBoundingClientRect();
      return box.top>=0&&box.bottom<=tab.getBoundingClientRect().top&&box.height>=48;})()`),`Recent conversation accessible at ${width}px`);
    await shot(`home-recent-chat-${width}.png`);
  }
  await viewport(768,900);await shot("home-data-tablet.png");
  const recentConversation=data.conversations.at(-1);
  await clickLabel(`Mở hội thoại ${recentConversation.title}`);
  await until(()=>evaluate(`new URLSearchParams(location.search).get('conversationId')===${JSON.stringify(recentConversation.id)}`),"recent conversation route");
  await click("Cá nhân");await waitText("Lưu hồ sơ");await shot("personal-tablet.png");
  assert.ok(!requests.some(url=>/^https?:/.test(url)&&!url.startsWith(origin)),"App contacted external endpoint");assert.deepEqual(errors,[]);
  const summary={result:"PASS",backend:"HTTP fixtures only",geminiCalls:0,neonWrites:0,fixtureChatRequests:data.asks,fixtureEmbeddingRequests:data.indexes,screenshots:run,checks:["five tabs and onboarding","empty chat","course creation","DocumentPicker upload","AI-off gate and chat from extracted chunks without mandatory embedding","chat/source citation rendering","switch PDFs, approval, optional progressive indexing and quiz routing","multi-PDF choice and unusable source","recent conversation visible above tabs and opens the correct history","disabled legacy deep links","loading/error/retry","320/390/768/1440 responsive","no external app requests"]};
  await writeFile(path.join(run,"result.json"),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));
}catch(error){if(socket?.readyState===WebSocket.OPEN){await shot("failure.png").catch(()=>{});console.error("UI text:",(await body().catch(()=>"unavailable")).slice(-1800));}throw error;}
finally{if(socket?.readyState===WebSocket.OPEN)await send("Browser.close").catch(()=>{});socket?.close();chrome?.kill();if(server)await new Promise(resolve=>server.close(resolve));}
