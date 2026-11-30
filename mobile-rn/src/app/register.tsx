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

export default function RegisterScreen() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [loading, setLoading] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const { signUp } = useAuth();

  async function submit() {
    if (loading) return;
    const nextErrors: Record<string, string | undefined> = {};
    if (!name.trim()) nextErrors.name = "Vui lòng nhập tên hiển thị.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = "Vui lòng nhập email hợp lệ.";
    }
    if (password.length < 8)
      nextErrors.password = "Mật khẩu cần ít nhất 8 ký tự.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    setRequestError(null);
    try {
      await signUp(name.trim(), email.trim(), password);
      setPassword("");
    } catch (error) {
      setRequestError(
        error instanceof Error ? error.message : "Đăng ký không thành công.",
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
            <Pressable onPress={() => router.back()} style={styles.backButton}>
              <Text style={styles.backText}>← Quay lại</Text>
            </Pressable>
            <Text style={styles.title}>Tạo tài khoản học tập</Text>
            <Text style={styles.subtitle}>
              Bắt đầu tổ chức tài liệu và hành trình ôn tập của bạn.
            </Text>

            <View style={styles.card}>
              <AppTextField
                label="Tên hiển thị"
                maxLength={100}
                editable={!loading}
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  setErrors((current) => ({ ...current, name: undefined }));
                }}
                placeholder="Nguyễn Văn An"
                error={errors.name}
              />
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
                  setErrors((current) => ({
                    ...current,
                    password: undefined,
                  }));
                }}
                secureTextEntry
                placeholder="Ít nhất 8 ký tự"
                error={errors.password}
              />
              <PrimaryButton
                label="Tạo tài khoản"
                onPress={() => void submit()}
                loading={loading}
              />
              {requestError ? (
                <Text accessibilityRole="alert" style={styles.requestError}>
                  {requestError}
                </Text>
              ) : null}
            </View>

            <View style={styles.demoNote}>
              <Text style={styles.demoNoteText}>
                Một tài khoản cho tài liệu và các hoạt động ôn tập.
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
    justifyContent: "center",
    padding: spacing.lg,
  },
  backButton: {
    alignSelf: "flex-start",
    marginBottom: spacing.lg,
  },
  backText: {
    color: colors.primary,
    fontWeight: "600",
  },
  title: {
    color: colors.text,
    fontSize: 28,
    fontWeight: "600",
  },
  subtitle: {
    color: colors.muted,
    lineHeight: 22,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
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
