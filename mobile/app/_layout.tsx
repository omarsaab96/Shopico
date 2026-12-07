import GuestPricingNotice from "../components/GuestPricingNotice";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { NotificationProvider } from "../lib/notifications";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useFonts } from "expo-font";
import {
  Manrope_200ExtraLight,
  Manrope_300Light,
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";
import {
  NotoSansArabic_400Regular,
  NotoSansArabic_500Medium,
  NotoSansArabic_600SemiBold,
  NotoSansArabic_700Bold,
  NotoSansArabic_900Black,
} from "@expo-google-fonts/noto-sans-arabic";
import {
  Tajawal_200ExtraLight,
  Tajawal_300Light,
  Tajawal_400Regular,
  Tajawal_500Medium,
  Tajawal_700Bold,
  Tajawal_800ExtraBold,
  Tajawal_900Black,
} from "@expo-google-fonts/tajawal";
import { AuthProvider } from "../lib/auth";
import { CartProvider } from "../lib/cart";
import { CartCouponProvider } from "../lib/cartCouponContext";
import { ThemeProvider, useTheme } from "../lib/theme";
import { I18nProvider, useI18n } from "../lib/i18n";
import { CurrencyProvider } from "../lib/currency";
import "../lib/driverTracking";

const FontGate = ({ children }: { children: React.ReactNode }) => {
  const [fontsLoaded] = useFonts({
    Manrope_200ExtraLight,
    Manrope_300Light,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
    NotoSansArabic_400Regular,
    NotoSansArabic_500Medium,
    NotoSansArabic_600SemiBold,
    NotoSansArabic_700Bold,
    NotoSansArabic_900Black,
    Tajawal_200ExtraLight,
    Tajawal_300Light,
    Tajawal_400Regular,
    Tajawal_500Medium,
    Tajawal_700Bold,
    Tajawal_800ExtraBold,
    Tajawal_900Black,
  });

  if (!fontsLoaded) return null;
  return <>{children}</>;
};

const ThemedStack = ({ lang }: { lang: string }) => {
  const { palette, isDark } = useTheme();
  return (
    <>
      <Stack
        key={lang}
        initialRouteName="(tabs)"
        screenOptions={{
          headerShown: false,
          headerStyle: { backgroundColor: palette.background },
          headerTintColor: palette.text,
          contentStyle: { backgroundColor: palette.background },
          navigationBarHidden: false,
          gestureEnabled: true,
        }}
      />
      <StatusBar style={isDark ? "light" : "dark"} />
    </>
  );
};

export default function Layout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <I18nProvider>
            <I18nInner />
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const I18nInner = () => {
  const { lang } = useI18n();
  if (Platform.OS === "web") {
    return (
      <FontGate>
        <AuthProvider>
          <NotificationProvider>
            <CurrencyProvider>
              <CartProvider>
                <CartCouponProvider>
                  <BottomSheetModalProvider key={lang}>
                    <Stack
                      key={lang}
                      initialRouteName="(tabs)"
                      screenOptions={{
                        headerShown: false,
                        gestureEnabled: true,
                      }}
                    />
                    <GuestPricingNotice />
                  </BottomSheetModalProvider>
                </CartCouponProvider>
              </CartProvider>
            </CurrencyProvider>
          </NotificationProvider>
        </AuthProvider>
      </FontGate>
    );
  }
  return (
    <FontGate>
      <AuthProvider>
        <NotificationProvider>
          <CurrencyProvider>
            <CartProvider>
              <CartCouponProvider>
                <BottomSheetModalProvider key={lang}>
                  <ThemedStack lang={lang} />
                  <GuestPricingNotice />
                </BottomSheetModalProvider>
              </CartCouponProvider>
            </CartProvider>
          </CurrencyProvider>
        </NotificationProvider>
      </AuthProvider>
    </FontGate>
  );
};
