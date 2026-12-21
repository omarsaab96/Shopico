import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, ScrollView, Share, View, useWindowDimensions } from "react-native";
import { Redirect } from "expo-router";
import * as Clipboard from "expo-clipboard";
import Svg, { Path, Rect } from "react-native-svg";
import Screen from "../components/Screen";
import Text from "../components/Text";
import Button from "../components/Button";
import { useAuth } from "../lib/auth";
import { useTheme } from "../lib/theme";
import { useI18n } from "../lib/i18n";
import api from "../lib/api";
import { referralLink, referralQrPath, validReferralCode } from "../lib/referral";

export default function InviteFriend() {
  const { user, loading: authLoading } = useAuth();
  const { palette } = useTheme();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState(false);
  useEffect(() => {
    if (!user?._id) return;
    const controller = new AbortController();
    setLoading(true); setError(false); setCode(""); setCopied(false);
    api.get("/auth/me/referral", { signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      const value = response.data.data.referralCode;
      if (typeof value !== "string" || !validReferralCode(value)) throw new Error("Invalid invite code");
      setCode(value);
    }).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [user?._id, revision]);
  const qr = useMemo(() => code ? referralQrPath(code) : null, [code]);
  if (authLoading) return null;
  if (!user) return <Redirect href="/auth/login" />;
  return <Screen showBack backLabel={t("back")}>
    <ScrollView contentContainerStyle={{ paddingVertical: 12, paddingBottom: 40, gap: 20 }}>
      <Text weight="bold" style={{ color: palette.text, fontSize: 28 }}>{t("inviteFriend")}</Text>
      <Text style={{ color: palette.muted, lineHeight: 24 }}>{t("inviteFriendHint")}</Text>
      {loading ? <ActivityIndicator color={palette.accent} /> : error ? <View style={{ gap: 14 }}><Text accessibilityRole="alert" style={{ color: palette.text }}>{t("referralLoadFailed")}</Text><Button title={t("referralRetry")} onPress={() => setRevision(value => value + 1)} /></View> : qr && <>
        <View style={{ backgroundColor: palette.card, borderColor: palette.border, borderWidth: 1, borderRadius: 28, padding: 20, alignItems: "center", gap: 18 }}>
          <Image source={require("../assets/shopico_logo-black.png")} style={{ width: 110, height: 70, resizeMode: "contain", backgroundColor: "#fff", borderRadius: 12 }} />
          <Text weight="bold" style={{ color: palette.text, fontSize: 18 }}>{user.name}</Text>
          <View style={{ backgroundColor: "#fff", borderRadius: 20, padding: 8, borderColor: palette.accent, borderWidth: 2 }}>
            <Svg accessibilityLabel={t("referralQrLabel")} width={Math.max(120, Math.min(260, width - 116))} height={Math.max(120, Math.min(260, width - 116))} viewBox={`0 0 ${qr.size} ${qr.size}`}>
              <Rect width={qr.size} height={qr.size} fill="#fff" /><Path d={qr.path} fill="#111827" />
            </Svg>
          </View>
          <Text style={{ color: palette.muted }}>{t("yourReferralCode")}</Text>
          <Text selectable weight="bold" style={{ color: palette.accent, fontSize: 26, letterSpacing: 3, writingDirection: "ltr" }}>{code}</Text>
          <Text style={{ color: palette.muted, textAlign: "center", lineHeight: 22 }}>{t("referralCodeHint")}</Text>
        </View>
        <Button title={copied ? t("referralCopied") : t("copyReferralCode")} secondary onPress={() => { void Clipboard.setStringAsync(code).then(() => { setCopied(true); setActionError(false); }).catch(() => setActionError(true)); }} />
        <Button title={t("shareInvite")} onPress={() => { void Share.share({ message: `${t("referralShareMessage").replace("{code}", code)}\n${referralLink(code)}` }).catch(() => setActionError(true)); }} />
        {actionError && <Text accessibilityRole="alert" style={{ color: palette.text }}>{t("referralShareFailed")}</Text>}
      </>}
    </ScrollView>
  </Screen>;
}
