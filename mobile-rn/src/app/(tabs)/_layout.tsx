import { Tabs } from "expo-router";
import { Platform, Text, View, useWindowDimensions } from "react-native";
import { AppIcon, type IconName } from "../../components/AppIcon";
import { colors, layout } from "../../theme";

const tabs: { name: string; title: string; icon: IconName }[] = [
  { name: "index", title: "Trang chủ", icon: "home" },
  { name: "study", title: "Lộ trình", icon: "route" },
  { name: "review", title: "Học tập", icon: "book" },
  { name: "personal", title: "Cá nhân", icon: "profile" },
];
const shortcutScreens = ["subjects", "documents", "chat", "flashcards"];

export default function TabsLayout() {
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === "web" && width >= layout.desktopBreakpoint;
  return <Tabs screenOptions={{
    headerShown: false, tabBarHideOnKeyboard: true,
    tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted,
    tabBarPosition: "bottom",
    tabBarLabelPosition: "below-icon",
    tabBarStyle: desktop ? { display: "none" } : { backgroundColor: colors.surface, borderTopColor: colors.border, paddingTop: 6,
      ...(Platform.OS === "web" ? { width: "100%", maxWidth: layout.maxWidth, alignSelf: "center", height: 68, paddingBottom: 6 } : { minHeight: 64 }) },
    tabBarItemStyle: { marginHorizontal: 1 },
  }}>
    {tabs.map(tab => <Tabs.Screen key={tab.name} name={tab.name} options={{
      title: tab.title, tabBarAccessibilityLabel: tab.title,
      tabBarLabel: ({ color }) => <Text style={{ color, fontSize: width < 360 ? 11 : 12, lineHeight: 16, fontWeight: "600", textAlign: "center" }}>{tab.title}</Text>,
      tabBarIcon: ({ color, focused }) => <View style={{ width: 42, height: 30, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: focused ? colors.primarySoft : "transparent" }}>
        <AppIcon name={tab.icon} color={color ?? colors.primary} />
      </View>,
    }} />)}
    {shortcutScreens.map(name => <Tabs.Screen key={name} name={name} options={{
      tabBarButton: () => null, tabBarItemStyle: { display: "none" },
      ...(name === "chat" ? { tabBarStyle: { display: "none" } } : {}),
    }} />)}
  </Tabs>;
}
