import { notFound } from "next/navigation";
import { getUseCase, listUseCaseHistory } from "@/engine/correction-service";
import { hasPermission } from "@/engine/authorization/rbac";
import { requireActor } from "@/lib/auth/session";
import { CorrectionWizard } from "@/components/correction/wizard";
import { UseCaseHistory } from "@/components/correction/history";

export default async function CorrectionUseCasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { actor } = await requireActor();
  try {
    const [useCase, history] = await Promise.all([
      getUseCase(actor, id),
      listUseCaseHistory(actor, id),
    ]);
    return (
      <div className="space-y-10">
        <CorrectionWizard useCase={useCase} />
        <UseCaseHistory
          useCaseId={id}
          initial={history}
          canRollback={hasPermission(actor.role, "correction:submit")}
        />
      </div>
    );
  } catch {
    notFound();
  }
}
