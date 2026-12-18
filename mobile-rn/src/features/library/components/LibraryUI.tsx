import { useState, type PropsWithChildren } from "react";
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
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

export function StudyScreen({ children, reading = false, branded = true }: PropsWithChildren<{ reading?: boolean; branded?: boolean }>) {
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= layout.desktopBreakpoint;
  return <SafeAreaView style={ui.screen} edges={["top", "left", "right"]}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[ui.content, { paddingHorizontal: width < 600 ? 16 : 28 }, reading && { maxWidth: layout.readingWidth }]}>{branded && !desktop ? <AppBrand /> : null}{children}</ScrollView></SafeAreaView>;
}

export function ScreenTopBar({ title, trailing }: PropsWithChildren<{ title: string; trailing?: React.ReactNode }>) {
  return <View style={ui.topBar}>
    <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" style={ui.backButton}
      onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)")}>
      <Text style={ui.backArrow}>←</Text>
    </Pressable>
    <Text accessibilityRole="header" style={ui.topBarTitle}>{title}</Text>
    {trailing ?? <View style={{ width: 44 }} />}
  </View>;
}

export function AppBrand() {
  return <View style={ui.brandRow}><Brand /><Text style={ui.brandText}>Study<Text style={{ color: colors.brand }}>AI</Text></Text></View>;
}

export function StudyCard({ style, ...props }: ViewProps) {
  return <View {...props} style={[ui.card, style]} />;
}

export function StudyCallout({ title, message, icon, tone = "mint" }: {
  title: string; message?: string; icon: IconName; tone?: "mint" | "blue" | "rose";
}) {
  const palette = tone === "blue" ? { background: colors.blueSoft, icon: colors.blue }
    : tone === "rose" ? { background: colors.roseSoft, icon: colors.warning }
    : { background: colors.primarySoft, icon: colors.primary };
  return <View style={[ui.callout, { backgroundColor: palette.background }]}>
    <View style={ui.calloutIcon}><AppIcon name={icon} color={palette.icon} /></View>
    <View style={ui.calloutCopy}>
      <Text style={ui.cardTitle}>{title}</Text>
      {message ? <Text style={ui.muted}>{message}</Text> : null}
    </View>
  </View>;
}

export function Progress({ value, label, color = colors.primary }: { value: number; label: string; color?: string }) {
  const percent = Math.max(0, Math.min(100, value));
  return <View accessibilityRole="progressbar" accessibilityLabel={label}
    accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }} style={ui.progressTrack}>
    <View style={[ui.progressFill, { width: `${percent}%`, backgroundColor: color }]} />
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
  if (loading) return <View accessibilityLiveRegion="polite" style={ui.loadingCard}>
    <View style={ui.loadingTitle} /><View style={ui.loadingLine} />
    <View style={ui.row}><ActivityIndicator color={colors.primary} /><Text style={ui.caption}>Đang tải dữ liệu…</Text></View>
  </View>;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (empty) return <View style={ui.state}><Text style={ui.muted}>{empty}</Text></View>;
  return null;
}

export function ErrorState({ error, onRetry }: { error: string; onRetry: () => void }) {
  return <StudyCard style={{ borderColor: "#EACEC8" }}>
    <Text accessibilityRole="alert" style={ui.error}>{friendlyError(error)}</Text>
    <PrimaryButton label="Thử lại" onPress={onRetry} secondary />
  </StudyCard>;
}

export function DocumentCard({ document, onPress, subjectName }: { document: StudyDocument; onPress: () => void; subjectName?: string }) {
  const state = documentState(document);
  return <Pressable accessibilityRole="button" accessibilityLabel={`Mở tài liệu ${document.title}`} onPress={onPress} style={({ pressed }) => [ui.card, pressed && { backgroundColor: colors.primarySoft }]}>
    <View style={[ui.row, { flexWrap: "nowrap", alignItems: "flex-start" }]}><View style={ui.iconTile}><AppIcon name="file" /></View><View style={{ flex: 1, gap: 5 }}><Text style={ui.cardTitle}>{document.title}</Text><Text style={ui.caption}>{subjectName ? `${subjectName} · ` : ""}PDF{document.page_count ? ` · ${document.page_count} trang` : ""} · {formatFileSize(document.size_bytes)}</Text></View><Text style={ui.link}>→</Text></View>
    <Badge label={state.label} tone={state.tone} />
    {document.status === "failed" && document.processing_error ? <Text style={ui.error}>{friendlyError(document.processing_error)}</Text> : null}
  </Pressable>;
}

