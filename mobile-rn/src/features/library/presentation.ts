import type { StudyDocument } from "../../services/library";

export function documentState(document: Pick<StudyDocument, "status" | "chunk_count" | "embedded_chunk_count">) {
  if (document.status === "failed") return { label: "Cần xử lý lại", tone: "error" as const };
  if (document.status === "processing") return { label: "Đang xử lý", tone: "pending" as const };
  if (document.status === "uploaded") return { label: "Đã tải lên · Chờ xử lý", tone: "pending" as const };
  if (document.status === "ready") return document.chunk_count > 0 && document.embedded_chunk_count >= document.chunk_count
    ? { label: "Đã chuẩn bị cho AI", tone: "ready" as const }
    : { label: "Đã trích xuất · Embedding chưa đầy đủ", tone: "neutral" as const };
  return { label: "Chưa xác định trạng thái", tone: "neutral" as const };
}

export function friendlyError(message: string) {
  let friendly = message;
  if (/quota|RESOURCE_EXHAUSTED|ngân sách|vượt.*giới hạn.*AI/i.test(message)) {
    if (/Gemini|RESOURCE_EXHAUSTED/i.test(message)) {
      if (!/không bấm gửi lại/i.test(message)) friendly = `${message} Không bấm gửi lại liên tục.`;
    } else {
      friendly = "Đã chạm giới hạn lượt AI. Hãy kiểm tra quota hoặc ngân sách thử nghiệm; không bấm gửi lại liên tục.";
    }
  }
  else if (/timeout|timed out|quá thời gian/i.test(message)) friendly = "Yêu cầu quá thời gian chờ. Hãy kiểm tra kết quả đã lưu trước khi thực hiện lại để tránh dùng thêm lượt AI.";
  else if (/File PDF.*(?:không còn|thiếu)|thiếu file lưu trữ/i.test(message)) friendly = "Không tìm thấy file PDF trong bộ lưu trữ hiện tại. Hãy tải một PDF mới vào đúng môi trường; tài liệu và lịch sử cũ vẫn được giữ.";
  else if (/FastAPI|EXPO_PUBLIC_/i.test(message)) friendly = "Không thể kết nối. Hãy kiểm tra mạng rồi thử lại.";
  else if (/migration|schema|database|sqlalchemy|traceback/i.test(message)) friendly = "Chưa thể tải nội dung lúc này. Bạn hãy thử lại sau.";
  const requestId = message.match(/Mã kiểm tra ([a-f0-9]{32})/i)?.[1];
  return requestId && friendly !== message && !friendly.includes(requestId)
    ? `${friendly} Mã kiểm tra ${requestId}.` : friendly;
}

