import nodemailer from "nodemailer";
import { env } from "../config/env";

export const sendEmailVerificationOtp = (to: string, otp: string) => sendOtp(to, otp, false);
export const sendPasswordResetOtp = (to: string, otp: string) => sendOtp(to, otp, true);

const sendOtp = async (to: string, otp: string, reset: boolean) => {
  if (!env.smtp.host) {
    if (process.env.NODE_ENV === "production") {
      throw { status: 500, message: "Email service is not configured" };
    }
    console.log(`[email verification] OTP for ${to}: ${otp}`);
    return;
  }

  const transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: env.smtp.user && env.smtp.pass ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    connectionTimeout: env.smtp.connectionTimeoutMs,
    greetingTimeout: env.smtp.greetingTimeoutMs,
  });

  try {
    const info = await transporter.sendMail({
      from: env.smtp.from || env.smtp.user || "Shopico <no-reply@shopico.local>",
      to,
      subject: reset ? "Reset your Shopico password" : "Verify your Shopico email",
      text: `Your Shopico ${reset ? "password reset" : "verification"} code is ${otp}. It expires in 10 minutes.`,
      html: `<p>Your Shopico ${reset ? "password reset" : "verification"} code is <strong>${otp}</strong>.</p><p>It expires in 10 minutes.</p>`,
    });
    console.log("[email verification] SMTP send accepted", {
      messageId: info.messageId,
      accepted: info.accepted,
      rejected: info.rejected,
      response: info.response,
    });
  } catch (error: any) {
    console.error("[email verification] SMTP send failed", {
      code: error?.code,
      command: error?.command,
      message: error?.message,
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
    });
    throw { status: 502, message: "Email provider did not accept the SMTP connection" };
  }
};
