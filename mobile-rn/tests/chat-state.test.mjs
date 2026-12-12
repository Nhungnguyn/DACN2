import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const source=await readFile(new URL('../src/features/chat/chatState.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {isQuizRequest,receivedChatTurn}=await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('explicit requests to create a quiz are recognized separately from PDF questions', () => {
  for (const question of ['cho tôi bài quiz', ' Hãy tạo 10 câu trắc nghiệm từ PDF này. ', 'tao quiz 15 cau', 'quiz']) {
    assert.equal(isQuizRequest(question), true, question);
  }
  for (const question of ['Quiz là gì?', 'Báo cáo nói gì về quiz?', 'Cho tôi biết mục tiêu của tài liệu', 'Quiz 1 đã có đáp án chưa?']) {
    assert.equal(isQuizRequest(question), false, question);
  }
});

test('acknowledged answer and exact citations remain visible when history cannot be fetched',()=>{
  const citation={chunk_id:'source',document_id:'pdf',document_title:'Synthetic',page_start:2,page_end:2};
  const result={conversation_id:'conversation',answer:'ORCHID-824',citations:[citation]};
  const display=receivedChatTurn(null,'Approved question',result);
  assert.equal(display.messages[0].content,'Approved question');
  assert.equal(display.messages[1].content,result.answer);
  assert.deepEqual(display.messages[1].sources,result.citations);
  assert.equal(display.id,result.conversation_id);
});

test('received turn preserves the current conversation but never mixes another conversation',()=>{
  const previous={id:'old',title:'Saved title',messages:[{id:'saved',role:'assistant',content:'Saved answer',sources:[],created_at:'2026-12-06'}]};
  const same=receivedChatTurn(previous,'Next',{conversation_id:'old',answer:'New answer',citations:[]});
  assert.equal(same.messages.length,3);assert.equal(previous.messages.length,1);
  assert.equal(same.title,'Saved title');
  const different=receivedChatTurn(previous,'New question',{conversation_id:'new',answer:'Other answer',citations:[]});
  assert.equal(different.messages.length,2);assert.equal(different.title,'New question');
  assert.ok(!different.messages.some(item=>item.content==='Saved answer'));
});
