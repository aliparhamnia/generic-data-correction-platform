import { Badge } from "@/components/ui/badge";

export function DiffView({
  items,
}: {
  items: Array<{
    operationId?: string;
    databaseEnv?: string;
    targetTable?: string;
    recordId: string;
    changedFields: Array<{ field: string; before: unknown; after: unknown }>;
  }>;
}) {
  return (
    <div className="space-y-4">
      {items.map((item) => (
        <div key={`${item.operationId ?? ""}:${item.recordId}`} className="rounded-lg border p-4">
          <div className="mb-3 text-sm font-medium">
            رکورد {item.recordId}
            {item.targetTable ? ` — ${item.targetTable}` : ""}
            {item.databaseEnv ? ` (${item.databaseEnv})` : ""}
          </div>
          <div className="space-y-2">
            {item.changedFields.map((change) => (
              <div key={change.field} className="grid gap-1 rounded-md bg-muted/50 p-3 text-sm">
                <div className="font-medium">{change.field}</div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{format(change.before)}</Badge>
                  <span>←</span>
                  <Badge>{format(change.after)}</Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function format(value: unknown) {
  if (value === null || value === undefined || value === "") return "خالی";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}
