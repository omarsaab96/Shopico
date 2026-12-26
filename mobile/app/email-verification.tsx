import { TextInput } from "../components/TextInput";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, TouchableOpacity, View, ScrollView } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import Button from "../components/Button";
import Screen from "../components/Screen";
import Text from "../components/Text";
import api from "../lib/api";
import { useAuth } from "../lib/auth";
import { useI18n } from "../lib/i18n";
import { useTheme } from "../lib/theme";

export default function EmailVerification() {
  const router = useRouter();
  const params = useLocalSearchParams<{ returnTo?: string; mode?: string; email?: string; sentAt?: string }>();
  const isPasswordReset = params.mode === "password-reset";
  const resetEmail = typeof params.email === "string" ? params.email.trim().toLowerCase() : "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [resetDone, setResetDone] = useState(false);
  const { user, loading, setUserProfile } = useAuth();
  const { palette } = useTheme();
  const { t, isRTL } = useI18n();
  const styles = useMemo(() => createStyles(palette, isRTL), [palette, isRTL]);
  const [otp, setOtp] = useState("");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [resendIn, setResendIn] = useState(() => {
    const sentAt = Number(params.sentAt);
    return isPasswordReset && sentAt > 0 ? Math.max(0, Math.min(60, Math.ceil((sentAt + 60000 - Date.now()) / 1000))) : 0;
  });
  const [hasSentCode, setHasSentCode] = useState(isPasswordReset && !!resetEmail);

  const returnTo = isPasswordReset ? "/auth/login" : typeof params.returnTo === "string" ? params.returnTo : "/(tabs)/cart";

  useEffect(() => {
    if (isPasswordReset) {
      if (!resetEmail) router.replace("/auth/forgot");
      return;
    }
    if (loading) return;
    if (!user) {
      router.replace("/auth/login");
      return;
    }
    if (user.emailVerified) {
      router.replace(returnTo as any);
    }
  }, [isPasswordReset, resetEmail, loading, returnTo, router, user]);

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setInterval(() => {
      setResendIn((value) => Math.max(0, value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendIn]);

  const sendOtp = async () => {
    if (sending || verifying || resendIn > 0 || resetDone || (isPasswordReset ? !resetEmail : !user || user.emailVerified)) return;
    setSending(true);
    setError("");
    setMessage("");
    try {
      await api.post(isPasswordReset ? "/auth/forgot-password" : "/auth/me/email/send-otp", isPasswordReset ? { email: resetEmail } : undefined, { timeout: 20000 });
      setOtp("");
      setHasSentCode(true);
      setResendIn(60);
      setMessage(t(isPasswordReset ? "resetOtpSent" : "emailVerificationOtpSent") ?? "Verification code sent to your email");
    } catch (err: any) {
      setError(err?.response?.data?.message || t("emailVerificationSendFailed") || "Could not send verification code");
    } finally {
      setSending(false);
    }
  };

  const verifyEmail = async () => {
    if (verifying || sending) return;
    if (otp.length !== 6) {
      setError(t("invalidForm") ?? "Please fill all fields correctly");
      return;
    }
    if (isPasswordReset) {
      if (password.length < 6 || password.length > 72) { setError(t("resetPasswordLength")); return; }
      if (password !== confirmation) { setError(t("resetPasswordMismatch")); return; }
    }
    setVerifying(true);
    setError("");
    setMessage("");
    try {
      if (isPasswordReset) {
        await api.post("/auth/reset-password", { email: resetEmail, otp, password }, { timeout: 20000 });
        setPassword(""); setConfirmation(""); setOtp(""); setResetDone(true);
        setMessage(t("passwordChanged"));
        return;
      }
      const res = await api.post("/auth/me/email/verify", { otp });
      if (res.data.data?.user) setUserProfile(res.data.data.user);
      router.replace(returnTo as any);
    } catch (err: any) {
      setError(err?.response?.data?.message || t(isPasswordReset ? "resetFailed" : "emailVerificationFailed") || "Could not verify email");
    } finally {
      setVerifying(false);
    }
  };

  const pasteOtp = async () => {
    try {
      const Clipboard = require("expo-clipboard");
      const text = await Clipboard.getStringAsync();
      const code = text.replace(/\D/g, "").slice(0, 6);
      if (code) setOtp(code);
    } catch {
      setError(t("clipboardReadFailed") ?? "Could not read clipboard");
    }
  };

  return (
    <Screen>
      <TouchableOpacity accessibilityRole="button"
        accessibilityLabel={isRTL ? "\u0631\u062c\u0648\u0639" : "Back"}
        onPress={() => router.canGoBack() ? router.back() : router.replace(returnTo as any)}
        activeOpacity={0.85}
        style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: palette.card, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: palette.border, alignSelf: "flex-start", marginBottom: 10 }}>
        <Feather name={isRTL ? "arrow-right" : "arrow-left"} size={21} color={palette.text} />
      </TouchableOpacity>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Text weight="bold" style={styles.title}>
          {t(isPasswordReset ? "forgotPassword" : "verifyEmail")}
        </Text>

        {resetDone ? (
          <Button title={t("login")} onPress={() => router.replace("/auth/login")} />
        ) : hasSentCode ? (
          <>
            <Text style={styles.description}>
              {t("emailVerificationCopy") ?? "Enter the 6-digit code sent to"}
            </Text>
            <Text weight="bold" style={[styles.description, { marginBottom: 30 }]}>
              {isPasswordReset ? resetEmail : user?.email}
            </Text>
            <View style={styles.field}>
              <View style={styles.inputRow}>
                <TextInput
                  style={[styles.input, styles.inputWithPaste]}
                  value={otp}
                  onChangeText={(value) => setOtp(value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  placeholderTextColor={palette.muted}
                  keyboardType="number-pad"
                  maxLength={6}
                  textContentType="oneTimeCode"
                  editable={!verifying && !sending}
                />
                <TouchableOpacity style={styles.pasteBtn} onPress={pasteOtp} disabled={verifying || sending} activeOpacity={0.85}>
                  <Feather name="clipboard" size={22} color={palette.muted} />
                </TouchableOpacity>
              </View>
            </View>

            {isPasswordReset && <>
              <TextInput style={[styles.input, styles.password]} value={password} onChangeText={setPassword}
                placeholder={t("newPassword")} placeholderTextColor={palette.muted} secureTextEntry autoCapitalize="none" editable={!verifying && !sending} />
              <TextInput style={[styles.input, styles.password]} value={confirmation} onChangeText={setConfirmation}
                placeholder={t("confirmPassword")} placeholderTextColor={palette.muted} secureTextEntry autoCapitalize="none" editable={!verifying && !sending} />
            </>}
            <Button title={verifying ? t("verifying") : t(isPasswordReset ? "forgotPassword" : "verify")} onPress={verifyEmail} disabled={verifying || sending} />
          </>
        ) : (
          <>
            <Text style={styles.description}>
              {t("verifyEmailDescription") ?? "A verification code will be sent to the below email address"}
            </Text>
            <Text weight="bold" style={[styles.description, { marginBottom: 30 }]}>
              {isPasswordReset ? resetEmail : user?.email}
            </Text>
          </>
        )}

        {message ? <Text style={[styles.description, { color: '#009933' }]}>{message}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {!resetDone && <TouchableOpacity style={[
          styles.cta,
          hasSentCode && styles.resendBtn,
          (resendIn > 0 || verifying) && styles.resendBtnDisabled
        ]}
          onPress={sendOtp}
          disabled={sending || verifying || resendIn > 0}
        >
          {sending ? (
            <ActivityIndicator color={'#fff'} size="small" />
          ) : (
            <Text weight="bold" style={[styles.resendText, hasSentCode && {color:palette.accent} , resendIn > 0 && styles.resendTextDisabled]}>
              {resendIn > 0
                ? `${t("resendCodeIn") ?? "Resend code in"} ${resendIn}s`
                : hasSentCode
                  ? (t("resendCode") ?? "Resend code")
                  : (t("sendCode") ?? "Send code")
              }
            </Text>
          )}
        </TouchableOpacity>}
      </ScrollView>
    </Screen>
  );
}

const createStyles = (palette: any, isRTL: boolean) => {
  const align = isRTL ? ("right" as const) : ("left" as const);
  return StyleSheet.create({
    wrap: {
      flexGrow: 1,
      gap: 14,
      paddingTop: 20
    },
    title: {
      color: palette.text,
      fontSize: 24,
      textAlign: "center",
    },
    description: {
      color: palette.text,
      fontSize: 16,
      textAlign: "center",
    },
    field: {
      gap: 7,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    input: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      color: palette.text,
      paddingHorizontal: 12,
      paddingVertical: 13,
      fontSize: 22,
      fontWeight: "900",
      letterSpacing: 0,
      textAlign: "center",
    },
    password: { fontSize: 16, fontWeight: "400", textAlign: align },
    inputRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    inputWithPaste: {
      flex: 1,
    },
    pasteBtn: {
      width: 50,
      height: 50,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
    },
    cta: {
      marginTop: 16,
      width: "100%",
      paddingVertical: 14,
      borderRadius: 18,
      backgroundColor: "#f97316",
      alignItems: "center",
      justifyContent: "center",
    },
    resendBtn: {
      // minHeight: 44,
      // alignItems: "center",
      // justifyContent: "center",
      backgroundColor: "transparent",
    },
    resendBtnDisabled: {
      opacity: 0.65,
    },
    resendText: {
      color: '#fff',
      fontSize: 15,
    },
    resendTextDisabled: {
      opacity: 0.6
    },
    error: {
      color: "#ef4444",
      textAlign: align,
    },
  });
};
