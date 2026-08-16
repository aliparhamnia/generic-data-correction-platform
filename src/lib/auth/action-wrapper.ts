import { AppError, fail, type ActionResult } from "@/lib/errors";
import { errorTracker } from "@/lib/logging/error-tracker";
import { logger } from "@/lib/logging/logger";

export async function runAction<T>(
  requestId: string,
  fn: () => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (error) {
    if (error instanceof AppError) {
      return fail(error.message, requestId, error.code);
    }
    errorTracker.capture(error, { requestId });
    logger.error({ requestId, error: error instanceof Error ? error.message : String(error) }, "unhandled action error");
    return fail("عملیات انجام نشد.", requestId);
  }
}