export function ConfirmDialog({ title, message, confirmLabel, cancelLabel = "Hủy", onConfirm, onClose }: {
  title: string; message: string; confirmLabel: string; cancelLabel?: string;
  onConfirm: () => Promise<void>; onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function confirm() {
    if (busy) return;
    setBusy(true); setError(null);
    try { await onConfirm(); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "Không thể thực hiện. Hãy thử lại."); }
    finally { setBusy(false); }
  }
  return <Modal visible transparent animationType="fade" onRequestClose={() => { if (!busy) onClose(); }}>
      <View style={ui.overlay}><View accessibilityViewIsModal style={ui.dialog}>
        <Text accessibilityRole="header" style={ui.cardTitle}>{title}</Text><Text style={ui.muted}>{message}</Text>
        {error ? <Text accessibilityRole="alert" style={ui.error}>{error}</Text> : null}
        <PrimaryButton label={confirmLabel} onPress={() => void confirm()} loading={busy} />
        <PrimaryButton label={cancelLabel} onPress={onClose} disabled={busy} secondary />
      </View></View>
    </Modal>;
}

export function DeleteConfirmation({ title, message, onConfirm }: { title: string; message: string; onConfirm: () => Promise<void> }) {
  const [visible, setVisible] = useState(false);
  return <>
    <Pressable accessibilityRole="button" onPress={() => setVisible(true)} style={ui.deleteButton}><Text style={ui.error}>{title}</Text></Pressable>
    {visible ? <ConfirmDialog title={`${title}?`} message={message} confirmLabel="Xác nhận xóa"
      onConfirm={onConfirm} onClose={() => setVisible(false)} /> : null}
  </>;
}

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: "100%", maxWidth: layout.maxWidth, alignSelf: "center", paddingTop: 16, gap: 16, paddingBottom: 32 },
  title: { color: colors.text, ...typography.title },
  cardTitle: { color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: "700", flexShrink: 1 },
  sectionTitle: { color: colors.text, ...typography.section, flexShrink: 1 },
  eyebrow: { color: colors.primary, fontSize: 13, lineHeight: 19, fontWeight: "600" },
  muted: { color: colors.muted, ...typography.body },
  caption: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  error: { color: colors.danger, lineHeight: 22 },
  card: { backgroundColor: colors.surface, borderRadius: layout.radius, padding: 16, borderWidth: 1, borderColor: colors.border, gap: 12, boxShadow: "0 3px 12px rgba(43, 67, 102, 0.055)" },
  callout: { flexDirection: "row", alignItems: "flex-start", borderRadius: 16, gap: 11, padding: 13 },
  calloutCopy: { flex: 1, minWidth: 0, gap: 3 },
  calloutIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: "#FFFFFF9C", alignItems: "center", justifyContent: "center" },
  state: { padding: 20, alignItems: "center", gap: 10 },
  loadingCard: { padding: 14, gap: 8, borderRadius: layout.radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.mintTint },
  loadingTitle: { height: 10, width: "36%", borderRadius: 8, backgroundColor: colors.accent },
  loadingLine: { height: 7, width: "65%", borderRadius: 8, backgroundColor: colors.border },
  search: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 15 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 12, alignItems: "center" },
  link: { color: colors.primary, fontSize: 14, lineHeight: 21, fontWeight: "600", paddingVertical: 10 },
  deleteButton: { paddingVertical: 14, alignItems: "center", borderWidth: 1, borderColor: colors.danger, borderRadius: 14 },
  overlay: { flex: 1, backgroundColor: "#00000066", padding: 24, justifyContent: "center", alignItems: "center" },
  dialog: { width: "100%", maxWidth: 480, maxHeight: "90%", backgroundColor: colors.surface, borderRadius: 24, padding: 24, gap: 16 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 42, marginBottom: 4 },
  brandText: { fontSize: 20, letterSpacing: -0.5, fontWeight: "700", color: colors.text },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 4, minHeight: 48 },
  topBarTitle: { flex: 1, color: colors.text, textAlign: "center", fontSize: 17, lineHeight: 22, fontWeight: "700" },
  backButton: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  backArrow: { fontSize: 22, lineHeight: 28, color: colors.text },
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
