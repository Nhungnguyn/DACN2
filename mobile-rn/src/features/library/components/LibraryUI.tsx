import { useState, type PropsWithChildren } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { colors, layout, typography } from "../../../theme";
import { AppIcon, Brand, type IconName } from "../../../components/AppIcon";
import { documentState, friendlyError } from "../presentation";
import type { StudyDocument } from "../../../services/library";

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function StudyScreen({ children, reading = false }: PropsWithChildren<{ reading?: boolean }>) {
  const { width } = useWindowDimensions();
  return <SafeAreaView style={ui.screen} edges={["top", "left", "right"]}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[ui.content, { paddingHorizontal: width < 600 ? 16 : 28 }, reading && { maxWidth: layout.readingWidth }]}><AppBrand />{children}</ScrollView></SafeAreaView>;
}

export function AppBrand() {
  return <View style={ui.brandRow}><Brand /><Text style={ui.brandText}>Study<Text style={{ color: colors.primary }}>AI</Text></Text></View>;
}

export function Progress({ value, label }: { value: number; label: string }) {
  const percent = Math.max(0, Math.min(100, value));
  return <View accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }} style={ui.progressTrack}>
    <View style={[ui.progressFill, { width: `${percent}%` }]} />
  </View>;
}

export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  return <View style={{ gap: 5 }}><Text accessibilityRole="header" style={ui.title}>{title}</Text>{subtitle ? <Text style={ui.muted}>{subtitle}</Text> : null}</View>;
}

export function SectionHeading({ title, action, onPress }: { title: string; action?: string; onPress?: () => void }) {
  return <View style={ui.sectionRow}><Text accessibilityRole="header" style={ui.sectionTitle}>{title}</Text>{action && onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={ui.textButton}><Text style={ui.eyebrow}>{action} →</Text></Pressable> : null}</View>;
}

export function EmptyState({ title, message, icon = "book", action, onPress }: { title: string; message: string; icon?: IconName; action?: string; onPress?: () => void }) {
  return <View style={ui.empty}><View style={ui.iconTile}><AppIcon name={icon} /></View><Text style={ui.cardTitle}>{title}</Text><Text style={[ui.muted, { textAlign: "center", maxWidth: 420 }]}>{message}</Text>{action && onPress ? <PrimaryButton label={action} onPress={onPress} /> : null}</View>;
}

export function DevelopmentNotice({ title }: { title: string }) {
  return <View style={ui.card}><View style={ui.row}><View style={ui.iconTile}><AppIcon name="cards" /></View><Text style={ui.cardTitle}>{title}</Text><Badge label="Đang phát triển" tone="pending" /></View><Text style={ui.muted}>Tính năng đang được hoàn thiện. Bạn vẫn có thể đọc tài liệu, hỏi AI khi dịch vụ sẵn sàng và luyện tập bằng bài kiểm tra.</Text></View>;
}

export function Badge({ label, tone = "neutral" }: { label: string; tone?: "ready" | "pending" | "error" | "neutral" }) {
  const color = tone === "error" ? colors.danger : tone === "pending" ? colors.warning : colors.primary;
  return <View style={[ui.badge, { backgroundColor: tone === "error" ? colors.dangerSoft : tone === "pending" ? colors.warningSoft : colors.primarySoft }]}><Text style={{ fontSize: 12, lineHeight: 17, fontWeight: "600", color }}>{label}</Text></View>;
}

export function RemoteState({ loading, error, empty, onRetry }: { loading: boolean; error: string | null; empty?: string; onRetry: () => void }) {
  if (loading) return <View style={ui.state}><ActivityIndicator color={colors.primary} /><Text style={ui.muted}>Đang tải dữ liệu…</Text></View>;
  if (error) return <View style={[ui.card, { borderColor: "#EACEC8" }]}><Text accessibilityRole="alert" style={ui.error}>{friendlyError(error)}</Text><PrimaryButton label="Thử lại" onPress={onRetry} secondary /></View>;
  if (empty) return <View style={ui.state}><Text style={ui.muted}>{empty}</Text></View>;
  return null;
}

