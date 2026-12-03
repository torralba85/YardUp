import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { THEME } from "../lib/theme";

const chalk = THEME.surfaces.chalk;

export const TERMS_URL = "https://lotfoundry.net/terms";
export const PRIVACY_URL = "https://lotfoundry.net/privacy";

export interface ConsentCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** Marks the checkbox invalid for TalkBack after a submit without consent. */
  invalid?: boolean;
}

/**
 * The 18+ and Terms/Privacy confirmation. The links sit outside the checkbox
 * so TalkBack can reach each one on its own; a link nested in the label could
 * not be activated separately from the toggle.
 */
export function ConsentCheckbox({ checked, onChange, label, invalid = false }: ConsentCheckboxProps) {
  return (
    <View style={styles.wrapper}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={label}
        accessibilityHint={invalid ? "Required to continue." : undefined}
        onPress={() => onChange(!checked)}
        style={styles.row}
      >
        <View
          style={[
            styles.box,
            checked && styles.boxChecked,
            invalid && !checked && { borderColor: chalk.status.blocked },
          ]}
        >
          {checked ? <Text style={styles.tick}>✓</Text> : null}
        </View>
        <Text style={styles.label}>{label}</Text>
      </Pressable>
      <View style={styles.links}>
        <LegalLink label="Terms & Conditions" url={TERMS_URL} />
        <LegalLink label="Privacy Policy" url={PRIVACY_URL} />
      </View>
    </View>
  );
}

function LegalLink({ label, url }: { label: string; url: string }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}, opens lotfoundry.net`}
      onPress={() => {
        void Linking.openURL(url);
      }}
      style={styles.link}
    >
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: THEME.spacing.xs,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: THEME.spacing.md,
    minHeight: THEME.minTouchTargetDp,
    paddingVertical: THEME.spacing.xs,
  },
  box: {
    width: 24,
    height: 24,
    marginTop: 2,
    borderWidth: 1.5,
    borderColor: chalk.ink,
    borderRadius: THEME.radii.control,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: chalk.ground,
  },
  boxChecked: {
    backgroundColor: chalk.ink,
  },
  tick: {
    color: chalk.ground,
    fontSize: 16,
    lineHeight: 18,
    fontWeight: "600",
  },
  label: {
    ...THEME.typography.body,
    flex: 1,
    color: chalk.ink,
  },
  links: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: THEME.spacing.lg,
    paddingLeft: 24 + THEME.spacing.md,
  },
  link: {
    minHeight: THEME.minTouchTargetDp,
    justifyContent: "center",
  },
  linkText: {
    ...THEME.typography.body,
    color: chalk.accentText,
    textDecorationLine: "underline",
  },
});
