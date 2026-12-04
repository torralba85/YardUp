import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import type { PresentationStatus } from "../lib/parcel/feasibility-presentation";
import { THEME } from "../lib/theme";

const chalk = THEME.surfaces.chalk;

const STATUS_STYLE: Record<
  PresentationStatus,
  { glyph: string; text: string; background: string; border: string }
> = {
  clear: {
    glyph: "✓",
    text: chalk.status.eligible,
    background: chalk.status.eligibleSoft,
    border: chalk.status.eligible,
  },
  review: {
    glyph: "!",
    text: chalk.status.review,
    background: chalk.status.reviewSoft,
    border: chalk.status.review,
  },
  blocked: {
    glyph: "×",
    text: chalk.status.blocked,
    background: chalk.status.blockedSoft,
    border: chalk.status.blocked,
  },
  info: {
    glyph: "i",
    text: chalk.muted,
    background: chalk.surface,
    border: chalk.line,
  },
};

export interface StatusPillProps {
  status: PresentationStatus;
  label: string;
  style?: ViewStyle;
}

/**
 * Square A LOT MORE status badge (`radius: 0`): pairs contrast-verified color
 * with an explicit glyph and text label so status is never color-only.
 */
export function StatusPill({ status, label, style }: StatusPillProps) {
  const tone = STATUS_STYLE[status];
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      style={[
        styles.pill,
        { backgroundColor: tone.background, borderColor: tone.border },
        style,
      ]}
    >
      <Text aria-hidden style={[styles.glyph, { color: tone.text }]}>
        {tone.glyph}
      </Text>
      <Text style={[styles.label, { color: tone.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: THEME.spacing.xs,
    borderWidth: 1,
    borderRadius: THEME.radii.surface,
    paddingHorizontal: THEME.spacing.sm,
    paddingVertical: THEME.spacing.xs,
  },
  glyph: {
    ...THEME.typography.micro,
    fontWeight: "600",
  },
  label: {
    ...THEME.typography.micro,
    fontWeight: "600",
  },
});
