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
const site=path.resolve(project,process.argv[2]??"dist/completion-e2e");
const origin="http://127.0.0.1:18116";
const marker=randomUUID();
let api,web,chrome,socket,nextId=0;
const pending=new Map(),events=[],errors=[],requests=[];
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,label,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){const value=await check();if(value)return value;await sleep(120);}throw new Error(`Timeout: ${label}`);}
function send(method,params={}){return new Promise((resolve,reject)=>{const id=++nextId;const timer=setTimeout(()=>{pending.delete(id);reject(new Error(`CDP timeout ${method}`));},20000);pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject});socket.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result?.value;}
const body=()=>evaluate("document.body?.innerText ?? ''");
const waitText=text=>until(async()=>(await body()).includes(text),text);
async function click(text){assert.ok(await evaluate(`(()=>{const e=[...document.querySelectorAll('[role="button"],[role="tab"],[role="radio"],button,a')].find(e=>e.getClientRects().length&&!e.closest('[aria-hidden="true"]')&&e.textContent.trim()===${JSON.stringify(text)});if(!e)return false;e.scrollIntoView({block:'center'});e.click();return true;})()`),`Missing ${text}`);await sleep(180);}
async function clickLabel(label){assert.ok(await evaluate(`(()=>{const e=[...document.querySelectorAll('[aria-label]')].find(e=>e.getAttribute('aria-label')===${JSON.stringify(label)}&&e.getClientRects().length&&!e.closest('[aria-hidden="true"]'));if(!e)return false;e.click();return true;})()`),`Missing ${label}`);}
async function fill(label,text){
  await until(()=>evaluate(`(()=>{const e=[...document.querySelectorAll('input[aria-label],textarea[aria-label]')].find(e=>
    e.getAttribute('aria-label')===${JSON.stringify(label)}&&e.getClientRects().length&&!e.closest('[aria-hidden="true"]')&&!e.disabled);
    if(!e)return false;e.focus();e.select();return document.activeElement===e;})()`),`editable field ${label}`);
  await send("Input.insertText",{text});await sleep(150);
}
async function shot(name){const r=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});await writeFile(path.join(run,name),Buffer.from(r.data,"base64"));}
async function navigate(route){await send("Page.navigate",{url:origin+route});}
async function pickPdf(name){
  await until(()=>evaluate(`[...document.querySelectorAll('[role=button],button')].some(button=>
    button.getClientRects().length && !button.closest('[aria-hidden="true"]') && !button.matches(':disabled,[aria-disabled="true"]') &&
    button.textContent.trim()==='Chọn PDF từ thiết bị')`),"PDF picker is ready");
  await click("Chọn PDF từ thiết bị");
  await until(()=>evaluate("!!document.querySelector('input[type=file]')"),"PDF input");
  const {result}=await send("Runtime.evaluate",{expression:"document.querySelector('input[type=file]')"});
  await send("DOM.setFileInputFiles",{objectId:result.objectId,files:[path.join(run,name)]});
}
async function captureResponsive(name){
  await shot(`${name}-390.png`);
  await send("Emulation.setDeviceMetricsOverride",{width:320,height:740,deviceScaleFactor:1,mobile:true});
  await until(()=>evaluate("innerWidth===320&&document.documentElement.scrollWidth<=innerWidth"),`${name} fits 320 px`);
  await shot(`${name}-320.png`);
  for (const [width,height] of [[375,812],[430,932],[768,900],[1366,900],[1440,900],[1920,1080]]) {
    await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
    await until(()=>evaluate(`innerWidth===${width}&&document.documentElement.scrollWidth<=innerWidth`),`${name} fits ${width} px`);
    await shot(`${name}-${width}.png`);
  }
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await until(()=>evaluate("innerWidth===390"),"restore 390 px");
}
async function startBackend(){
  api=spawn(path.join(backend,".venv/Scripts/python.exe"),["scripts/local_e2e_server.py"],{cwd:backend,windowsHide:true,stdio:"ignore",env:{
    ...process.env,STUDYAI_LOCAL_E2E:"1",STUDYAI_LOCAL_E2E_ROOT:run,STUDYAI_LOCAL_E2E_MARKER:marker,
  }});
  await until(async()=>{try{
    const identity=await(await fetch("http://127.0.0.1:18115/__local_test_identity__")).json();
    return identity.marker===marker&&identity.database==="SQLite"&&identity.ai==="mock";
  }catch{return false;}},"isolated backend");
}
async function enterGoal(title,examDate,minutes="60"){
  await waitText("Thiết lập mục tiêu");
  await fill("Tên kế hoạch",title);
  await fill("Ngày thi (YYYY-MM-DD)",examDate);
  await waitText("ngày đến kỳ thi");
  await waitText("Mặc định 60 phút/ngày");
  await fill("Số phút có thể học mỗi ngày",minutes);
}
async function enterGeminiWizard(title,examDate){
  await waitText("Chọn môn học và PDF");
  await waitText("Cơ sở dữ liệu E2E");
  await click("Cơ sở dữ liệu E2E");
  await waitText("e2e-study-plan");await click("e2e-study-plan");
  await enterGoal(title,examDate);
  await click("Tiếp tục");await waitText("Chọn cách lập lịch");await click("Phân tích bằng Gemini");
  await click("Tiếp tục");await waitText("Kiểm tra phạm vi phân tích");
}

