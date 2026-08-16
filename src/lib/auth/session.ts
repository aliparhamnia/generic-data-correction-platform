import { headers } from "next/headers";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/db/metadata/prisma";
import { AppError } from "@/lib/errors";
import { getEnv } from "@/lib/env";
import { extractClientIp, getOrCreateRequestId, type RequestContext } from "@/lib/request-context";
import type { Actor } from "@/engine/correction-service";
import { isRateLimited } from "@/lib/security/rate-limit";

export async function requireActor(): Promise<{ actor: Actor; ctx: RequestContext }> {
  const session = await auth();
  if (!session?.user?.id) {
    throw new AppError("UNAUTHENTICATED", "لطفاً وارد شوید.", 401);
  }
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, name: true, role: true },
  });
  if (!user) {
    throw new AppError("UNAUTHENTICATED", "لطفاً وارد شوید.", 401);
  }

  const headerList = await headers();
  const env = getEnv();
  const requestId = getOrCreateRequestId(headerList);
  const ctx: RequestContext = {
    userId: user.id,
    username: user.email,
    role: user.role,
    ipAddress: extractClientIp(headerList, env.TRUSTED_PROXY_COUNT),
    userAgent: headerList.get("user-agent") ?? undefined,
    requestId,
    sessionId: session.user.id,
  };

  const rateKey = `${user.id}:${headerList.get("x-action") ?? "default"}`;
  if (isRateLimited(rateKey, 60, 60_000)) {
    throw new AppError("RATE_LIMITED", "تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد تلاش کنید.", 429);
  }

  return {
    actor: { id: user.id, email: user.email, name: user.name, role: user.role },
    ctx,
  };
}
