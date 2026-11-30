import { Brand } from "../components/AppIcon";
import { SafeAreaView } from "react-native-safe-area-context";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router } from "expo-router";

import { AppTextField } from "../components/AppTextField";
import { PrimaryButton } from "../components/PrimaryButton";
import { useAuth } from "../auth/AuthContext";
import { colors, spacing } from "../theme";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>(
    {},
  );
  const [loading, setLoading] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const { signIn } = useAuth();

  async function submit() {
    if (loading) return;
    const nextErrors: typeof errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = "Vui lòng nhập email hợp lệ.";
    }
    if (password.length < 8) {
      nextErrors.password = "Mật khẩu cần ít nhất 8 ký tự.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    setRequestError(null);
    try {
      await signIn(email.trim(), password);
      setPassword("");
    } catch (error) {
      setRequestError(
        error instanceof Error ? error.message : "Đăng nhập không thành công.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.container}>
            <Brand />
            <Text style={styles.brand}>StudyAI</Text>
            <Text style={styles.tagline}>Học từ tài liệu của bạn.</Text>

            <View style={styles.card}>
              <Text style={styles.title}>Chào mừng trở lại</Text>
              <Text style={styles.subtitle}>
                Đăng nhập để tiếp tục hành trình học tập.
              </Text>

              <AppTextField
                label="Email"
                maxLength={320}
                editable={!loading}
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  setErrors((current) => ({ ...current, email: undefined }));
                }}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="banhoc@example.com"
                error={errors.email}
              />
              <AppTextField
                label="Mật khẩu"
                maxLength={128}
                editable={!loading}
                autoCapitalize="none"
                autoCorrect={false}
                value={password}
                onChangeText={(value) => {
                  setPassword(value);
                  setErrors((current) => ({ ...current, password: undefined }));
                }}
                secureTextEntry
                placeholder="Ít nhất 8 ký tự"
                error={errors.password}
              />
              <PrimaryButton
                label="Đăng nhập"
                onPress={() => void submit()}
                loading={loading}
              />
              {requestError ? (
                <Text accessibilityRole="alert" style={styles.requestError}>
                  {requestError}
                </Text>
              ) : null}

              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/register")}
                style={styles.registerLink}
              >
                <Text style={styles.registerText}>
                  Chưa có tài khoản?{" "}
                  <Text style={styles.registerTextBold}>Đăng ký</Text>
                </Text>
              </Pressable>
            </View>

            <View style={styles.demoNote}>
              <Text style={styles.demoNoteText}>
                Tài liệu và không gian học tập dành riêng cho bạn.
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
  },
  container: {
    flex: 1,
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  brandMark: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brandMarkText: {
    color: colors.surface,
    fontSize: 28,
    fontWeight: "600",
  },
  brand: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "600",
    marginTop: spacing.sm,
  },
  tagline: {
    color: colors.muted,
    fontSize: 15,
    marginBottom: spacing.xl,
  },
  card: {
    width: "100%",
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "600",
  },
  subtitle: {
    color: colors.muted,
    lineHeight: 21,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  registerLink: {
    alignItems: "center",
    marginTop: spacing.lg,
  },
  registerText: {
    color: colors.muted,
  },
  registerTextBold: {
    color: colors.primary,
    fontWeight: "600",
  },
  demoNote: {
    marginTop: spacing.lg,
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  demoNoteText: {
    color: colors.primaryDark,
    textAlign: "center",
    fontSize: 12,
  },
  requestError: {
    color: colors.danger,
    lineHeight: 20,
    marginTop: spacing.sm,
    textAlign: "center",
  },
});
