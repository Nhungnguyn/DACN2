import assert from "node:assert/strict";
import { before,after,test } from "node:test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

let server,api,dates,selection,reading;
const received=[];
before(async()=>{
  server=createServer(async(req,res)=>{
    const blocks=[];for await(const block of req)blocks.push(block);
    const raw=Buffer.concat(blocks).toString();
    received.push({path:req.url,method:req.method,auth:req.headers.authorization,body:raw?JSON.parse(raw):undefined});
    res.writeHead(200,{"Content-Type":"application/json"}).end('{}');
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const context=vm.createContext({process:{env:{EXPO_PUBLIC_WEB_API_URL:`http://127.0.0.1:${server.address().port}`}},fetch,AbortController,URLSearchParams,setTimeout,clearTimeout});
  async function load(relative){
    const text=await readFile(new URL(relative,import.meta.url),"utf8");
    return new vm.SourceTextModule(ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText,{context});
  }
  const transport=await load("../src/services/api.ts");
  await transport.link(name=>{assert.equal(name,"react-native");return new vm.SyntheticModule(["Platform"],function(){this.setExport("Platform",{OS:"web"});},{context});});
  await transport.evaluate();
  const service=await load("../src/services/studyPlans.ts");
  await service.link(name=>{assert.equal(name,"./api");return transport;});
  await service.evaluate();api=service.namespace.studyApi;
  const dateModule=await load("../src/features/study/dateMath.ts");
  await dateModule.link(()=>{throw new Error("Date math must have no runtime imports");});
  await dateModule.evaluate();dates=dateModule.namespace;
  const selectionModule=await load("../src/features/study/planSelection.ts");
  await selectionModule.link(name=>{assert.equal(name,"../../services/studyPlans");return service;});
  await selectionModule.evaluate();selection=selectionModule.namespace;
  const readingModule=await load("../src/features/study/pageStudyNotes.ts");
  await readingModule.link(()=>{throw new Error("Reading notes must use only the supplied text");});
  await readingModule.evaluate();reading=readingModule.namespace;
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));});

test("reading notes use verbatim excerpts from the assigned page and preserve chunk overlap",()=>{
  const text = "A transaction groups database changes into one atomic operation. A rollback reverses the changes of an unfinished transaction. " +
    "A commit persists the database changes made by a completed transaction. The primary key identifies each individual record.";
  const chunks = [
    {chunk_index:2,page_start:7,page_end:7,text:text.slice(24)},
    {chunk_index:1,page_start:7,page_end:7,text:text.slice(0,174)},
    {chunk_index:0,page_start:6,page_end:6,text:"Content from the previous page."},
    {chunk_index:3,page_start:7,page_end:8,text:"Unresolved multi-page material."},
  ];
  const notes=reading.pageStudyNotes(chunks,7);
  assert.equal(notes.text,text);
  assert.equal(notes.excerpts.length,3);
  assert.ok(notes.excerpts.every(excerpt=>text.includes(excerpt)));
  assert.equal(reading.pageStudyNotes(chunks,9).text,"");
});

test("calendar week crosses year boundary using date-only arithmetic",()=>{
  assert.deepEqual(JSON.parse(JSON.stringify(dates.calendarRange("2026-12-31","week"))),{start:"2026-12-28",end:"2027-01-03"});
  assert.equal(dates.addDays("2026-12-31",1),"2027-01-01");
});
test("month view handles leap years and month navigation",()=>{
  assert.deepEqual(JSON.parse(JSON.stringify(dates.calendarRange("2028-02-15","month"))),{start:"2028-02-01",end:"2028-02-29"});
  assert.equal(dates.moveMonth("2026-01-31",1),"2026-02-01");
});
test("plan creation preserves timezone, daily budget, selected documents and authentication",async()=>{
  const input={title:"Fixture only",subject_id:"subject-fixture",document_ids:["doc-fixture"],exam_date:"2026-12-15",daily_minutes:45,timezone:"Asia/Ho_Chi_Minh"};
  await api.create("fixture-token",input);
  assert.equal(received.at(-1).path,"/study/plans");assert.equal(received.at(-1).method,"POST");
  assert.equal(received.at(-1).auth,"Bearer fixture-token");assert.deepEqual(received.at(-1).body,input);
});
test("progress retries preserve exact status, actual minutes, version and request id",async()=>{
  const input={status:"completed",expected_version:2,request_id:"task_fixture_completed",actual_minutes:12};
  await api.progress("fixture-token","task-fixture",input);const first=received.at(-1);
  await api.progress("fixture-token","task-fixture",input);
  assert.deepEqual(received.at(-1),first);assert.equal(first.path,"/study/tasks/task-fixture/progress");
});
test("calendar and unscheduled queries preserve selected range and pagination",async()=>{
  await api.calendar("fixture-token","plan-fixture","2026-12-01","2026-12-31");
  assert.equal(received.at(-1).path,"/study/plans/plan-fixture/calendar?start=2026-12-01&end=2026-12-31");
  await api.tasks("fixture-token","plan-fixture",{unscheduled:true,offset:50});
  const url=new URL(received.at(-1).path,"http://fixture");
  assert.equal(url.searchParams.get("unscheduled"),"true");assert.equal(url.searchParams.get("offset"),"50");
});

test("the same active plan wins regardless of input order or progress updates",()=>{
  const plan={id:"old",created_at:"2026-12-10",updated_at:"2026-12-17",
    exam_date:"2026-12-21",days_remaining:4,total_tasks:2,completed_tasks:0};
  const recent={...plan,id:"new",created_at:"2026-12-11",updated_at:"2026-12-11"};
  const later={...recent,id:"later",exam_date:"2026-12-22",days_remaining:5};
  assert.equal(selection.selectHomePlan([later,plan,recent]).id,"new");
  assert.equal(selection.selectHomePlan([recent,plan,later]).id,"new");
  assert.equal(selection.selectHomePlan([{...recent,completed_tasks:2},plan,later]).id,"old");
});

test("next lesson excludes completed or archived entries and resumes an in-progress lesson",()=>{
  const pending={id:"pending",status:"not_started",is_active:true};
  const active={id:"active",status:"in_progress",is_active:true};
  assert.equal(selection.nextStudyTask([pending,active]),active);
  assert.equal(selection.nextStudyTask([{...active,is_active:false},pending]),pending);
  assert.equal(selection.nextStudyTask([{...active,status:"completed"}]),undefined);
});

test("unfinished task lookup and assessment use authenticated, read-only endpoints",async()=>{
  await api.tasks("fixture-token","plan-fixture",{unfinished:true,limit:1});
  assert.equal(received.at(-1).path,"/study/plans/plan-fixture/tasks?limit=1&offset=0&unscheduled=false&unfinished=true");
  await api.assessments("fixture-token",{planId:"plan-fixture",subjectId:"subject-fixture"});
  assert.equal(received.at(-1).path,"/study/assessments?subject_id=subject-fixture&plan_id=plan-fixture");
  assert.equal(received.at(-1).method,"GET");
  assert.equal(received.at(-1).auth,"Bearer fixture-token");
});
