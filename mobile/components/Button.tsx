import { ActivityIndicator, Pressable, StyleSheet, Text, type ViewStyle } from "react-native";
import { THEME } from "../lib/theme";

const chalk = THEME.surfaces.chalk;

export type ButtonVariant = "primary" | "secondary" | "destructive";

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  /** Spoken by TalkBack after the label, for what the button does. */
  accessibilityHint?: string;
  style?: ViewStyle;
}

/**
 * A LOT MORE control on chalk: orange fill with carbon text for the one primary
 * action, a stone outline for secondary, a blocked-red outline for destructive.
 * 3dp radius and a 48dp minimum target (design-system §4).
 */
export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  accessibilityHint,
  style,
}: ButtonProps) {
  const inactive = disabled || loading;
  const textColor = variant === "destructive" ? chalk.status.blocked : chalk.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variant === "primary" && {
          backgroundColor: pressed ? chalk.accentFillPressed : chalk.accentFill,
          borderColor: chalk.accentEdge,
        },
        variant === "secondary" && {
          backgroundColor: pressed ? chalk.surface : chalk.ground,
          borderColor: chalk.muted,
        },
        variant === "destructive" && {
          backgroundColor: pressed ? chalk.status.blockedSoft : chalk.ground,
          borderColor: chalk.status.blocked,
        },
        inactive && styles.inactive,
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={textColor} /> : null}
      <Text style={[styles.label, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    gap: THEME.spacing.sm,
    minHeight: THEME.minTouchTargetDp,
    borderWidth: 1,
    borderRadius: THEME.radii.control,
    paddingHorizontal: THEME.spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  inactive: {
    opacity: 0.55,
  },
  label: {
    ...THEME.typography.body,
    fontWeight: "600",
  },
});
