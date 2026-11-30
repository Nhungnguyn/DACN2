import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

import { colors, spacing } from "../theme";

type Props = {
  label: string;
  onPress: () => void;
  loading?: boolean;
  secondary?: boolean;
  disabled?: boolean;
};

export function PrimaryButton({
  label,
  onPress,
  loading = false,
  secondary = false,
  disabled = false,
}: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={loading || disabled}
      accessibilityState={{ disabled: loading || disabled, busy: loading }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary ? styles.secondary : null,
        loading || disabled ? styles.disabled : null,
        pressed ? styles.pressed : null,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          color={secondary ? colors.primary : colors.surface}
        />
      ) : null}
        <Text style={[styles.label, secondary ? styles.secondaryLabel : null]}>
          {label}
        </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    flexDirection: "row",
    gap: 8,
    borderRadius: 12,
    paddingVertical: 12,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: "transparent",
  },
  secondary: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.82,
  },
  disabled: { opacity: 0.48 },
  label: {
    color: colors.surface,
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
    flexShrink: 1,
  },
  secondaryLabel: {
    color: colors.primary,
  },
});
