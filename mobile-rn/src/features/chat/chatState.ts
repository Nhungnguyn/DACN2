import type { ChatAskResult, ChatHistory } from "../../services/chat";

export function isQuizRequest(question: string): boolean {
  const text = question.toLocaleLowerCase("vi").normalize("NFD").replace(/\p{M}/gu, "")
    .trim().replace(/\s+/g, " ").replace(/[.!]+$/, "");
  if (text === "quiz" || text === "bai quiz") return true;
  const request = /^(?:ban )?(?:hay )?(?:tao|soan|lam|cho)(?: (?:giup toi|cho toi|toi|minh))? (.+)$/.exec(text);
  return !!request && /^(?:mot )?(?:bai |bo de |bo )?(?:quiz|trac nghiem|\d+ cau (?:hoi )?trac nghiem)(?: \d+ cau)?(?: (?:tu|ve|dua tren) (?:pdf|tai lieu|bao cao)(?: nay)?)?$/.test(request[1]);
}

/** Display the acknowledged answer even if the subsequent history GET fails.
 * Local row IDs are UI keys only; the next successful GET replaces them.
 */
export function receivedChatTurn(previous: ChatHistory | null, question: string, result: ChatAskResult): ChatHistory {
  const messages = previous?.id === result.conversation_id ? previous.messages : [];
  const prefix = `${result.conversation_id}:received:${messages.length}`;
  const receivedAt = new Date().toISOString();
  return { id: result.conversation_id, title: previous?.id === result.conversation_id ? previous.title : question,
    messages: [...messages,
      { id: `${prefix}:user`, role: "user", content: question, created_at: receivedAt, sources: [] },
      { id: `${prefix}:assistant`, role: "assistant", content: result.answer, created_at: receivedAt, sources: result.citations }] };
}
