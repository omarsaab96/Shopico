import { User } from "../models/User";
import { createReferralCode } from "../utils/referrals";

// Existing accounts receive a code once, including concurrent visits from multiple devices.
export const getMyReferralCode = async (userId: string) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const user = await User.findOne({ _id: userId, deletedAt: null }).select("referralCode").lean();
    if (!user) throw { status: 404, message: "User not found" };
    if (user.referralCode) return user.referralCode;
    try {
      // The field is immutable for normal edits; this one-time assignment is conditional.
      const result = await User.collection.updateOne(
        { _id: user._id, deletedAt: null, referralCode: { $exists: false } },
        { $set: { referralCode: createReferralCode() } },
      );
      if (!result.matchedCount) continue;
    } catch (error: any) {
      if (error?.code !== 11000 || !error?.keyPattern?.referralCode) throw error;
    }
  }
  const user = await User.findOne({ _id: userId, deletedAt: null }).select("referralCode").lean();
  if (user?.referralCode) return user.referralCode;
  throw { status: 503, message: "Could not create invite code. Please retry." };
};
