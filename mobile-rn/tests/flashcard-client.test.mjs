// Real TypeScript service modules over a local HTTP fixture; no Neon or AI.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

let server, api, reviewState;
const received = [];
let rejectOnce = false;

before(async () => {
  server = createServer(async (req, res) => {
    const blocks = []; for await (const block of req) blocks.push(block);
    const body = Buffer.concat(blocks).toString();
    received.push({ path:req.url, method:req.method, authorization:req.headers.authorization, body:body ? JSON.parse(body) : undefined });
    if (rejectOnce) { rejectOnce=false; res.writeHead(503,{"Content-Type":"application/json"}).end('{"detail":"test-only retry"}'); return; }
    res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({ id:"test-review", ...received.at(-1).body }));
  });
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  const context = vm.createContext({ process:{env:{EXPO_PUBLIC_WEB_API_URL:`http://127.0.0.1:${server.address().port}`}}, fetch, AbortController, setTimeout, clearTimeout });
  async function moduleAt(relative) {
    const source = await readFile(new URL(relative,import.meta.url),"utf8");
    return new vm.SourceTextModule(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText,{context});
  }
  const apiModule = await moduleAt("../src/services/api.ts");
  await apiModule.link(specifier => {
    assert.equal(specifier,"react-native");
    return new vm.SyntheticModule(["Platform"],function(){this.setExport("Platform",{OS:"web"});},{context});
  });
  await apiModule.evaluate();
  const flashcards = await moduleAt("../src/services/flashcards.ts");
  await flashcards.link(specifier => { assert.equal(specifier,"./api"); return apiModule; });
  await flashcards.evaluate();
  api = flashcards.namespace.flashcardApi;
  const state = await moduleAt("../src/features/flashcards/reviewState.ts");
  await state.link(() => { throw new Error("reviewState must have no runtime dependency"); });
  await state.evaluate(); reviewState = state.namespace;
});

after(async () => { if(server) await new Promise(resolve=>server.close(resolve)); });

const fixtureCard = () => ({id:"00000000-0000-0000-0000-000000000001",version:7,question:"Fixture Q",answer:"Fixture A"});

test("rating labels preserve the four canonical API codes and display order", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(reviewState.ratingLabels)),{again:"Quên",hard:"Khó",good:"Nhớ",easy:"Dễ"});
});

test("pending review keeps original card, version and payload across list changes", () => {
  const original = fixtureCard();
  const attempt = reviewState.prepareReview(original,"good");
  original.id="00000000-0000-0000-0000-000000000002"; original.version=8; original.answer="Changed";
  assert.equal(attempt.card.id,fixtureCard().id);
  assert.equal(attempt.card.answer,"Fixture A");
  assert.equal(attempt.input.expected_version,7);
  assert.notEqual(reviewState.cardVersionKey(original),reviewState.cardVersionKey(attempt.card));
  assert.equal(reviewState.prepareReview(attempt.card,"good").input.request_id,attempt.input.request_id);
});

test("review requests send exact rating, version, idempotency key and Bearer auth",async () => {
  for(const rating of Object.keys(reviewState.ratingLabels)) {
    const attempt=reviewState.prepareReview(fixtureCard(),rating);
    await api.review("test-token",attempt.card.id,attempt.input);
    const sent=received.at(-1);
    assert.equal(sent.method,"POST"); assert.equal(sent.authorization,"Bearer test-token");
    assert.equal(sent.path,`/flashcards/cards/${attempt.card.id}/reviews`);
    assert.deepEqual(sent.body,JSON.parse(JSON.stringify(attempt.input)));
    assert.ok(attempt.input.request_id.length<=80);
  }
});

test("network/server error can be retried with the identical review request",async () => {
  const attempt=reviewState.prepareReview(fixtureCard(),"again");
  rejectOnce=true;
  await assert.rejects(api.review("test-token",attempt.card.id,attempt.input),error=>error.status===503);
  const first=received.at(-1);
  await api.review("test-token",attempt.card.id,attempt.input);
  assert.deepEqual(received.at(-1),first);
});

test("due-card and statistics requests preserve their selected scope",async () => {
  await api.cards("test-token",{deckId:"deck-test",due:true,offset:50});
  const due=new URL(received.at(-1).path,"http://fixture");
  assert.equal(due.searchParams.get("due_only"),"true");
  assert.equal(due.searchParams.get("deck_id"),"deck-test");
  assert.equal(due.searchParams.get("offset"),"50");
  await api.weaknesses("test-token","subject-test");
  assert.equal(received.at(-1).path,"/flashcards/weaknesses?subject_id=subject-test");
});
