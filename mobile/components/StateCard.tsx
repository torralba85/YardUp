import { StyleSheet, Text, View } from "react-native";
import { THEME } from "../lib/theme";
import { Button, type ButtonVariant } from "./Button";

const chalk = THEME.surfaces.chalk;

export type StateCardTone = "neutral" | "review" | "blocked";

export interface StateCardAction {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  accessibilityHint?: string;
}

export interface StateCardProps {
  eyebrow: string;
  title: string;
  body: string;
  tone?: StateCardTone;
  primaryAction?: StateCardAction;
  secondaryAction?: StateCardAction;
}

/**
 * Reusable empty, offline, error, and guest-limit surface framed in A LOT MORE
 * chalk/paper geometry with explicit recovery actions.
 */
export function StateCard({
  eyebrow,
  title,
  body,
  tone = "neutral",
  primaryAction,
  secondaryAction,
}: StateCardProps) {
  const borderColor =
    tone === "blocked"
      ? chalk.status.blocked
      : tone === "review"
        ? chalk.status.review
        : chalk.line;
  const backgroundColor =
    tone === "blocked"
      ? chalk.status.blockedSoft
      : tone === "review"
        ? chalk.status.reviewSoft
        : chalk.paper;
  const eyebrowColor =
    tone === "blocked"
      ? chalk.status.blocked
      : tone === "review"
        ? chalk.status.review
        : chalk.accentText;

  return (
    <View
      accessibilityRole={tone === "blocked" ? "alert" : undefined}
      accessibilityLiveRegion={tone === "neutral" ? "none" : "polite"}
      style={[styles.card, { borderColor, backgroundColor }]}
    >
      <Text style={[styles.eyebrow, { color: eyebrowColor }]}>{eyebrow}</Text>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      <Text style={styles.body}>{body}</Text>
      {primaryAction || secondaryAction ? (
        <View style={styles.actions}>
          {primaryAction ? (
            <Button
              label={primaryAction.label}
              variant={primaryAction.variant ?? "primary"}
              accessibilityHint={primaryAction.accessibilityHint}
              onPress={primaryAction.onPress}
            />
          ) : null}
          {secondaryAction ? (
            <Button
              label={secondaryAction.label}
              variant={secondaryAction.variant ?? "secondary"}
              accessibilityHint={secondaryAction.accessibilityHint}
              onPress={secondaryAction.onPress}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: THEME.radii.surface,
    padding: THEME.spacing.lg,
    gap: THEME.spacing.sm,
  },
  eyebrow: {
    ...THEME.typography.label,
    textTransform: "uppercase",
  },
  title: {
    ...THEME.typography.title,
    color: chalk.ink,
  },
  body: {
    ...THEME.typography.body,
    color: chalk.muted,
  },
  actions: {
    marginTop: THEME.spacing.sm,
    gap: THEME.spacing.sm,
  },
});
