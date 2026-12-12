import type { ChatAskResult, ChatHistory } from "../../services/chat";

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
