import "server-only";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/server/settings";
import { OtpService, type OtpStore } from "./otp";

const prismaOtpStore: OtpStore = {
  create: (data) => prisma.otpCode.create({ data }),
  findLatest: (phone) =>
    prisma.otpCode.findFirst({ where: { phone }, orderBy: { createdAt: "desc" } }),
  countSince: (phone, since) =>
    prisma.otpCode.count({ where: { phone, createdAt: { gte: since } } }),
  incrementAttempts: async (id) => {
    await prisma.otpCode.update({ where: { id }, data: { attempts: { increment: 1 } } });
  },
  consume: async (id, at) => {
    const { count } = await prisma.otpCode.updateMany({
      where: { id, consumedAt: null },
      data: { consumedAt: at },
    });
    return count === 1;
  },
};

export async function getOtpService(): Promise<OtpService> {
  const s = await getSettings();
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return new OtpService(prismaOtpStore, {
    ttlMinutes: s.otpTtlMinutes,
    maxAttempts: s.otpMaxAttempts,
    resendSeconds: s.otpResendSeconds,
    maxPerHour: s.otpMaxPerHour,
    secret,
  });
}
