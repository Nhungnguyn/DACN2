import type { StudyDocument } from "../../services/library";

export function documentState(document: Pick<StudyDocument, "status" | "chunk_count" | "embedded_chunk_count">) {
  if (document.status === "failed") return { label: "Cần xử lý lại", tone: "error" as const };
  if (document.status === "processing") return { label: "Đang xử lý", tone: "pending" as const };
  if (document.status === "uploaded") return { label: "Đã tải lên · Chờ xử lý", tone: "pending" as const };
  if (document.status === "ready") return document.chunk_count > 0 && document.embedded_chunk_count >= document.chunk_count
    ? { label: "Đã chuẩn bị cho AI", tone: "ready" as const }
    : { label: "Đọc được · Chưa chuẩn bị cho AI", tone: "neutral" as const };
  return { label: "Chưa xác định trạng thái", tone: "neutral" as const };
}

export function friendlyError(message: string) {
  if (/FastAPI|EXPO_PUBLIC_/i.test(message)) return "Không thể kết nối. Hãy kiểm tra mạng rồi thử lại.";
  return /migration|schema|database|sqlalchemy|traceback/i.test(message)
    ? "Chưa thể tải nội dung lúc này. Bạn hãy thử lại sau." : message;
}

