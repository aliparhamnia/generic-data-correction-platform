export interface RequestContext {
  userId: string;
  username: string;
  role: string;
  ipAddress?: string;
  userAgent?: string;
  requestId: string;
  sessionId?: string;
}

function parseForwardedFor(header: string | null, trustedProxyCount: number): string | undefined {
  if (!header || trustedProxyCount <= 0) {
    return undefined;
  }
  const parts = header
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return undefined;
  }
  const index = Math.max(0, parts.length - trustedProxyCount);
  return parts[index];
}

export function extractClientIp(headers: Headers, trustedProxyCount: number): string | undefined {
  return parseForwardedFor(headers.get("x-forwarded-for"), trustedProxyCount);
}

export function getOrCreateRequestId(headers: Headers): string {
  return headers.get("x-request-id") ?? crypto.randomUUID();
}
