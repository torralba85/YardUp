import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { LegalReacceptGate } from "../components/LegalReacceptGate";
import { AuthProvider } from "../lib/auth/AuthProvider";
import { nativeAuthSession } from "../lib/auth/native-session";
import { THEME } from "../lib/theme";

export default function RootLayout() {
  return (
    <AuthProvider session={nativeAuthSession}>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: THEME.surfaces.chalk.ground },
        }}
      />
      <LegalReacceptGate />
    </AuthProvider>
  );
}
