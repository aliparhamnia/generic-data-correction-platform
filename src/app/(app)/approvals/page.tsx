import { requireActor } from "@/lib/auth/session";
import { listPendingApprovals } from "@/engine/correction-service";
import { ApprovalQueue } from "./queue";

export default async function ApprovalsPage() {
  const { actor } = await requireActor();
  const requests = await listPendingApprovals(actor);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">صف تصویب</h1>
        <p className="text-muted-foreground">Diff، مقادیر قبل/بعد، دلیل و اپراتور را بررسی کنید.</p>
      </div>
      <ApprovalQueue
        requests={requests.map((request) => ({
          id: request.id,
          useCaseId: request.useCaseId,
          useCaseVersion: request.useCaseVersion,
          status: request.status as "PENDING_APPROVAL" | "PENDING_ROLLBACK",
          reason: request.reason,
          rollbackReason: request.rollbackReason,
          createdBy: request.createdBy,
          items: request.items.map((item) => ({
            recordId: item.recordId,
            changedFields: item.changedFields as Array<{ field: string; before: unknown; after: unknown }>,
          })),
        }))}
      />
    </div>
  );
}
