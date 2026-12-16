import { SafeAreaView } from "react-native-safe-area-context";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";

import { AuthProvider, useAuth } from "../auth/AuthContext";
import { PrimaryButton } from "../components/PrimaryButton";
import { colors, layout } from "../theme";
import { DesktopSidebar } from "../components/DesktopSidebar";

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <AuthNavigator />
    </AuthProvider>
  );
}

function AuthNavigator() {
  const { user, isLoading, restoreError, retryRestore } = useAuth();
  const { width } = useWindowDimensions();
  const showSidebar = user !== null && Platform.OS === "web" && width >= layout.desktopBreakpoint;

  if (isLoading) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.message}>Đang khôi phục phiên đăng nhập…</Text>
      </SafeAreaView>
    );
  }

  if (restoreError) {
    return (
      <SafeAreaView style={styles.centered}>
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>Chưa thể kết nối tài khoản</Text>
          <Text style={styles.message}>{restoreError}</Text>
          <PrimaryButton label="Thử lại" onPress={() => void retryRestore()} />
        </View>
      </SafeAreaView>
    );
  }

  return <View style={styles.application}>
    {showSidebar ? <DesktopSidebar /> : null}
    <View style={styles.navigator}>
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Protected guard={user !== null}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="learning/statistics" />
        <Stack.Screen name="subjects/[id]" />
        <Stack.Screen name="documents/[id]" />
        <Stack.Screen name="flashcards/decks/[id]" />
        <Stack.Screen name="flashcards/review" />
        <Stack.Screen name="flashcards/history" />
        <Stack.Screen name="flashcards/weaknesses" />
        <Stack.Screen name="study/new" />
        <Stack.Screen name="study/drafts/[id]" />
        <Stack.Screen name="study/plans/[id]" />
        <Stack.Screen name="study/edit/[id]" />
        <Stack.Screen name="study/tasks/[id]" />
        <Stack.Screen name="study/quizzes/[id]" />
        <Stack.Screen name="learning/summary/[id]" />
        <Stack.Screen name="learning/quizzes/[id]" />
        <Stack.Screen name="learning/create-quiz" />
        <Stack.Screen name="learning/quiz/[id]" />
        <Stack.Screen name="learning/results/[id]" />
        <Stack.Screen name="learning/result/[id]" />
      </Stack.Protected>
      <Stack.Protected guard={user === null}>
        <Stack.Screen name="index" />
        <Stack.Screen name="register" />
      </Stack.Protected>
    </Stack>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  application: { flex: 1, minWidth: 0, flexDirection: "row", backgroundColor: colors.background },
  navigator: { flex: 1, minWidth: 0 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
    padding: 24,
  },
  errorCard: {
    width: "100%",
    maxWidth: 480,
    gap: 12,
    padding: 24,
    borderRadius: 20,
    backgroundColor: colors.surface,
  },
  errorTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "600",
  },
  message: {
    color: colors.muted,
    marginTop: 10,
    textAlign: "center",
  },
});
