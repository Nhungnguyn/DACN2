import { request } from "./api";

export type ChatSource = {
  chunk_id: string;
  document_id: string;
  document_title: string;
  page_start: number;
  page_end: number;
};

export type ChatConversation = {
  id: string;
  title: string;
  scope_type: "subject" | "document";
  scope_id: string;
  scope_label: string;
  updated_at: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
  sources: ChatSource[];
};

export type ChatHistory = {
  id: string;
  title: string;
  messages: ChatMessage[];
};

export type AIStatus = {
  enabled: boolean;
  configured: boolean;
  automatic_indexing?: boolean;
  embedding_model: string;
  embedding_dimensions: number;
  chat_model: string;
  message: string;
};

export type ChatAskInput = {
  question: string;
} & (
  | { document_id: string }
  | { subject_id: string }
  | { conversation_id: string }
);

export type ChatAskResult = {
  conversation_id: string;
  answer: string;
  citations: ChatSource[];
};

export const chatApi = {
  status(token: string) {
    return request<AIStatus>("/chat/status", { method: "GET", accessToken: token });
  },
  conversations(token: string, offset = 0) {
    return request<ChatConversation[]>(
      `/chat/conversations?limit=50&offset=${offset}`,
      { method: "GET", accessToken: token },
    );
  },
  history(token: string, id: string) {
    return request<ChatHistory>(`/chat/conversations/${id}`, {
      method: "GET",
      accessToken: token,
    });
  },
  ask(token: string, input: ChatAskInput) {
    return request<ChatAskResult>("/chat/ask", {
      method: "POST",
      body: input,
      accessToken: token,
      timeoutMs: 90000,
    });
  },
};
