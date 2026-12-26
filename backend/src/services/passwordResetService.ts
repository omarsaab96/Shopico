import crypto from "crypto";
import bcrypt from "bcryptjs";
import { User } from "../models/User";
import { sendPasswordResetOtp } from "./emailService";

const hash = (value: string) => crypto.createHash("sha256").update(value).digest("hex");
const invalidCode = () => ({ status: 400, message: "Invalid or expired reset code" });

export async function requestPasswordReset(email: string) {
  const otp = crypto.randomInt(100000, 1000000).toString();
  const otpHash = hash(otp);
  const user = await User.findOneAndUpdate({
    email, deletedAt: null,
    $or: [{ passwordResetSentAt: null }, { passwordResetSentAt: { $lte: new Date(Date.now() - 60000) } }],
  }, { $set: {
    passwordResetOtpHash: otpHash,
    passwordResetExpires: new Date(Date.now() + 10 * 60000),
    passwordResetSentAt: new Date(), passwordResetAttempts: 0,
  } });
  // Identical responses for unknown accounts and requests during the cooldown.
  if (!user) return;
  try { await sendPasswordResetOtp(email, otp); }
  catch (error) {
    await User.updateOne({ _id: user._id, passwordResetOtpHash: otpHash }, { $unset: {
      passwordResetOtpHash: 1, passwordResetExpires: 1, passwordResetSentAt: 1, passwordResetAttempts: 1,
    } });
    throw error;
  }
}

export async function resetPassword(email: string, otp: string, password: string) {
  const user = await User.findOneAndUpdate({
    email, deletedAt: null, passwordResetExpires: { $gt: new Date() }, passwordResetAttempts: { $lt: 5 },
  }, { $inc: { passwordResetAttempts: 1 } }).select("+passwordResetOtpHash");
  if (!user || user.passwordResetOtpHash !== hash(otp)) throw invalidCode();
  const hashedPassword = await bcrypt.hash(password, 10);
  const result = await User.updateOne({
    _id: user._id, deletedAt: null, passwordResetOtpHash: hash(otp), passwordResetExpires: { $gt: new Date() },
  }, { $set: { password: hashedPassword, passwordSetupToken: null, passwordSetupExpires: null }, $unset: {
    passwordResetOtpHash: 1, passwordResetExpires: 1, passwordResetSentAt: 1, passwordResetAttempts: 1,
  } });
  if (!result.modifiedCount) throw invalidCode();
}
