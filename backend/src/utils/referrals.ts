import { randomBytes } from "crypto";

export const createReferralCode = () => randomBytes(6).toString("hex").toUpperCase();
export const normalizeReferralCode = (value: string) => value.trim().toUpperCase();
export const REFERRAL_CODE_PATTERN = /^[A-F0-9]{12}$/;
