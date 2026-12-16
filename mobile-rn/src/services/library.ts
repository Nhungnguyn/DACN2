import type { DocumentPickerAsset } from "expo-document-picker";
import { Platform } from "react-native";
import { request, uploadLocalFile } from "./api";

export type Subject = { id: string; name: string; description: string | null; color: string | null; document_count: number; created_at: string; updated_at: string };
export type StudyDocument = { id: string; subject_id: string; title: string; mime_type: string; size_bytes: number; page_count: number | null; status: string; processing_error: string | null; chunk_count: number; embedded_chunk_count: number; created_at: string; updated_at: string };
export type DocumentChunk = { id: string; chunk_index: number; text: string; page_start: number; page_end: number };
export type Overview = { subject_count: number; document_count: number; ready_document_count: number; recent_documents: StudyDocument[] };
export type SubjectInput = { name: string; description: string; color: string };
export type IndexProgress = { chunk_count: number; embedded_chunk_count: number };
export type IndexJob = IndexProgress & { status: "idle" | "running" | "waiting" | "completed" | "stopped"; error: string | null;
  can_chat?: boolean; can_index?: boolean };

export const libraryApi = {
  subjects: (token: string, offset = 0) => request<Subject[]>(`/subjects?limit=100&offset=${offset}`, { method: "GET", accessToken: token }),
  subject: (token: string, id: string) => request<Subject>(`/subjects/${id}`, { method: "GET", accessToken: token }),
  createSubject: (token: string, input: SubjectInput) => request<Subject>("/subjects", { method: "POST", body: input, accessToken: token }),
  updateSubject: (token: string, id: string, input: SubjectInput) => request<Subject>(`/subjects/${id}`, { method: "PATCH", body: input, accessToken: token }),
  deleteSubject: (token: string, id: string) => request<void>(`/subjects/${id}`, { method: "DELETE", accessToken: token }),
  documents: (token: string, subjectId?: string, offset = 0) => request<StudyDocument[]>(`/documents?limit=100&offset=${offset}${subjectId ? `&subject_id=${encodeURIComponent(subjectId)}` : ""}`, { method: "GET", accessToken: token }),
  document: (token: string, id: string) => request<StudyDocument>(`/documents/${id}`, { method: "GET", accessToken: token }),
  processDocument: (token: string, id: string) => request<StudyDocument>(`/documents/${id}/process`, { method: "POST", accessToken: token, timeoutMs: 60000 }),
  pdf: (token: string, id: string, page?: number) => request<ArrayBuffer>(`/documents/${id}/file${page===undefined?"":`?page=${page}`}`, { method: "GET", accessToken: token, responseType: "arrayBuffer", timeoutMs: 60000 }),
  chunks: (token: string, id: string, offset = 0) => request<DocumentChunk[]>(`/documents/${id}/chunks?limit=50&offset=${offset}`, { method: "GET", accessToken: token }),
  deleteDocument: (token: string, id: string) => request<void>(`/documents/${id}`, { method: "DELETE", accessToken: token }),
  indexDocument: (token: string, id: string) => request<{ document_id: string; chunk_count: number; embedded_chunk_count: number; embedding_model: string; embedding_dimensions: number }>(`/documents/${id}/index`, { method: "POST", accessToken: token, timeoutMs: 90000 }),
  startIndexJob: (token: string, id: string) => request<IndexJob>(`/documents/${id}/index-job`, { method: "POST", accessToken: token }),
  indexJob: (token: string, id: string) => request<IndexJob>(`/documents/${id}/index-job`, { method: "GET", accessToken: token }),
  overview: (token: string) => request<Overview>("/library/overview", { method: "GET", accessToken: token }),
  upload: (token: string, subjectId: string, asset: DocumentPickerAsset) => {
    const path = `/subjects/${subjectId}/documents`;
    if (Platform.OS !== "web") {
      return uploadLocalFile<StudyDocument>(path, {
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType ?? "application/pdf",
        accessToken: token,
        timeoutMs: 90000,
      });
    }

    const form = new FormData();
    if (asset.file) form.append("file", asset.file, asset.name);
    else form.append("file", { uri: asset.uri, name: asset.name, type: asset.mimeType ?? "application/pdf" } as unknown as Blob);
    return request<StudyDocument>(path, { method: "POST", form, accessToken: token, timeoutMs: 90000 });
  },
};
