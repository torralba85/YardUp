import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { THEME } from "../lib/theme";

const surface = THEME.surfaces.chalk;

export default function Home() {
  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.kicker}>A LOT MORE</Text>
        <Text accessibilityRole="header" style={styles.title}>
          LotFoundry
        </Text>
        <Text style={styles.subtitle}>
          Check what kind of backyard home fits your lot.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: "center",
    padding: THEME.spacing.lg,
    backgroundColor: surface.ground,
  },
  card: {
    ...THEME.elevation.paperFrame,
    padding: THEME.spacing.xl,
    gap: THEME.spacing.sm,
  },
  kicker: {
    ...THEME.typography.label,
    color: surface.accentText,
  },
  title: {
    ...THEME.typography.display,
    color: surface.ink,
  },
  subtitle: {
    ...THEME.typography.body,
    color: surface.muted,
  },
});
