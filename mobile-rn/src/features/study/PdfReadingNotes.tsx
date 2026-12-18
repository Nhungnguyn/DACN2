import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAuth } from "../../auth/AuthContext";
import { PrimaryButton } from "../../components/PrimaryButton";
import { libraryApi, type DocumentChunk } from "../../services/library";
import { colors } from "../../theme";
import { RemoteState, StudyCallout, ui } from "../library/components/LibraryUI";
import { useRemote } from "../library/hooks/useRemote";
import { pageStudyNotes } from "./pageStudyNotes";

export function PdfReadingNotes({ documentId, page, onOpen }: {
  documentId: string; page: number; onOpen: () => void;
}) {
  const { runAuthenticated } = useAuth();
  const [showPage, setShowPage] = useState(false);
  const [showReference, setShowReference] = useState(false);
  const notes = useRemote(useCallback(async () => {
    const chunks: DocumentChunk[] = [];
    for (let offset = 0; ; offset += 50) {
      const batch = await runAuthenticated(token => libraryApi.chunks(token, documentId, offset, page));
      chunks.push(...batch);
      if (batch.length < 50) break;
    }
    return pageStudyNotes(chunks, page);
  }, [documentId, page, runAuthenticated]));
  const content = !notes.loading && !notes.error ? notes.data : null;

  return <>
    <RemoteState loading={notes.loading} error={notes.error} onRetry={() => void notes.reload()} />
    {content?.text ? <>
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.sectionTitle}>Ý chính từ PDF</Text>
        <Text style={ui.caption}>Trang {page} · Các đoạn được chọn từ văn bản đã trích xuất</Text>
        {content.excerpts.length ? content.excerpts.map((excerpt, index) => <View key={excerpt} style={styles.excerpt}>
          <Text style={styles.number}>{index + 1}</Text>
          <Text selectable style={styles.copy}>{excerpt}</Text>
        </View>) : <Text selectable style={styles.copy}>{content.text}</Text>}
        {content.excerpts.length ? <PrimaryButton label={showPage ? "Thu gọn văn bản" : "Đọc văn bản của trang"}
          secondary onPress={() => setShowPage(value => !value)} /> : null}
        {showPage && content.excerpts.length ? <Text selectable style={styles.copy}>{content.text}</Text> : null}
        <PrimaryButton label={`Mở trang ${page}`} secondary onPress={onOpen} />
      </View>
      <StudyCallout icon="target" title="Việc cần làm"
        message={`Đọc trang ${page}, ghi lại hai ý quan trọng bằng lời của bạn và chỉ ra một chi tiết trong PDF để giải thích một trong hai ý.`} />
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.sectionTitle}>Tự kiểm tra</Text>
        <Text style={styles.copy}>Không nhìn tài liệu, hãy thử nói lại nội dung chính của trang này và giải thích một chi tiết bạn vừa đọc.</Text>
        <PrimaryButton label={showReference ? "Ẩn đoạn đối chiếu" : "Xem đoạn đối chiếu"}
          secondary onPress={() => setShowReference(value => !value)} />
        {showReference ? <Text selectable style={styles.copy}>{content.excerpts[0] ?? content.text}</Text> : null}
      </View>
    </> : <View style={ui.card}>
      {content ? <Text style={ui.muted}>Trang {page} chưa có văn bản trích xuất được. Bạn có thể mở trang gốc để xem nội dung.</Text> : null}
      <PrimaryButton label={`Mở trang ${page}`} secondary onPress={onOpen} />
    </View>}
  </>;
}

const styles = StyleSheet.create({
  excerpt: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 10, borderRadius: 12, backgroundColor: colors.mintTint },
  number: { color: colors.primaryDark, fontWeight: "700", lineHeight: 24 },
  copy: { flexShrink: 1, color: colors.text, fontSize: 15, lineHeight: 24 },
});
