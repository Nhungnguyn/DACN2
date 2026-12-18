import { useState, type ReactNode } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { PrimaryButton } from "../../components/PrimaryButton";
import type { Lesson, LessonBlock } from "../../services/studyPlans";
import { colors } from "../../theme";
import { ui } from "../library/components/LibraryUI";

const headings: Partial<Record<LessonBlock["type"], string>> = {
  formula: "Công thức", code: "Mã nguồn", example: "Ví dụ từ PDF", comparison: "So sánh",
  timeline: "Diễn biến", question: "Tự kiểm tra", summary: "Ghi nhớ", source_reference: "Đoạn nguồn",
};

export function DynamicLessonContent({ lesson, onOpenSource }: {
  lesson: Lesson; onOpenSource: (documentId: string, page: number) => void;
}) {
  return <>{lesson.blocks?.map((block, index) => {
    const evidence = lesson.evidence?.filter(item => block.refs.includes(item.ref)) ?? [];
    const pages = new Map<string, { documentId: string; page: number }>();
    for (const item of evidence) {
      if (item.page_start === null) continue;
      const page = item.page_start;
      const source = lesson.sources.find(source => source.page_start <= page && source.page_end >= page);
      if (source) pages.set(`${source.document_id}:${item.page_start}`, { documentId: source.document_id, page: item.page_start });
    }
    return <LessonBlockView key={`${index}:${block.type}`} block={block}
      quotes={block.type === "source_reference" ? evidence.map(item => item.quote) : []}>
      {[...pages.values()].map(({ documentId, page }) => <PrimaryButton key={`${documentId}:${page}`}
        label={`PDF · Trang ${page}`} secondary onPress={() => onOpenSource(documentId, page)} />)}
    </LessonBlockView>;
  })}</>;
}

function LessonBlockView({ block, quotes, children }: { block: LessonBlock; quotes: string[]; children: ReactNode[] }) {
  const [revealed, setRevealed] = useState(false);
  if (block.type === "heading") return <Text accessibilityRole="header" style={ui.sectionTitle}>{block.text}</Text>;
  const title = block.origin === "ai" ? "Ví dụ minh họa do AI tạo" : headings[block.type];
  const technical = block.type === "code" || block.type === "formula";
  return <View style={[ui.card, block.origin === "ai" && styles.aiExample]}>
    {title ? <Text accessibilityRole="header" style={ui.cardTitle}>{title}{block.language ? ` · ${block.language}` : ""}</Text> : null}
    {block.text ? technical ? <ScrollView horizontal contentContainerStyle={styles.codePanel}>
      <Text selectable style={styles.code}>{block.text}</Text>
    </ScrollView> : <Text selectable style={styles.copy}>{block.text}</Text> : null}
    {block.items.map((item, index) => <View key={index} style={styles.item}>
      <Text style={ui.eyebrow}>{block.type === "timeline" ? `${index + 1}.` : "•"}</Text>
      <Text selectable style={[styles.copy, styles.itemCopy]}>{item}</Text>
    </View>)}
    {block.rows.length ? <ScrollView horizontal>
      <View style={styles.table}>{block.rows.map((row, index) => <View key={index} style={[styles.row, index === 0 && styles.headerRow]}>
        {row.map((cell, column) => <Text selectable key={column} style={[styles.cell, index === 0 && styles.headerCell]}>{cell}</Text>)}
      </View>)}</View>
    </ScrollView> : null}
    {block.answer ? <>
      <PrimaryButton label={revealed ? "Ẩn đáp án" : "Xem đáp án"} secondary onPress={() => setRevealed(value => !value)} />
      {revealed ? <Text selectable style={styles.copy}>{block.answer}</Text> : null}
    </> : null}
    {quotes.map((quote, index) => <Text key={index} selectable style={styles.quote}>“{quote}”</Text>)}
    {children.length ? <View style={ui.row}>{children}</View> : null}
  </View>;
}

const styles = StyleSheet.create({
  copy: { color: colors.text, fontSize: 15, lineHeight: 24 },
  item: { flexDirection: "row", gap: 10 },
  itemCopy: { flex: 1 },
  aiExample: { backgroundColor: colors.roseSoft },
  codePanel: { backgroundColor: colors.blueSoft, borderRadius: 10, padding: 12 },
  code: { color: colors.text, fontFamily: Platform.select({ ios: "Menlo", default: "monospace" }), fontSize: 14, lineHeight: 22 },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: "hidden" },
  row: { flexDirection: "row", borderBottomWidth: 1, borderColor: colors.border },
  headerRow: { backgroundColor: colors.blueSoft },
  cell: { width: 135, padding: 9, color: colors.text, fontSize: 14, lineHeight: 20 },
  headerCell: { fontWeight: "700" },
  quote: { color: colors.muted, lineHeight: 22, fontStyle: "italic" },
});
