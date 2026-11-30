import { StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { COLOR } from "../../lib/design-tokens";

export default function Home() {
  return (
    <SafeAreaView style={styles.screen}>
      <Text accessibilityRole="header" style={styles.title}>LotFoundry</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: COLOR["lot-chalk"],
  },
  title: {
    color: COLOR["lot-ink"],
    fontSize: 32,
    fontWeight: "700",
  },
});
