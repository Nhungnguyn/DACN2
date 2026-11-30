import { Platform } from "react-native";

type PdfAction = "open" | "download";

/** Tokens stay in Authorization headers; no public PDF URL or token query string. */
export async function accessPdf(id: string, action: PdfAction, load: () => Promise<ArrayBuffer>): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Mã tài liệu không hợp lệ.");
  if (Platform.OS === "web") {
    // Open immediately in the user gesture, before awaiting the protected request.
    const popup = action === "open" ? window.open("about:blank", "_blank") : null;
    if (action === "open" && !popup) throw new Error("Trình duyệt chặn cửa sổ PDF. Hãy cho phép popup hoặc chọn Tải PDF.");
    if (popup) popup.opener = null;
    try {
      const bytes = await load();
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      if (popup) popup.location.replace(url);
      else {
        const link = document.createElement("a");
        link.href = url; link.download = `studyai-${id}.pdf`;
        document.body.appendChild(link); link.click(); link.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (error) { popup?.close(); throw error; }
    return;
  }
  const Sharing = await import("expo-sharing");
  if (!await Sharing.isAvailableAsync()) throw new Error("Thiết bị chưa hỗ trợ mở/chia sẻ PDF. Bạn vẫn có thể đọc văn bản trích xuất.");
  const { Directory, File, Paths } = await import("expo-file-system");
  const bytes = await load();
  const folder = new Directory(Paths.cache, "studyai-pdf");
  folder.create({ intermediates: true, idempotent: true });
  const file = new File(folder, `${id}.pdf`);
  file.write(new Uint8Array(bytes));
  await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Mở hoặc lưu PDF" });
}
