// Frontend-only browser regression. HTTP fixtures are isolated from Neon/Gemini.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const site = path.join(project,"dist/ui-review");
const run = path.join(project,".expo/ui-review",randomUUID());
const origin = "http://127.0.0.1:18111";
const date = "2026-11-30T10:00:00Z";
const user = {id:randomUUID(),email:"ui-fixture@example.com",display_name:"Sinh viên thử nghiệm",role:"student",is_active:true};
const session = {access_token:"isolated-ui-fixture-token",token_type:"bearer",expires_in:3600,refresh_token:null,user};
const data = { authenticated:false, subjects:[], documents:[], conversations:[], history:new Map(), ai:false, failSubjects:false, failHistoryOnce:true, delaySubjects:0, asks:0, indexes:0 };
const observed = [];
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
async function fill(label,text){assert.ok(await evaluate(`(()=>{const el=document.querySelector('[aria-label='+${JSON.stringify(JSON.stringify(label))}+']');if(!el)return false;el.focus();el.select();return true;})()`));await send("Input.insertText",{text});}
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
  if(route.endsWith("/index")){const doc=data.documents.find(d=>d.id===route.split("/")[2]);doc.embedded_chunk_count=doc.chunk_count;data.indexes++;return json(res,{document_id:doc.id,chunk_count:doc.chunk_count,embedded_chunk_count:doc.embedded_chunk_count,embedding_model:"mock-ui-only",embedding_dimensions:768});}
  if(route==="/chat/status")return json(res,{enabled:data.ai,configured:true,embedding_model:"mock-ui-only",embedding_dimensions:768,chat_model:"mock-ui-only",message:"UI fixture"});
  if(route==="/chat/conversations")return json(res,data.conversations);
  if(/^\/chat\/conversations\/[^/]+$/.test(route)){
    if(data.failHistoryOnce){data.failHistoryOnce=false;return json(res,{detail:"History GET interrupted after answer was received"},503);}
    return json(res,data.history.get(route.split("/")[3]));
  }
  if(route==="/chat/ask"){
    data.asks++;const doc=data.documents.find(d=>d.id===input.document_id)??data.documents[0];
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
  for(const port of [18111,18117]){const probe=createServer();await new Promise((resolve,reject)=>probe.once("error",reject).listen(port,"127.0.0.1",resolve));await new Promise(resolve=>probe.close(resolve));}
  await writeFile(path.join(run,"ui-fixture.pdf"),"%PDF-1.4\nUI-only picker fixture\n%%EOF");
  server=createServer(async(req,res)=>{try{const url=new URL(req.url,origin);if(url.pathname.startsWith("/api/"))return await api(req,res,url);let target=path.resolve(site,"."+decodeURIComponent(url.pathname));if(target!==site&&!target.startsWith(site+path.sep)){res.writeHead(403).end();return;}let bytes;try{bytes=await readFile(target);}catch{target=path.join(site,"index.html");bytes=await readFile(target);}res.writeHead(200,{"Content-Type":{'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.ico':'image/x-icon','.ttf':'font/ttf'}[path.extname(target)]??'application/octet-stream'}).end(bytes);}catch(error){errors.push(String(error));res.writeHead(500).end();}});
  await new Promise((resolve,reject)=>server.once("error",reject).listen(18111,"127.0.0.1",resolve));
  chrome=spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",["--headless=new","--remote-debugging-port=18117",`--user-data-dir=${path.join(run,"chrome")}`,"--no-first-run","--disable-default-apps","--disable-background-networking","about:blank"],{windowsHide:true,stdio:"ignore"});
  const page=await until(async()=>{try{return (await(await fetch("http://127.0.0.1:18117/json/list")).json()).find(p=>p.type==="page");}catch{return null;}},"Chrome");
  socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
  socket.addEventListener("message",message=>{const value=JSON.parse(message.data);if(value.id){const callback=pending.get(value.id);pending.delete(value.id);if(value.error)callback?.reject(new Error(value.error.message));else callback?.resolve(value.result);}else{events.push(value);if(value.method==="Runtime.exceptionThrown")errors.push(value.params.exceptionDetails.text);if(value.method==="Network.requestWillBeSent")requests.push(value.params.request.url);}});
  await send("Page.enable");await send("Runtime.enable");await send("Network.enable");await send("Page.setInterceptFileChooserDialog",{enabled:true});
  await viewport(1440,1000);await send("Page.navigate",{url:origin});await waitText("Chào mừng trở lại");
  await fill("Email","ui-fixture@example.com");await fill("Mật khẩu","Ui-fixture-password-2026!");await click("Đăng nhập");
  await waitText("Tạo môn học đầu tiên");await waitText("Chuẩn bị nguồn rồi đặt câu hỏi");
  assert.deepEqual(await evaluate("[...document.querySelectorAll('[role=tab]')].map(e=>e.textContent.trim())"),["Trang chủ","Môn học","Tài liệu","AI Chat","Ôn tập"]);
  await shot("home-empty-desktop.png");await viewport(390,844);await shot("home-empty-mobile.png");
  await click("AI Chat");await waitText("Thêm PDF để bắt đầu hỏi đáp");assert.equal(data.asks,0);await shot("chat-empty-mobile.png");
  await click("Trang chủ");await waitText("Tạo môn học đầu tiên");await click("Tạo môn học đầu tiên");await fill("Tên môn học","Cơ sở dữ liệu — UI fixture");await click("Lưu môn học");await waitText("Môn học gần đây");assert.equal(data.subjects.length,1);
  await click("Tài liệu");await waitText("Thư viện đang chờ PDF đầu tiên");await click("+ Thêm tài liệu PDF");await waitText("Chọn PDF từ thiết bị");await shot("upload-mobile.png");
  await click("Chọn PDF từ thiết bị");const chooser=await until(()=>events.find(e=>e.method==="Page.fileChooserOpened"),"file picker");await send("DOM.setFileInputFiles",{backendNodeId:chooser.params.backendNodeId,files:[path.join(run,"ui-fixture.pdf")]});
  await waitText("PDF đã được xử lý");assert.equal(data.documents.length,1);await click("Mở tài liệu vừa tải");await waitText("Hỏi AI về tài liệu này");await click("Hỏi AI về tài liệu này");await waitText("AI chưa sẵn sàng");
  assert.equal(await evaluate("(()=>{const e=document.querySelector('[aria-label=\"Câu hỏi cho StudyAI\"]');return e.disabled||e.readOnly;})()"),true);assert.equal(data.asks,0);assert.equal(data.indexes,0);await shot("chat-ai-off-mobile.png");
  data.ai=true;await click("Kiểm tra lại");await waitText("Chuẩn bị PDF cho AI");await click("Chuẩn bị PDF cho AI");await until(()=>evaluate("(()=>{const e=document.querySelector('[aria-label=\"Câu hỏi cho StudyAI\"]');return !e.disabled&&!e.readOnly;})()"),"indexed composer");
  await fill("Câu hỏi cho StudyAI","Giải thích nội dung trong PDF fixture");await click("Gửi");await waitText("Phản hồi HTTP fixture:");await waitText("Chưa đồng bộ được lịch sử");
  assert.equal(data.asks,1);await shot("chat-history-interrupted-mobile.png");await click("Tải lại lịch sử");
  await until(async()=>!(await body()).includes("Tải lại lịch sử"),"history recovered using GET only");
  await shot("chat-ready-mobile.png");assert.equal(data.asks,1);assert.equal(data.indexes,1);
  await viewport(1440,1000);await shot("chat-ready-desktop.png");
  await click("Ôn tập");await waitText("Tính năng đang được hoàn thiện.");assert.ok(!/migration|schema|database/i.test(await body()));await shot("review-desktop.png");
  for(const route of ["/flashcards","/flashcards/review","/flashcards/history","/flashcards/weaknesses",`/flashcards/decks/${randomUUID()}`,"/study","/study/new",`/study/plans/${randomUUID()}`,`/study/edit/${randomUUID()}`,`/study/tasks/${randomUUID()}`]){
    console.log('Checking deep link',route);await send("Page.navigate",{url:origin+route});await waitText("Tính năng đang được hoàn thiện.");assert.ok(!/migration|schema|database/i.test(await body()));
  }
  data.failSubjects=true;await send("Page.navigate",{url:origin+"/subjects"});await waitText("Kết nối thử nghiệm bị gián đoạn.");await shot("subjects-error-desktop.png");data.failSubjects=false;data.delaySubjects=900;await click("Thử lại");await waitText("Đang tải dữ liệu…");await shot("subjects-loading-desktop.png");await waitText("Cơ sở dữ liệu — UI fixture");data.delaySubjects=0;
  await viewport(320,740);await shot("subjects-small-mobile.png");await viewport(1440,1000);
  await send("Page.navigate",{url:origin});await waitText("Tài liệu mới thêm");await shot("home-data-desktop.png");
  assert.ok(!requests.some(url=>/^https?:/.test(url)&&!url.startsWith(origin)),"App contacted external endpoint");assert.deepEqual(errors,[]);
  const summary={result:"PASS",backend:"HTTP fixtures only",geminiCalls:0,neonWrites:0,fixtureChatRequests:data.asks,fixtureEmbeddingRequests:data.indexes,screenshots:run,checks:["five tabs and onboarding","empty chat","course creation","DocumentPicker upload","AI off and indexing gate","chat/source citation rendering","disabled legacy deep links","loading/error/retry","320/390/1440 responsive","no external app requests"]};
  await writeFile(path.join(run,"result.json"),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary,null,2));
}catch(error){if(socket?.readyState===WebSocket.OPEN){await shot("failure.png").catch(()=>{});console.error("UI text:",(await body().catch(()=>"unavailable")).slice(-1800));}throw error;}
finally{if(socket?.readyState===WebSocket.OPEN)await send("Browser.close").catch(()=>{});socket?.close();chrome?.kill();if(server)await new Promise(resolve=>server.close(resolve));}
