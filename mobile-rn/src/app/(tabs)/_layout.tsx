import { Tabs } from "expo-router";
import { Platform, Text, View, useWindowDimensions } from "react-native";
import { AppIcon, type IconName } from "../../components/AppIcon";
import { colors, layout } from "../../theme";

const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: "index", title: "Trang chủ", icon: "home" },
  { name: "study", title: "Lộ trình", icon: "route" },
  { name: "documents", title: "Tài liệu", icon: "file" },
  { name: "review", title: "Ôn tập", icon: "cards" },
  { name: "personal", title: "Cá nhân", icon: "profile" },
];
const shortcutScreens = ["subjects", "chat", "flashcards"];

export default function TabsLayout() {
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= layout.desktopBreakpoint;
  return <Tabs screenOptions={{
    headerShown: false, tabBarHideOnKeyboard: true,
    tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted,
    tabBarPosition: desktop ? "left" : "bottom",
    tabBarLabelPosition: desktop ? "beside-icon" : "below-icon",
    tabBarActiveBackgroundColor: desktop ? colors.primarySoft : undefined,
    tabBarStyle: desktop ? {
      backgroundColor: colors.surface, borderColor: colors.border, width: 216, minWidth: 216,
      paddingTop: 20, paddingHorizontal: 12,
    } : { backgroundColor: colors.surface, borderTopColor: colors.border, paddingTop: 6,
      ...(Platform.OS === "web" ? { width: "100%", maxWidth: layout.maxWidth, alignSelf: "center", height: 68, paddingBottom: 6 } : { minHeight: 64 }) },
    tabBarItemStyle: desktop ? { minHeight: 48, marginBottom: 5 } : { marginHorizontal: 1 },
  }}>
    {tabs.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{
      title: tab.title, tabBarAccessibilityLabel: tab.title,
      tabBarLabel: ({ color }) => <Text style={desktop
        ? { color, fontSize: 15, lineHeight: 21, fontWeight: "600", marginLeft: 10 }
        : { color, fontSize: width < 360 ? 10 : 11, lineHeight: 14, fontWeight: "600", textAlign: "center" }}>{tab.title}</Text>,
      tabBarIcon: ({ color, focused }) => <View style={{ width: desktop ? 24 : 42, height: 30, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: !desktop && focused ? colors.primarySoft : "transparent" }}>
        <AppIcon name={tab.icon} color={color ?? colors.primary} />
      </View>,
    }} />)}
    {shortcutScreens.map(name => <Tabs.Screen key={name} name={name} options={{
      tabBarButton: () => null, tabBarItemStyle: { display: "none" },
    }} />)}
  </Tabs>;
}
