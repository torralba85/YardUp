import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { LegalReacceptGate } from "../components/LegalReacceptGate";
import { AuthProvider } from "../lib/auth/AuthProvider";
import { nativeAuthSession } from "../lib/auth/native-session";
import { ParcelProvider } from "../lib/parcel/ParcelProvider";
import { THEME } from "../lib/theme";

export default function RootLayout() {
  return (
    <AuthProvider session={nativeAuthSession}>
      <ParcelProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: THEME.surfaces.chalk.ground },
          }}
        />
        <LegalReacceptGate />
      </ParcelProvider>
    </AuthProvider>
  );
}
