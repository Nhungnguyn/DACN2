import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import ts from "typescript";

const text=await readFile(new URL('../src/features/library/presentation.ts',import.meta.url),'utf8');
const javascript=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {documentState,friendlyError}=await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`);

test('text extraction alone never claims a document is prepared for AI',()=>{
  for(const embedded_chunk_count of [0,1]){
    const state=documentState({status:'ready',chunk_count:2,embedded_chunk_count});
    assert.equal(state.tone,'neutral');assert.match(state.label,/Đã trích xuất/);assert.match(state.label,/Embedding chưa đầy đủ/);
  }
});
test('all stored chunks prepared does not claim the AI service is enabled',()=>{
  const state=documentState({status:'ready',chunk_count:2,embedded_chunk_count:2});
  assert.equal(state.label,'Đã chuẩn bị cho AI');
  assert.doesNotMatch(state.label,/Sẵn sàng hỏi/);
});
test('zero text, failed processing and unknown statuses cannot appear ready',()=>{
  assert.equal(documentState({status:'ready',chunk_count:0,embedded_chunk_count:0}).tone,'neutral');
  assert.equal(documentState({status:'failed',chunk_count:2,embedded_chunk_count:2}).tone,'error');
  assert.equal(documentState({status:'unexpected',chunk_count:2,embedded_chunk_count:2}).tone,'neutral');
});
test('upload accepted and processing remain pending rather than false success',()=>{
  for(const status of ['uploaded','processing'])assert.equal(documentState({status,chunk_count:1,embedded_chunk_count:1}).tone,'pending');
});
test('technical setup details are not exposed in student-facing remote errors',()=>{
  for(const detail of ['migration pending','schema unavailable','database failure','SQLAlchemy error','EXPO_PUBLIC_API_URL missing','Cannot reach FastAPI']){
    assert.doesNotMatch(friendlyError(detail),/migration|schema|database|SQLAlchemy|EXPO_PUBLIC|FastAPI/i);
  }
  assert.equal(friendlyError('Email đã được đăng ký.'),'Email đã được đăng ký.');
});

test('quota, timeout and missing files give guidance without encouraging repeated AI calls',()=>{
  assert.match(friendlyError('RESOURCE_EXHAUSTED quota'),/không bấm gửi lại/i);
  assert.match(friendlyError('Request timeout'),/kết quả đã lưu/);
  assert.match(friendlyError('File PDF không còn trong bộ lưu trữ.'),/lịch sử cũ vẫn được giữ/);
});

test('friendly quota guidance preserves the Quiz request id for backend log correlation',()=>{
  const error=friendlyError('Gemini đang giới hạn quota. Chưa tạo câu hỏi. Mã kiểm tra 0123456789abcdef0123456789abcdef.');
  assert.match(error,/không bấm gửi lại/i);
  assert.match(error,/Gemini đang giới hạn quota/);
  assert.match(error,/Mã kiểm tra 0123456789abcdef0123456789abcdef/);
});
