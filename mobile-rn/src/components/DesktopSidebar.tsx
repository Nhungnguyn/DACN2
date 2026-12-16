import { useRef, useState } from "react";
import { Link, router, usePathname, type Href } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../auth/AuthContext";
import { AppIcon, Brand, type IconName } from "./AppIcon";
import { studyApi } from "../services/studyPlans";
import { colors } from "../theme";
import { listStudyPlans, nextStudyTask, selectHomePlan } from "../features/study/planSelection";

type MenuItem = { title: string; icon: IconName; href: Href; matches: (path: string) => boolean };

const home: MenuItem[] = [
  { title: "Trang chủ", icon: "home", href: "/(tabs)", matches: path => path === "/" },
  { title: "Tạo lộ trình", icon: "plus", href: "/study/new", matches: path => path === "/study/new" || path.startsWith("/study/drafts/") },
  { title: "Lộ trình học tập", icon: "route", href: "/(tabs)/study", matches: path => path === "/study" || /^\/study\/(plans|edit)\//.test(path) },
];
const tools: MenuItem[] = [
  { title: "Gia sư AI", icon: "chat", href: "/(tabs)/chat", matches: path => path === "/chat" },
  { title: "Quiz", icon: "cards", href: "/(tabs)/review", matches: path => path === "/review" || (path.startsWith("/learning/") && !/^\/learning\/(statistics|summary)/.test(path)) },
  { title: "Flashcard", icon: "book", href: "/(tabs)/flashcards", matches: path => path.startsWith("/flashcards") },
  { title: "Tiến độ", icon: "stats", href: "/learning/statistics", matches: path => path === "/learning/statistics" },
  { title: "Tài liệu", icon: "file", href: "/(tabs)/documents", matches: path => /^\/(documents|subjects|learning\/summary)/.test(path) },
  { title: "Cá nhân", icon: "profile", href: "/(tabs)/personal", matches: path => path === "/personal" || path === "/profile" },
];

export function DesktopSidebar() {
  const pathname = usePathname();
  const { runAuthenticated } = useAuth();
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const inFlight = useRef(false);

  async function openLesson() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setNotice("");
    try {
      const status = await runAuthenticated(token => studyApi.status(token));
      const plan = status.enabled ? selectHomePlan(await listStudyPlans(runAuthenticated)) : undefined;
      const task = plan && nextStudyTask(await runAuthenticated(token =>
        studyApi.tasks(token, plan.id, { unfinished: true, limit: 50 })));
      if (task) router.navigate({ pathname: "/study/tasks/[id]", params: { id: task.id } });
      else setNotice("Chưa có bài học để tiếp tục.");
    } catch {
      setNotice("Chưa thể tải bài học. Hãy thử lại.");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  return <View testID="desktop-sidebar" style={styles.sidebar}>
    <Link href="/(tabs)" asChild><Pressable accessibilityLabel="StudyAI, về Trang chủ" style={styles.brand}>
      <Brand /><Text style={styles.brandText}>StudyAI</Text>
    </Pressable></Link>
    <ScrollView contentContainerStyle={styles.links}>
      {home.map(item => <SidebarLink key={item.title} item={item} current={pathname} />)}
      <Pressable accessibilityRole="button" accessibilityState={{ busy: loading }}
        onPress={() => void openLesson()} style={[styles.item, pathname.startsWith("/study/tasks/") && styles.active]}>
        <AppIcon name="book" /><Text style={styles.label}>{loading ? "Đang tìm bài học…" : "Bài học"}</Text>
      </Pressable>
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
      <View style={styles.divider} />
      {tools.map(item => <SidebarLink key={item.title} item={item} current={pathname} />)}
    </ScrollView>
  </View>;
}

function SidebarLink({ item, current }: { item: MenuItem; current: string }) {
  const active = item.matches(current);
  return <Link href={item.href} asChild>
    <Pressable accessibilityRole="link" accessibilityState={{ selected: active }}
      style={active ? styles.active : undefined}>
      <View style={styles.item}>
        <AppIcon name={item.icon} color={active ? colors.primary : colors.muted} />
        <Text style={[styles.label, active && styles.activeLabel]}>{item.title}</Text>
      </View>
    </Pressable>
  </Link>;
}

const styles = StyleSheet.create({
  sidebar: { width: 216, borderRightWidth: 1, borderColor: colors.border, backgroundColor: colors.mintTint },
  brand: { flexDirection: "row", gap: 9, alignItems: "center", minHeight: 69, paddingHorizontal: 20 },
  brandText: { fontSize: 20, fontWeight: "800", color: colors.text },
  links: { gap: 4, paddingHorizontal: 12, paddingBottom: 16 },
  item: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 12, paddingHorizontal: 10 },
  label: { color: colors.text, fontSize: 14, fontWeight: "600", flexShrink: 1 },
  activeLabel: { color: colors.primaryDark },
  active: { backgroundColor: colors.primarySoft },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: 6 },
  notice: { color: colors.muted, paddingHorizontal: 10, lineHeight: 18, fontSize: 12 },
});
