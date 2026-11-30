import type { PageRange,QuizExam,QuizSubmission } from "../../services/documentLearning";

export function pageRange(start:string,end:string):PageRange{
  if(!start.trim()&&!end.trim())return {};
  if(!/^[1-9]\d*$/.test(start)||!/^[1-9]\d*$/.test(end)||Number(start)>Number(end))throw new Error("Điền cả trang đầu và cuối là số nguyên dương, trang đầu không lớn hơn trang cuối.");
  return {page_start:Number(start),page_end:Number(end)};
}

export function prepareSubmission(exam:QuizExam,answers:Record<string,number>,requestId:string):QuizSubmission{
  const questions=new Map(exam.questions.map(question=>[question.id,question]));
  for(const [key,value] of Object.entries(answers)){
    const question=questions.get(key);
    if(!question||!Number.isInteger(value)||value<0||value>=question.options.length)throw new Error("Lựa chọn không thuộc bài đang làm.");
  }
  return {request_id:requestId,revision:exam.revision,answers:{...answers}};
}
import type { DocumentSummary } from "../../services/documentLearning";

export async function finishSummary(initial: DocumentSummary, advance: (id: string) => Promise<DocumentSummary>, onProgress: (job: DocumentSummary) => void, shouldStop: () => boolean) {
  let current = initial;
  const remaining = Math.max(0, initial.maximum_calls - initial.successful_calls);
  for (let step = 0; step < remaining && current.status !== "completed" && !shouldStop(); step++) {
    const next = await advance(current.id);
    if (next.id !== current.id || next.maximum_calls !== initial.maximum_calls || next.successful_calls !== current.successful_calls + 1 || next.successful_calls > initial.maximum_calls) {
      throw new Error("Tiến độ tóm tắt không khớp. Hãy tải lại trạng thái trước khi tiếp tục.");
    }
    current = next;
    onProgress(current);
  }
  return current;
}
