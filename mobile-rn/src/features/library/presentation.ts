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
  if (/quota|RESOURCE_EXHAUSTED|ngân sách|vượt.*giới hạn.*AI/i.test(message)) return "Đã chạm giới hạn lượt AI. Hãy kiểm tra quota hoặc ngân sách thử nghiệm; không bấm gửi lại liên tục.";
  if (/timeout|timed out|quá thời gian/i.test(message)) return "Yêu cầu quá thời gian chờ. Hãy kiểm tra kết quả đã lưu trước khi thực hiện lại để tránh dùng thêm lượt AI.";
  if (/File PDF.*(?:không còn|thiếu)|thiếu file lưu trữ/i.test(message)) return "Không tìm thấy file PDF trong bộ lưu trữ hiện tại. Hãy tải một PDF mới vào đúng môi trường; tài liệu và lịch sử cũ vẫn được giữ.";
  if (/FastAPI|EXPO_PUBLIC_/i.test(message)) return "Không thể kết nối. Hãy kiểm tra mạng rồi thử lại.";
  return /migration|schema|database|sqlalchemy|traceback/i.test(message)
    ? "Chưa thể tải nội dung lúc này. Bạn hãy thử lại sau." : message;
}

