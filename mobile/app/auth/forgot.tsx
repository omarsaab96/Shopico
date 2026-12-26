import api from "../../lib/api";
import { TextInput } from "../../components/TextInput";
import { BottomSheetModal } from "../../components/BottomSheetModal";
import { useRouter } from "expo-router";
import { useMemo, useState, useRef, useCallback, useEffect } from "react";
import { TouchableOpacity, Image, View, StyleSheet, ScrollView } from "react-native";
import Text from "../../components/Text";
import { useTheme } from "../../lib/theme";
import { useI18n } from "../../lib/i18n";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { goBack } from "expo-router/build/global-state/routing";
import Feather from "@expo/vector-icons/Feather";
import { BottomSheetBackdrop, BottomSheetView } from "@gorhom/bottom-sheet";

export default function Forgot() {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => setCooldown(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  const { palette, isDark } = useTheme();
  const { lang, setLang, t, isRTL } = useI18n();
  const styles = useMemo(() => createStyles(palette, isDark, isRTL, insets), [palette, isDark, isRTL, insets]);
  const router = useRouter();
  const sheetRef = useRef<BottomSheetModal>(null);

  const languages = [
    { code: "en", label: "English" },
    { code: "ar", label: "العربية" },
  ] as const;

  const sendCode = async () => {
    if (busy || cooldown) return;
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t("resetInvalidEmail")); return;
    }
    setBusy(true);
    try {
      await api.post("/auth/forgot-password", { email: email.trim().toLowerCase() }, { timeout: 20000 });
      setSent(true); setOtp(""); setCooldown(60);
    } catch (e: any) { setError(e.response?.data?.message || t("resetFailed")); }
    finally { setBusy(false); }
  };
  const submit = async () => {
    if (busy) return;
    if (!sent) return sendCode();
    setError("");
    if (otp.length !== 6) { setError(t("resetInvalidCode")); return; }
    if (password.length < 6 || password.length > 72) { setError(t("resetPasswordLength")); return; }
    if (password !== confirmation) { setError(t("resetPasswordMismatch")); return; }
    setBusy(true);
    try {
      await api.post("/auth/reset-password", { email: email.trim().toLowerCase(), otp, password }, { timeout: 20000 });
      setPassword(""); setConfirmation(""); setOtp(""); setDone(true);
    } catch (e: any) { setError(e.response?.data?.message || t("resetFailed")); }
    finally { setBusy(false); }
  };

  // const goToLogin = () => {
  //   router.push("/auth/login");
  // }

  const renderBackdrop = useCallback(
    (props: any) => <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} />,
    []
  );

  const selectLanguage = (code: "en" | "ar") => {
    setLang(code);
    sheetRef.current?.dismiss();
  };

  return (
    <>
      <View style={[styles.safe]} >
        <ScrollView contentContainerStyle={[styles.container, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled">

          <View style={{ flex: 1, justifyContent: 'space-between', position: 'relative' }}>
            <Image source={require('../../assets/watermark4.png')} style={styles.watermark} />

            <View style={{  }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                <View style={{ width: 40 }}></View>
                <Image source={require('../../assets/shopico_logo-black.png')} style={styles.logo} />
                <TouchableOpacity
                  style={styles.iconButton}
                  onPress={() => sheetRef.current?.present()}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={t("language")}
                >
                  <Feather name="globe" size={20} color={palette.text} />
                </TouchableOpacity>
              </View>
              
              <View style={styles.hero}>
                <Text weight="bold" style={styles.title}>{t("forgotPassword")}</Text>
              </View>

              <View style={styles.card}>
                <Text style={styles.muted}>{t("resetOtpCopy")}</Text>
                <TextInput
                  style={styles.input}
                  value={email}
                  onChangeText={setEmail}
                  editable={!sent && !busy}
                  keyboardType="email-address"
                  autoCorrect={false}
                  placeholder={t("email")}
                  placeholderTextColor={palette.muted}
                  autoCapitalize="none"
                />
                {sent && !done && <>
                  <Text style={styles.success}>{t("resetOtpSent")}</Text>
                  <TextInput style={styles.input} value={otp} onChangeText={value => setOtp(value.replace(/\D/g, "").slice(0, 6))}
                    placeholder={t("resetCode")} placeholderTextColor={palette.muted} keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" editable={!busy} />
                  <TextInput style={styles.input} value={password} onChangeText={setPassword} placeholder={t("newPassword")}
                    placeholderTextColor={palette.muted} secureTextEntry autoCapitalize="none" editable={!busy} />
                  <TextInput style={styles.input} value={confirmation} onChangeText={setConfirmation} placeholder={t("confirmPassword")}
                    placeholderTextColor={palette.muted} secureTextEntry autoCapitalize="none" editable={!busy} />
                  <TouchableOpacity onPress={sendCode} disabled={busy || cooldown > 0}>
                    <Text style={styles.link}>{cooldown > 0 ? `${t("resendCodeIn")} ${cooldown}s` : t("resendCode")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity disabled={busy || cooldown > 0} onPress={() => { setSent(false); setError(""); setOtp(""); setPassword(""); setConfirmation(""); }}>
                    <Text style={styles.link}>{t("resetChangeEmail")}</Text>
                  </TouchableOpacity>
                </>}
                {done && <Text style={styles.success}>{t("passwordChanged")}</Text>}
                {!!error && <Text style={{ color: "#dc2626" }} accessibilityRole="alert">{error}</Text>}

              </View>
            </View>

            <View style={{ gap: 10 }}>
              <TouchableOpacity style={[styles.cta, (busy || (!sent && cooldown > 0)) && { opacity: 0.6 }]} disabled={busy || (!sent && cooldown > 0)} onPress={done ? () => router.replace("/auth/login") : submit} >
                <Text style={styles.ctaText}>{busy ? t("resetWorking") : done ? t("login") : sent ? t("forgotPassword") : t("sendCode")}</Text>
              </TouchableOpacity>




              <View style={[styles.row, { justifyContent: 'center' }]}>
                <View style={{ flexDirection: 'row', gap: 5, alignItems: 'baseline' }}>
                  {/* <Text>{t("donthaveAnAccount")}</Text> */}
                  <TouchableOpacity onPress={goBack} >
                    <Text style={styles.link}>{t("cancel")}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <BottomSheetModal
              ref={sheetRef}
              // snapPoints={["28%"]}
              enablePanDownToClose
              backdropComponent={renderBackdrop}
              backgroundStyle={{ backgroundColor: palette.card, borderRadius: 20 }}
              handleIndicatorStyle={{ backgroundColor: palette.muted }}
            >
              <BottomSheetView style={styles.sheetContainer}>
                <Text weight="bold" style={styles.sheetTitle}>{t("language")}</Text>
                <View style={{ flexDirection:'row', gap:10}}>
                  {languages.map((item) => {
                  const active = lang === item.code;
                  return (
                    <TouchableOpacity
                      key={item.code}
                      style={[styles.option, active && styles.optionActive]}
                      onPress={() => selectLanguage(item.code)}
                      activeOpacity={0.85}
                    >
                      <Text style={[styles.optionText, active && styles.optionTextActive]}>{item.label}</Text>
                      {/* {active ? <Feather name="check" size={18} color={palette.accent} /> : null} */}
                    </TouchableOpacity>
                  );
                })}
                </View>
              </BottomSheetView>
            </BottomSheetModal>

          </View>
        </ScrollView>
      </View>
    </>
  );
}

const createStyles = (palette: any, isDark: any, isRTL: boolean, insets: any) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: palette.background,
      writingDirection: isRTL ? "rtl" : "ltr",
      direction: isRTL ? "rtl" : "ltr",
      // borderWidth:6
    },
    container: {
      paddingTop: insets.top + 15,
      paddingBottom: insets.bottom + 15,
      paddingHorizontal: 16,
      // paddingTop: 16,
      writingDirection: isRTL ? "rtl" : "ltr",
      direction: isRTL ? "rtl" : "ltr",
    },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    sheetContainer: {
      paddingHorizontal: 18,
      paddingBottom: insets.bottom + 10,
      gap: 10,
    },
    sheetTitle: {
      color: palette.text,
      fontSize: 18,
      marginBottom: 4,
      // borderWidth:1,
      textAlign:'center'
    },
    option: {
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 12,
      backgroundColor: palette.surface,
      paddingVertical: 14,
      paddingHorizontal: 14,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      flex:1,
      gap:10
    },
    optionActive: {
      borderColor: palette.accent,
    },
    optionText: {
      color: palette.text,
      fontWeight: "700",
    },
    optionTextActive: {
      color: palette.accent,
    },
    logo: {
      width: 100,
      height: 100,
      objectFit: 'contain'
    },
    hero: { gap: 6, marginBottom: 18 },
    kicker: { color: palette.accent, textAlign: "left" },
    title: {
      color: palette.text, fontSize: 22,
    },
    watermark: {
      position: 'absolute',
      top: 0,
      right: -20,
      width: '100%',
      height: '100%',
      objectFit: 'contain',
      // borderWidth:3
      opacity: 0.4,
      pointerEvents: 'none',
    },
    card: {
      gap: 12,
    },
    cardTitle: { color: palette.text, fontSize: 18, textAlign: isRTL ? "right" : "left" },
    muted: { color: palette.muted },
    input: {
      backgroundColor: palette.surface,
      color: palette.text,
      borderRadius: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: palette.border,
    },
    link: { color: palette.accent },
    cta: {
      paddingVertical: 14,
      borderRadius: 14,
      backgroundColor: palette.accent,
      shadowColor: palette.accent,
      shadowOpacity: isDark ? 0.3 : 0.15,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      flexDirection: "row",
      justifyContent: "center",
      alignItems: "center",
      gap: 10
    },
    ctaText: {
      color: "#fff", fontSize: 16, fontWeight: "700"
    },
    success: { color: "#22c55e" },
    row: { flexDirection: "row", justifyContent: "space-between" },
  });
