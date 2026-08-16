import type { CorrectionStatus } from "@prisma/client";
import { AppError } from "@/lib/errors";

const TRANSITIONS: Record<CorrectionStatus, CorrectionStatus[]> = {
  DRAFT: ["SEARCHED", "FAILED"],
  SEARCHED: ["EDITING", "SEARCHED", "PREVIEWED", "FAILED"],
  EDITING: ["PREVIEWED", "EDITING", "FAILED"],
  PREVIEWED: ["PENDING_APPROVAL", "EXECUTING", "EDITING", "FAILED"],
  PENDING_APPROVAL: ["APPROVED", "REJECTED", "FAILED"],
  APPROVED: ["EXECUTING", "FAILED"],
  REJECTED: [],
  EXECUTING: ["COMPLETED", "FAILED"],
  COMPLETED: [],
  FAILED: [],
};

export function canTransition(from: CorrectionStatus, to: CorrectionStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(from: CorrectionStatus, to: CorrectionStatus) {
  if (!canTransition(from, to)) {
    throw new AppError(
      "INVALID_STATE_TRANSITION",
      `گذار وضعیت از ${from} به ${to} مجاز نیست.`,
      409,
    );
  }
}

export function executableStatuses(): CorrectionStatus[] {
  return ["PREVIEWED", "APPROVED"];
}
