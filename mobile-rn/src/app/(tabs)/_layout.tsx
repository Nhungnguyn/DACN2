import { Tabs } from "expo-router";
import { Platform } from "react-native";
import { AppIcon, type IconName } from "../../components/AppIcon";
import { colors } from "../../theme";

const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: "index", title: "Trang chủ", icon: "home" },
  { name: "subjects", title: "Môn học", icon: "book" },
  { name: "documents", title: "Tài liệu", icon: "file" },
  { name: "chat", title: "AI Chat", icon: "chat" },
  { name: "review", title: "Ôn tập", icon: "cards" },
];

export default function TabsLayout() {
  return <Tabs screenOptions={{
    headerShown: false, tabBarHideOnKeyboard: true,
    tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted,
    tabBarActiveBackgroundColor: colors.primarySoft,
    tabBarLabelPosition: "below-icon",
    tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border, paddingTop: 6,
      ...(Platform.OS === "web" ? { width: "100%", maxWidth: 960, alignSelf: "center", height: 72, paddingBottom: 8, borderWidth: 1, borderColor: colors.border, borderTopLeftRadius: 16, borderTopRightRadius: 16 } : { minHeight: 64 }) },
    tabBarItemStyle: { borderRadius: 12, marginHorizontal: 3 },
    tabBarLabelStyle: { fontSize: 11, fontWeight: "600", marginBottom: 3 },
  }}>
    {tabs.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title, tabBarIcon: ({ color }) => <AppIcon name={tab.icon} color={color ?? colors.primary} /> }} />)}
    <Tabs.Screen name="study" options={{ tabBarButton: () => null, tabBarItemStyle: { display: "none" } }} />
    <Tabs.Screen name="flashcards" options={{ tabBarButton: () => null, tabBarItemStyle: { display: "none" } }} />
  </Tabs>;
}
