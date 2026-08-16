import { listUseCases } from "@/engine/correction-service";
import { requireActor } from "@/lib/auth/session";
import { UseCaseList } from "./use-case-list";

export default async function CorrectionsPage() {
  const { actor } = await requireActor();
  const items = await listUseCases(actor);
  return <UseCaseList items={items} />;
}
