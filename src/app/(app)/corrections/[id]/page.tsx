import { notFound } from "next/navigation";
import { getUseCase } from "@/engine/correction-service";
import { requireActor } from "@/lib/auth/session";
import { CorrectionWizard } from "@/components/correction/wizard";

export default async function CorrectionUseCasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { actor } = await requireActor();
  try {
    const useCase = await getUseCase(actor, id);
    return <CorrectionWizard useCase={useCase} />;
  } catch {
    notFound();
  }
}