export function DocumentCard({ document, onPress, subjectName }: { document: StudyDocument; onPress: () => void; subjectName?: string }) {
  const state = documentState(document);
  return <Pressable accessibilityRole="button" accessibilityLabel={`Mở tài liệu ${document.title}`} onPress={onPress} style={({ pressed }) => [ui.card, pressed && { backgroundColor: colors.primarySoft }]}>
    <View style={[ui.row, { flexWrap: "nowrap", alignItems: "flex-start" }]}><View style={ui.iconTile}><AppIcon name="file" /></View><View style={{ flex: 1, gap: 5 }}><Text style={ui.cardTitle}>{document.title}</Text><Text style={ui.caption}>{subjectName ? `${subjectName} · ` : ""}PDF{document.page_count ? ` · ${document.page_count} trang` : ""} · {formatFileSize(document.size_bytes)}</Text></View><Text style={ui.link}>→</Text></View>
    <Badge label={state.label} tone={state.tone} />
    {document.status === "failed" && document.processing_error ? <Text style={ui.error}>{friendlyError(document.processing_error)}</Text> : null}
  </Pressable>;
}

export function DeleteConfirmation({ title, message, onConfirm }: { title: string; message: string; onConfirm: () => Promise<void> }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function confirm() {
    if (busy) return;
    setBusy(true); setError(null);
    try { await onConfirm(); setVisible(false); }
    catch (e) { setError(e instanceof Error ? e.message : "Không thể xóa. Hãy thử lại."); }
    finally { setBusy(false); }
  }
  return <>
    <Pressable accessibilityRole="button" onPress={() => { setError(null); setVisible(true); }} style={ui.deleteButton}><Text style={ui.error}>{title}</Text></Pressable>
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => { if (!busy) setVisible(false); }}>
      <View style={ui.overlay}><View style={ui.dialog}>
        <Text style={ui.cardTitle}>{title}?</Text><Text style={ui.muted}>{message}</Text>
        {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
        <PrimaryButton label="Xác nhận xóa" onPress={() => void confirm()} loading={busy} />
        <PrimaryButton label="Hủy" onPress={() => setVisible(false)} disabled={busy} secondary />
      </View></View>
    </Modal>
  </>;
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: "100%", maxWidth: layout.maxWidth, alignSelf: "center", paddingTop: 16, gap: 16, paddingBottom: 32 },
  title: { color: colors.text, ...typography.title },
  cardTitle: { color: colors.text, fontSize: 16, lineHeight: 23, fontWeight: "600", flexShrink: 1 },
  sectionTitle: { color: colors.text, ...typography.section, flexShrink: 1 },
  eyebrow: { color: colors.primary, fontSize: 13, lineHeight: 19, fontWeight: "600" },
  muted: { color: colors.muted, ...typography.body },
  caption: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  error: { color: colors.danger, lineHeight: 22 },
  card: { backgroundColor: colors.surface, borderRadius: layout.radius, padding: 16, borderWidth: 1, borderColor: colors.border, gap: 12 },
  state: { padding: 20, alignItems: "center", gap: 10 },
  search: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 15 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center" },
  link: { color: colors.primary, fontSize: 14, lineHeight: 21, fontWeight: "600", paddingVertical: 10 },
  deleteButton: { paddingVertical: 14, alignItems: "center", borderWidth: 1, borderColor: colors.danger, borderRadius: 14 },
  overlay: { flex: 1, backgroundColor: "#00000066", padding: 24, justifyContent: "center", alignItems: "center" },
  dialog: { width: "100%", maxWidth: 480, maxHeight: "90%", backgroundColor: colors.surface, borderRadius: 24, padding: 24, gap: 16 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 42, marginBottom: 4 },
  brandText: { fontSize: 20, letterSpacing: -0.5, fontWeight: "700", color: colors.text },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  textButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  iconTile: { width: 44, height: 44, borderRadius: 13, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  badge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, alignSelf: "flex-start", flexShrink: 1 },
  empty: { padding: 24, borderRadius: layout.radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center", gap: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  progressTrack: { height: 8, borderRadius: 8, backgroundColor: colors.border, overflow: "hidden" },
  progressFill: { height: "100%", backgroundColor: colors.primary, borderRadius: 8 },
});