try{
  await mkdir(run,{recursive:true});
  for(const port of [18115,18116,18117]){const probe=createServer();await new Promise((resolve,reject)=>probe.once("error",reject).listen(port,"127.0.0.1",resolve));await new Promise(resolve=>probe.close(resolve));}
  await startBackend();
  web=createServer(async(req,res)=>{try{let target=path.resolve(site,"."+decodeURIComponent(new URL(req.url,origin).pathname));if(target!==site&&!target.startsWith(site+path.sep)){res.writeHead(403).end();return;}let bytes;try{bytes=await readFile(target);}catch{target=path.join(site,"index.html");bytes=await readFile(target);}res.writeHead(200,{"Content-Type":{'.js':'text/javascript','.html':'text/html','.css':'text/css','.png':'image/png','.ico':'image/x-icon'}[path.extname(target)]??'application/octet-stream'}).end(bytes);}catch{res.writeHead(500).end();}});
  await new Promise((resolve,reject)=>web.once("error",reject).listen(18116,"127.0.0.1",resolve));
  chrome=spawn("C:/Program Files/Google/Chrome/Application/chrome.exe",["--headless=new","--disable-background-networking","--no-first-run","--disable-default-apps","--remote-debugging-port=18117",`--user-data-dir=${path.join(run,"chrome")}`,"about:blank"],{windowsHide:true,stdio:"ignore"});
  const target=await until(async()=>{try{return(await(await fetch("http://127.0.0.1:18117/json/list")).json()).find(p=>p.type==="page");}catch{return false;}},"Chrome");
  socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
  socket.addEventListener("message",message=>{const v=JSON.parse(message.data);if(v.id){const p=pending.get(v.id);pending.delete(v.id);v.error?p?.reject(new Error(v.error.message)):p?.resolve(v.result);}else{events.push(v);if(v.method==="Runtime.exceptionThrown")errors.push(v.params.exceptionDetails.text);if(v.method==="Network.requestWillBeSent")requests.push(v.params.request.url);}});
  await send("Page.enable");await send("Runtime.enable");await send("Network.enable");await send("Page.setInterceptFileChooserDialog",{enabled:true});await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await navigate("/");await waitText("Chào mừng trở lại");await click("Chưa có tài khoản? Đăng ký");await waitText("Tạo tài khoản học tập");await fill("Tên hiển thị","Sinh viên kiểm thử");await fill("Email",`browser-${randomUUID()}@example.com`);await fill("Mật khẩu","Isolated-ui-password-2026!");await click("Tạo tài khoản");
  await waitText("Bắt đầu từ tài liệu của bạn");await shot("home-no-pdf.png");await captureResponsive("home-empty");await click("Thêm tài liệu");
  await waitText("Tên môn học");await fill("Tên môn học","Cơ sở dữ liệu E2E");await click("Lưu môn học");await waitText("Quản lý môn");
  await click("+ Thêm tài liệu PDF");await pickPdf("e2e-course.pdf");
  await waitText("PDF đã được xử lý");await click("Mở tài liệu vừa tải");await waitText("Hỏi AI về tài liệu này");const documentRoute=await evaluate("location.pathname");await shot("document-real-api.png");
  await click("Hỏi AI về tài liệu này");await waitText("Chuẩn bị PDF cho AI");
  assert.ok(await evaluate(`Array.from(document.querySelectorAll('[role="button"],button')).some(button => button.textContent.trim() === 'Gửi' && button.matches(':disabled,[aria-disabled="true"]'))`),"unindexed PDF blocks sending");
  await fill("Câu hỏi cho StudyAI","Explain primary keys");await click("Chuẩn bị PDF cho AI");
  await until(()=>evaluate(`Array.from(document.querySelectorAll('[role="button"],button')).some(button => button.textContent.trim() === 'Gửi' && !button.matches(':disabled,[aria-disabled="true"]'))`),"sending enabled after indexing");
  await click("Gửi");await waitText("MOCK AI:");await shot("chat-real-api-mock-ai.png");await captureResponsive("tutor");
  await send("Runtime.evaluate",{expression:"document.querySelector('[aria-label^=\"Mở nguồn \"]').click()",userGesture:true});
  await until(()=>events.some(e=>e.method==="Network.responseReceived"&&e.params.response.url.endsWith('/file?page=1')&&e.params.response.status===200),"citation opens protected actual PDF page");
  const citationTabs=await send("Target.getTargets");
  for(const tab of citationTabs.targetInfos.filter(tab=>tab.type==="page"&&tab.targetId!==target.id&&(tab.url==="about:blank"||tab.url.startsWith("blob:"))))await send("Target.closeTarget",{targetId:tab.targetId});
  await send("Page.bringToFront");
  await navigate(documentRoute);await waitText("Tóm tắt bằng AI");await click("Tóm tắt bằng AI");await waitText("Chuẩn bị phạm vi tóm tắt");await click("Chuẩn bị phạm vi tóm tắt");await waitText("Tạo / tiếp tục bản tóm tắt");await click("Tạo / tiếp tục bản tóm tắt");await waitText("Đồng ý xử lý phần còn lại");await click("Đồng ý xử lý phần còn lại");await waitText("Đã có bản tóm tắt cuối");await shot("summary-real-api-mock-ai.png");
  await navigate("/review");await waitText("Chưa có bộ đề");
  await click("Chọn PDF để tạo đề");await waitText("e2e-course");await clickLabel("Dùng PDF e2e-course");await waitText("Tên bộ đề");
  assert.equal(await evaluate("new URLSearchParams(location.search).get('documentId')"),documentRoute.split("/").at(-1));
  await navigate("/review");await waitText("Mở thẻ ghi nhớ");await click("Mở thẻ ghi nhớ");await waitText("Chưa có bộ thẻ ghi nhớ");
  await navigate(documentRoute);await waitText("Tạo bài kiểm tra bằng AI");await click("Tạo bài kiểm tra bằng AI");await waitText("Tên bộ đề");await fill("Tên bộ đề","Bài kiểm tra E2E");await click("Yêu cầu đề xuất AI");await waitText("MOCK AI question 5");
  await click("Sửa câu hỏi");await fill("Câu hỏi","Câu hỏi đã chỉnh sửa E2E");
  await fill("Các đáp án, mỗi dòng một đáp án","Edited A\nEdited B\nEdited C");
  await click("Giữ câu hỏi trong bản nháp");await waitText("cần đủ 4 đáp án khác nhau");
  await fill("Các đáp án, mỗi dòng một đáp án","Edited A\nEdited B\nEdited C\nEdited D");
  await fill("Số thứ tự đáp án đúng (bắt đầu từ 1)","2");
  await click("Giữ câu hỏi trong bản nháp");await waitText("Câu hỏi đã chỉnh sửa E2E");
  await click("Lưu bộ đề và mở bài làm");await waitText("Nộp bài để chấm điểm");
  for(let index=0;index<4&&!(await body()).includes("Câu hỏi đã chỉnh sửa E2E");index++)await click("Câu tiếp →");
  await waitText("Câu hỏi đã chỉnh sửa E2E");
  while(!(await body()).includes("Câu 1/5"))await click("← Câu trước");
  await shot("quiz-take-real-api.png");await captureResponsive("quiz");
  const savedQuiz=events.find(e=>e.method==="Network.requestWillBeSent"&&e.params.request.url==="http://127.0.0.1:18115/quizzes"&&e.params.request.method==="POST");
  const savedQuestion=JSON.parse(savedQuiz.params.request.postData).questions.find(q=>q.prompt==="Câu hỏi đã chỉnh sửa E2E");
  assert.deepEqual(savedQuestion.options,["Edited A","Edited B","Edited C","Edited D"]);assert.equal(savedQuestion.correct_index,1);
  await click((await body()).includes("A. Edited A")?"A. Edited A":"A. A");await waitText("Đã chọn 1/5 câu");await click("Nộp bài để chấm điểm");await click("Xác nhận nộp bài");await waitText("Kết quả bài làm");await waitText("4 bỏ trống");await shot("quiz-result-real-api.png");await click("Tự luyện lại các câu sai");await waitText("Luyện nhanh bằng các câu hỏi đã lưu");
  await navigate("/review");await waitText("Thống kê kết quả theo môn học");await click("Thống kê kết quả theo môn học");await waitText("1 lượt làm bài");await waitText("Cơ sở dữ liệu E2E");await shot("statistics-real-api.png");
  await navigate("/");
  await waitText("Tạo lộ trình học tập");await waitText("Tài liệu mới thêm");await waitText("Nguồn tạo đề · e2e-course");
  await shot("home-pdf-no-plan.png");await captureResponsive("home-library");await clickLabel("Tạo đề từ PDF");
  await waitText("Tên bộ đề");
  assert.equal(await evaluate("new URLSearchParams(location.search).get('documentId')"),documentRoute.split("/").at(-1));
  await navigate("/");await waitText("Tạo lộ trình học tập");await click("Tạo lộ trình học tập");
  await waitText("Chọn môn học và PDF");await waitText("Cơ sở dữ liệu E2E");await captureResponsive("plan-wizard");await click("Cơ sở dữ liệu E2E");
  const examDate=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
  await waitText("Tải PDF vào môn này");await click("Tải PDF vào môn này");await waitText("Chọn PDF từ thiết bị");
  await pickPdf("e2e-study-plan.pdf");
  await waitText("đã chọn 1");await shot("plan-sources.png");await enterGoal("Lộ trình cá nhân E2E",examDate,"1");
  await click("Chọn ngày thi");await waitText("Đóng lịch");await shot("plan-date-picker.png");await click("Đóng lịch");
  await fill("Điểm mục tiêu (thang 10)","8,5");await click("Chưa học, muốn bắt đầu từ đầu");
  await shot("plan-form-real-api.png");
  await click("Tiếp tục");await waitText("Chọn cách lập lịch");await clickLabel("Lộ trình cơ bản theo quy tắc");await click("Tiếp tục");await waitText("Xem trước lịch học");
  await click("Xem trước lịch học");await waitText("Lịch học dự kiến");await click("Lưu lộ trình");await waitText("Lộ trình cá nhân E2E");
  const planRoute=await evaluate("location.pathname");
  await navigate("/");await waitText("Hôm nay chưa có bài học trong lịch này.");await waitText("Mở bài tiếp theo");await shot("home-no-lesson-today.png");
  await click("Xem ngay");await waitText("Chỉnh mục tiêu");await click("Chỉnh mục tiêu");await waitText("Thiết lập mục tiêu");
  await fill("Số phút có thể học mỗi ngày","60");await click("Tiếp tục");await waitText("Xem trước lịch học");await click("Xem trước lịch học");
  await waitText("Lịch sau khi áp dụng");await waitText("Lịch hiện tại");await shot("edit-goal-preview.png");
  await click("Xác nhận áp dụng mục tiêu");await waitText("Chỉnh mục tiêu");await waitText("Tiếp tục học");await shot("plan-detail-real-api.png");await captureResponsive("plan-detail");
  const rescheduleRequests=()=>events.filter(event=>event.method==="Network.requestWillBeSent"&&event.params.request.method==="POST"&&event.params.request.url.endsWith("/reschedule")).length;
  await click("Xếp lại lịch từ hôm nay");await waitText("Xác nhận xếp lại lịch");await shot("reschedule-confirmation.png");
  await click("Giữ lịch hiện tại");assert.equal(rescheduleRequests(),0);
  await click("Xếp lại lịch từ hôm nay");await click("Xác nhận xếp lại lịch");
  await until(()=>rescheduleRequests()===1,"confirmed rescheduling request");
  await until(async()=>!(await body()).includes("Xác nhận xếp lại lịch"),"confirmed rescheduling saved");
  await waitText("Tiếp tục học");
  const todayDate=await evaluate("new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())");
  const tomorrowDate=new Date(new Date(`${todayDate}T00:00:00Z`).getTime()+86400000).toISOString().slice(0,10);
  const moveRequests=()=>events.filter(event=>event.method==="Network.requestWillBeSent"&&
    event.params.request.method==="POST"&&event.params.request.url.includes("/study/tasks/")&&
    event.params.request.url.endsWith("/reschedule")).length;
  await click("Dời lịch bài này");await waitText("Dời lịch bài học");await click("Hủy dời lịch");
  assert.equal(moveRequests(),0);
  await click("Dời lịch bài này");await fill("Ngày học mới (YYYY-MM-DD)",tomorrowDate);await shot("move-lesson-390.png");
  await click("Xác nhận dời lịch");await waitText("Đã dời lịch đến");
  await until(()=>moveRequests()===1,"single lesson rescheduled");
  const moveEvent=events.find(event=>event.method==="Network.requestWillBeSent"&&
    event.params.request.method==="POST"&&event.params.request.url.includes("/study/tasks/")&&
    event.params.request.url.endsWith("/reschedule"));
  const movedTaskId=moveEvent.params.request.url.split("/").at(-2);
  assert.equal(JSON.parse(moveEvent.params.request.postData).day,tomorrowDate);
  await navigate("/");await waitText("Hôm nay chưa có bài học trong lịch này.");
  await click("Mở bài tiếp theo");await waitText("Mở trang 1");
  assert.equal(await evaluate("location.pathname.split('/').at(-1)"),movedTaskId);
  await navigate(planRoute);await waitText("Lịch học");
  if(new Date(`${todayDate}T00:00:00Z`).getUTCDay()===0)await click("Sau →");
  const tomorrowLabel=new Date(`${tomorrowDate}T00:00:00Z`).toLocaleDateString("vi-VN",{
    timeZone:"UTC",day:"2-digit",month:"2-digit",year:"numeric",
  });
  await until(()=>evaluate(`[...document.querySelectorAll('[aria-label]')].some(el=>el.getAttribute('aria-label').startsWith(${JSON.stringify(tomorrowLabel+", 1 bài học")}))`),"moved lesson shown in calendar");
  await clickLabel(`${tomorrowLabel}, 1 bài học, 5 phút`);
  await waitText("Dời lịch bài này");await click("Dời lịch bài này");await fill("Ngày học mới (YYYY-MM-DD)",todayDate);
  await click("Xác nhận dời lịch");await waitText("Đã dời lịch đến");await waitText("Tiếp tục học");
  await click("Tiếp tục học");await waitText("Mở trang 1");const ruleLesson=await evaluate("location.pathname");
  await waitText("Ý chính từ PDF");await waitText("A transaction groups database changes into one atomic operation.");
  await click("Xem đoạn đối chiếu");await waitText("Ẩn đoạn đối chiếu");
  await navigate("/");await waitText("Tiếp tục học");await shot("home-lesson-today.png");await captureResponsive("home-active-plan");
  const text=await body();assert.ok(text.indexOf("Lộ trình đang học")<text.indexOf("Tính năng nổi bật"));
  assert.ok(text.indexOf("Tính năng nổi bật")<text.indexOf("Bài học hôm nay"),"mobile home follows the approved shortcut and lesson order");
  assert.equal(text.split("Tạo lộ trình học tập").length-1,0,"an active plan must not promote creating another plan");
  await clickLabel("Tiếp tục học");await waitText("Mở trang 1");
  assert.equal(await evaluate("location.pathname"),ruleLesson,"Home and plan open the same saved lesson");
  await click("Hoàn thành bài học");await waitText("Đã lưu tiến độ tự đánh giá.");await navigate("/");await waitText("Đã hoàn thành lộ trình");
  await waitText("1/1 bài đã hoàn thành");await waitText("Tạo mục tiêu mới");
  await shot("study-goal-and-today.png");
  for(const [width,height] of [[320,740],[768,900],[1440,1000]]){
    await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<600});
    await until(()=>evaluate(`innerWidth===${width}&&document.documentElement.scrollWidth<=innerWidth`),`home layout at ${width}px`);
    await shot(`study-home-${width}.png`);
  }
  await send("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await click("Lộ trình");await until(()=>evaluate("location.pathname==='/study'"),"study tab route");
  await waitText("Tạo lộ trình học tập");await click("Tạo lộ trình học tập");
  await enterGeminiWizard("Lộ trình chủ đề E2E",examDate);await shot("gemini-wizard.png");await click("Kiểm tra phạm vi phân tích");
  await waitText("Cần duyệt phạm vi và ngân sách");
  const scope=(await body()).match(/\b[a-f0-9]{64}\b/)[0];
  const fixtureResponse=await fetch("http://127.0.0.1:18115/__local_test_curriculum__",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({marker,scope_digest:scope})});
  assert.deepEqual(await fixtureResponse.json(),{database:"SQLite",ai:"mock"});
  await click("Kiểm tra phạm vi phân tích");await waitText("Tạo lộ trình bằng AI ✨");await click("Tạo lộ trình bằng AI ✨");
  await waitText("Tiếp tục phân tích · lượt 1/2");await click("Tiếp tục phân tích · lượt 1/2");
  await waitText("Chủ đề đã kiểm chứng");await waitText("Giải thích cách giao dịch nhóm các thay đổi.");
  const topicChoice=await evaluate(`document.querySelector('[aria-label^="Ưu tiên "]')?.getAttribute('aria-label')`);
  assert.ok(topicChoice);
  await clickLabel(topicChoice);
  await click("Xác nhận chủ đề và soạn bài học");
  await waitText("Bản nháp lộ trình");
  const topicRequest=events.find(event=>event.method==="Network.requestWillBeSent"&&event.params.request.url.endsWith("/advance")
    &&event.params.request.postData&&JSON.parse(event.params.request.postData).confirm_topics);
  assert.deepEqual(JSON.parse(topicRequest.params.request.postData).priority_topics,[1]);
  await click("Đưa bài 2 lên");await fill("Tên bài 1","Bài giao dịch đã chỉnh E2E");await fill("Số phút bài 1","14");
  await click("Xem lại lịch sau khi chỉnh");
  await until(()=>evaluate(`Array.from(document.querySelectorAll('[role=button],button')).some(button=>button.textContent.trim()==='Lưu lộ trình theo chủ đề'&&!button.matches(':disabled,[aria-disabled=true]'))`),"recalculated preview");
  await click("Lưu lộ trình theo chủ đề");await waitText("Lộ trình chủ đề E2E");await waitText("Bài giao dịch đã chỉnh E2E");
  const publishedCurriculum=await evaluate("location.pathname");await navigate(publishedCurriculum);
  await waitText("Bài giao dịch đã chỉnh E2E");await waitText("1 chủ đề trong lộ trình");
  await click("Tiếp tục học");await waitText("Mục tiêu bài học");await waitText("Tự kiểm tra sau bài học");
  const lessonTabs=await evaluate("[...document.querySelectorAll('[role=tab]')].map(tab=>tab.textContent.trim()).filter(label=>['Nội dung','Hỏi đáp AI','Quiz nhanh'].includes(label))");
  assert.deepEqual(lessonTabs,["Nội dung","Hỏi đáp AI","Quiz nhanh"]);
  await shot("curriculum-lesson-tabs.png");
  await captureResponsive("lesson-detail");
  const lessonRoute=await evaluate("location.pathname");
  await click("Xem đáp án");await waitText("Các thay đổi trên cơ sở dữ liệu.");await shot("curriculum-lesson-mock.png");
  await click("Lưu câu tự kiểm tra thành thẻ");await waitText("Giao dịch giúp ích như thế nào?");
  await click("+ Thêm thẻ thủ công");await fill("Câu hỏi","Câu hỏi ôn E2E");await fill("Đáp án","Đáp án ôn E2E");await click("Lưu thẻ");
  await waitText("Đã lưu thẻ.");await click("Ôn thẻ đến hạn trong bộ");await waitText("Thẻ 1/2");await captureResponsive("flashcards-front");
  await click("Thẻ tiếp →");await waitText("Thẻ 2/2");await click("← Thẻ trước");await waitText("Thẻ 1/2");
  await clickLabel("Lật thẻ để xem đáp án");await waitText("Chạm để ẩn đáp án");await shot("flashcards-review-real-api.png");
  await click("Đã nhớ");await waitText("Đã lưu Nhớ.");await click("Lịch sử ôn tập");await waitText("Lịch sau lượt này");await shot("flashcards-history-real-api.png");
  await navigate(lessonRoute);await waitText("Tự kiểm tra sau bài học");
  await click("Hỏi đáp AI");await click("Mở Gia sư AI");await waitText("Về bài học");
  await waitText("Bài học ·");await shot("lesson-tutor-source.png");
  await click("Về bài học");await waitText("Tự kiểm tra sau bài học");
  await click("Quiz nhanh");await click("Tạo câu hỏi theo bài học");await waitText("Tạo câu hỏi theo bài học");
  await fill("Tên bộ đề","Kiểm tra chủ đề E2E");await click("Yêu cầu đề xuất AI");await waitText("MOCK AI question 5");
  await click("Lưu bộ đề và mở bài làm");await waitText("Nộp bài để chấm điểm");
  const taskQuiz=events.filter(e=>e.method==="Network.requestWillBeSent"&&e.params.request.url==="http://127.0.0.1:18115/quizzes"&&e.params.request.method==="POST")
    .map(e=>JSON.parse(e.params.request.postData)).find(body=>body.task_id);
  assert.ok(taskQuiz,"Quiz is linked to the lesson task");
  const firstExam=await evaluate("location.pathname");
  for(let attempt=0;attempt<2;attempt++){
    if(attempt){await navigate(firstExam);await waitText("Nộp bài để chấm điểm");}
    for(let index=0;index<3;index++){
      if(index)await click("Câu tiếp →");
      await click("B. B");
      await waitText(`Đã chọn ${index+1}/5 câu`);
    }
    await click("Nộp bài để chấm điểm");await click("Xác nhận nộp bài");
    await waitText("Nhờ Gia sư giải thích câu này");
  }
  await click("Nhờ Gia sư giải thích câu này");await waitText("Soạn câu hỏi giải thích");
  await click("Soạn câu hỏi giải thích");await until(()=>evaluate(`document.querySelector('[aria-label="Câu hỏi cho StudyAI"]')?.value.includes("Dựa trên PDF của bài học")`),"draft explanation");
  await waitText("Chuẩn bị PDF cho AI");await click("Chuẩn bị PDF cho AI");
  await until(()=>evaluate(`Array.from(document.querySelectorAll('[role=button],button')).some(button=>button.textContent.trim()==='Gửi'&&!button.matches(':disabled,[aria-disabled=true]'))`),"lesson tutor can send");
  await click("Gửi");await waitText("MOCK AI:");
  await fill("Câu hỏi cho StudyAI","Giải thích thêm bằng một ví dụ");
  await click("Gửi");await until(()=>evaluate(`document.body.innerText.split("MOCK AI:").length>=3`),"lesson follow-up");
  await shot("lesson-tutor-response.png");
  await navigate(publishedCurriculum);await waitText("Nên ôn lại");
  await click("Xác nhận áp dụng lịch đề xuất");await waitText("Điều chỉnh theo kết quả kiểm tra đã lưu");
  await shot("adaptation-real-api.png");
  await click("Chỉnh mục tiêu");await waitText("Thiết lập mục tiêu");await fill("Điểm mục tiêu (thang 10)","9,5");
  await click("Tiếp tục");await waitText("Xem trước lịch học");await click("Xem trước lịch học");await waitText("Lịch sau khi áp dụng");
  await click("Xác nhận áp dụng mục tiêu");await waitText("9,5/10");
  await navigate(lessonRoute);await waitText("Tự kiểm tra sau bài học");
  await click("Quiz nhanh");await waitText("Mở bài kiểm tra đã lưu");
  await click("Luyện từng câu");await waitText("Kiểm tra đáp án");
  assert.ok(!(await body()).includes("Đáp án đúng"));
  const practiceNumber=await evaluate("Number(document.body.innerText.match(/MOCK AI question (\\d+)/)?.[1])");
  assert.ok(Number.isInteger(practiceNumber)&&practiceNumber>0,"practice fixture question is visible");
  const wrongIndex=practiceNumber%4;
  await click(`${wrongIndex+1}. ${String.fromCharCode(65+wrongIndex)}`);
  await click("Kiểm tra đáp án");await waitText("Câu này cần ôn lại");
  await waitText("Đáp án đúng");await shot("quiz-practice-feedback.png");
  await navigate("/review");await waitText("Theo bài học");await click("Theo bài học");await waitText("Kiểm tra chủ đề E2E");
  await waitText("Ôn bài này");await shot("review-lessons-real-api.png");
  await captureResponsive("review-hub");
  await click("Ôn bài này");await waitText("Mở bài kiểm tra đã lưu");
  assert.equal(await evaluate("location.pathname"),lessonRoute,"weak-topic review opens the linked lesson");
  await navigate("/learning/statistics");await waitText("Đánh giá theo chủ đề bài học");await waitText("Nên ôn lại");
  await shot("statistics-knowledge.png");await captureResponsive("statistics");
  await click("Tuần này");await waitText("Điểm Quiz trung bình");await waitText("3 lượt");
  await click("Tháng này");await waitText("Ghi nhớ Flashcard");
  await click("Tất cả");await waitText("Đánh giá theo chủ đề bài học");
  await navigate("/study/new");await enterGeminiWizard("Kiểm tra nguồn bị từ chối E2E",examDate);await click("Kiểm tra phạm vi phân tích");
  await waitText("Phạm vi đã được duyệt");
  const invalidScope=(await body()).match(/\b[a-f0-9]{64}\b/)[0];
  const invalidFixture=await fetch("http://127.0.0.1:18115/__local_test_curriculum__",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({marker,scope_digest:invalidScope,variant:"invalid-page"})});
  assert.equal(invalidFixture.status,200);
  await click("Tạo lộ trình bằng AI ✨");await waitText("Tiếp tục phân tích · lượt 1/2");await click("Tiếp tục phân tích · lượt 1/2");
  await waitText("Chủ đề đã kiểm chứng");await click("Xác nhận chủ đề và soạn bài học");
  await waitText("Bài 1 · Trang trích dẫn không khớp đoạn PDF");
  assert.ok(!(await body()).includes("Lưu lộ trình theo chủ đề"));await shot("curriculum-source-rejected.png");
  await navigate("/subjects");await waitText("+ Thêm môn học");await click("+ Thêm môn học");
  await fill("Tên môn học","Toán E2E");await click("Lưu môn học");await waitText("Toán E2E");
  await navigate("/documents");await waitText("Cơ sở dữ liệu E2E");await waitText("Toán E2E");
  await click("Toán E2E");await waitText("Chưa có PDF trong mục này");
  assert.ok(!(await body()).includes("e2e-course"),"other subject does not show the previous subject's PDF");
  await click("Cơ sở dữ liệu E2E");await waitText("e2e-course");await shot("documents-by-subject.png");
  await navigate("/");await waitText("Cá nhân");await click("Cá nhân");await waitText("Lưu hồ sơ");await fill("Tên hiển thị","Tên đã cập nhật");await click("Lưu hồ sơ");await waitText("Đã lưu hồ sơ.");await shot("profile-real-api.png");await navigate("/");await waitText("Xin chào, Tên đã cập nhật!");
  const previousApi=api;
  assert.ok(previousApi.kill(),"stop the isolated FastAPI child");
  await until(()=>previousApi.exitCode!==null||previousApi.signalCode!==null,"FastAPI process stopped");
  await startBackend();
  await navigate(publishedCurriculum);await waitText("9,5/10");
  await navigate(lessonRoute);await waitText("Tự kiểm tra sau bài học");
  await navigate("/flashcards/history");await waitText("Lịch sau lượt này");
  await navigate(ruleLesson);await waitText("Tiến độ bài học");
  assert.ok(await evaluate("[...document.querySelectorAll('div')].some(el=>el.childElementCount===0&&el.textContent.trim()==='Hoàn thành')"),"completed status remains after reload and restart");
  await navigate("/personal");await waitText("Đăng xuất");await click("Đăng xuất");await waitText("Chào mừng trở lại");
  await click("Chưa có tài khoản? Đăng ký");await waitText("Tạo tài khoản học tập");await fill("Tên hiển thị","Tài khoản khác");
  await fill("Email",`other-${randomUUID()}@example.com`);await fill("Mật khẩu","Isolated-ui-password-2026!");
  await click("Tạo tài khoản");await waitText("Xin chào, Tài khoản khác!");
  await navigate(documentRoute);await waitText("Không tìm thấy tài liệu");
  assert.ok(!(await body()).includes("Mở PDF"),"foreign document must not expose file actions");
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth"));
  assert.ok(requests.filter(url=>/^https?:/.test(url)).every(url=>url.startsWith(origin)||url.startsWith("http://127.0.0.1:18115")),"External app request");assert.deepEqual(errors,[]);
  const report={result:"PASS",frontend:"Expo Web in Chrome; flows at 390px, home at 320/390/768/1440px",backend:"Real FastAPI/JWT/Argon2/SQLAlchemy/file storage",database:"Isolated SQLite; NOT PostgreSQL",ai:"Mock; pgvector distance adapter mocked",neonWrites:0,realAiCalls:0,checks:["register/restore","create subject","pick/upload/parse PDF","index/mock RAG/citations","complete summary","generate/edit question/options/correct answer/save Quiz","take/submit/server grade/history/wrong review","subject statistics","home states: no PDF, no plan, no lessons today, pending and completed","edit previews and same lesson from home and schedule","grounded curriculum preview/edit, publish, open lesson and self-check","flashcard from lesson, previous/next, flip, rate and review history","lesson quiz and tutor draft","adaptive schedule preview and confirmation","wrong-page diagnostic blocks curriculum publication","update/restore profile","restart FastAPI and reopen persisted data","foreign account gets no protected document actions"],artifacts:run};
  await writeFile(path.join(run,"result.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}catch(error){if(socket?.readyState===WebSocket.OPEN){await shot("failure.png").catch(()=>{});console.error("UI text:",(await body().catch(()=>"unavailable")).slice(-2200));}throw error;}
finally{if(socket?.readyState===WebSocket.OPEN)await send("Browser.close").catch(()=>{});socket?.close();chrome?.kill();api?.kill();if(web)await new Promise(resolve=>web.close(resolve));}
