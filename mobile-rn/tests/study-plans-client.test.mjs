import assert from "node:assert/strict";
import { before,after,test } from "node:test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

let server,api,dates;
const received=[];
before(async()=>{
  server=createServer(async(req,res)=>{
    const blocks=[];for await(const block of req)blocks.push(block);
    const raw=Buffer.concat(blocks).toString();
    received.push({path:req.url,method:req.method,auth:req.headers.authorization,body:raw?JSON.parse(raw):undefined});
    res.writeHead(200,{"Content-Type":"application/json"}).end('{}');
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const context=vm.createContext({process:{env:{EXPO_PUBLIC_WEB_API_URL:`http://127.0.0.1:${server.address().port}`}},fetch,AbortController,setTimeout,clearTimeout});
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
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));});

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
