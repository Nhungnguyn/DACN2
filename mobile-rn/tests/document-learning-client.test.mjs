import assert from "node:assert/strict";
import { before,after,test } from "node:test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

let server,api,state;
const received=[];
let failOnce=false;
before(async()=>{
  server=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const body=Buffer.concat(chunks).toString();received.push({path:req.url,method:req.method,auth:req.headers.authorization,body:body?JSON.parse(body):null});
    if(failOnce){failOnce=false;res.writeHead(503,{"Content-Type":"application/json"}).end('{"detail":"Fixture connection loss after server processing"}');return;}
    res.writeHead(200,{"Content-Type":"application/json"}).end('{}');
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const context=vm.createContext({process:{env:{EXPO_PUBLIC_WEB_API_URL:`http://127.0.0.1:${server.address().port}`}},fetch,AbortController,setTimeout,clearTimeout});
  async function moduleAt(relative){
    const source=await readFile(new URL(relative,import.meta.url),"utf8");
    return new vm.SourceTextModule(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText,{context});
  }
  const transport=await moduleAt("../src/services/api.ts");
  await transport.link(specifier=>{assert.equal(specifier,"react-native");return new vm.SyntheticModule(["Platform"],function(){this.setExport("Platform",{OS:"web"});},{context});});await transport.evaluate();
  const service=await moduleAt("../src/services/documentLearning.ts");
  await service.link(specifier=>{assert.equal(specifier,"./api");return transport;});await service.evaluate();api=service.namespace.learningApi;
  const logic=await moduleAt("../src/features/learning/learningState.ts");await logic.link(()=>{throw new Error("State helpers must have no runtime imports");});await logic.evaluate();state=logic.namespace;
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));});

test("summary page selection distinguishes full PDF from an explicit range",()=>{
  assert.deepEqual(JSON.parse(JSON.stringify(state.pageRange("",""))),{});
  assert.deepEqual(JSON.parse(JSON.stringify(state.pageRange("2","9"))),{page_start:2,page_end:9});
  for(const [start,end] of [["2",""],["0","2"],["9","2"],["1.5","3"]])assert.throws(()=>state.pageRange(start,end));
});

test("creating a summary only prepares it; a separate explicit call advances one batch",async()=>{
  const before=received.length;
  await api.startSummary("fixture-token","doc-1",state.pageRange("2","9"));
  assert.equal(received.length,before+1);
  assert.equal(received.at(-1).path,"/documents/doc-1/summaries");
  assert.deepEqual(received.at(-1).body,{page_start:2,page_end:9});
  await api.advanceSummary("fixture-token","job-1",0);
  assert.equal(received.length,before+2);assert.equal(received.at(-1).path,"/summaries/job-1/advance");
  assert.deepEqual(received.at(-1).body,{expected_successful_calls:0});
});

const fixtureExam=()=>({quiz:{id:"quiz-1"},submission_id:"00000000-0000-0000-0000-000000000001",revision:"a".repeat(64),questions:[{id:"q-1",options:["A","B"]}]});

test("submission is a snapshot and never contains a client score or correct answers",()=>{
  const exam=fixtureExam();const answers={"q-1":1};const payload=state.prepareSubmission(exam,answers,exam.submission_id);
  answers["q-1"]=0;exam.revision="b".repeat(64);
  assert.equal(payload.answers["q-1"],1);assert.equal(payload.revision,"a".repeat(64));
  assert.deepEqual(Object.keys(payload).sort(),["answers","request_id","revision"]);
  assert.throws(()=>state.prepareSubmission(fixtureExam(),{"q-unknown":0},"request"));
  assert.throws(()=>state.prepareSubmission(fixtureExam(),{"q-1":5},"request"));
});

test("network failure is retried explicitly with identical quiz submission id and answers",async()=>{
  const exam=fixtureExam();const payload=state.prepareSubmission(exam,{"q-1":0},exam.submission_id);
  failOnce=true;
  await assert.rejects(api.submit("fixture-token","quiz-1",payload),error=>error.status===503);
  const first=received.at(-1);
  await api.submit("fixture-token","quiz-1",payload);
  assert.deepEqual(received.at(-1),first);assert.equal(first.auth,"Bearer fixture-token");
  assert.equal(first.path,"/quizzes/quiz-1/submissions");
});

test("result history and wrong-answer review use authenticated persisted-result APIs",async()=>{
  await api.results("fixture-token","quiz-1",50);
  assert.equal(received.at(-1).path,"/quiz-results?quiz_id=quiz-1&limit=50&offset=50");
  await api.result("fixture-token","result-1",true);
  assert.equal(received.at(-1).path,"/quiz-results/result-1?wrong_only=true");
  assert.equal(received.at(-1).auth,"Bearer fixture-token");
});
test("full summary execution is bounded, reports progress and never retries failures",async()=>{
  const initial={id:"job",status:"pending",successful_calls:0,maximum_calls:3};
  let calls=0;const progress=[];
  const done=await state.finishSummary(initial,async()=>({...initial,successful_calls:++calls,status:calls===3?"completed":"processing"}),job=>progress.push(job.successful_calls),()=>false);
  assert.equal(calls,3);assert.equal(done.status,"completed");assert.deepEqual(progress,[1,2,3]);
  calls=0;
  await assert.rejects(state.finishSummary(initial,async()=>{calls++;throw new Error("Quota");},()=>{},()=>false),/Quota/);
  assert.equal(calls,1);
});

test("summary pause and stale progress prevent extra provider requests",async()=>{
  const initial={id:"job",status:"pending",successful_calls:0,maximum_calls:5};
  let calls=0;let stop=false;
  const paused=await state.finishSummary(initial,async()=>({...initial,successful_calls:++calls,status:"processing"}),()=>{stop=true;},()=>stop);
  assert.equal(calls,1);assert.equal(paused.successful_calls,1);
  calls=0;
  await assert.rejects(state.finishSummary(initial,async()=>{calls++;return initial;},()=>{},()=>false),/khớp/);
  assert.equal(calls,1);
});

test("summary continuation passes the saved progress checkpoint on every explicit batch",async()=>{
  const initial={id:"job",status:"pending",successful_calls:0,maximum_calls:2};
  const checkpoints=[];
  await state.finishSummary(initial,async(id,expected)=>{
    checkpoints.push([id,expected]);
    return {...initial,successful_calls:expected+1,status:expected===1?"completed":"processing"};
  },()=>{},()=>false);
  assert.deepEqual(checkpoints,[["job",0],["job",1]]);
});
