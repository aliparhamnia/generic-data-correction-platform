"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { AllowedFilter, EditableField, Engine } from "@/engine/spec/schema";
import { DynamicField } from "@/components/forms/dynamic-field";
import { ResultGrid } from "@/components/tables/result-grid";
import { DiffView } from "@/components/diff/diff-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  confirmChangesAction,
  previewChangesAction,
  searchRecordsAction,
} from "@/app/actions/corrections";

type OperationView = {
  id: string;
  engine: Engine;
  databaseEnv: string;
  search: { allowedFilters: AllowedFilter[]; select: string[] };
  selection: { mode: "single" | "multiple"; maxRecords: number };
  editableFields: EditableField[];
  target: { table: string; primaryKey: string };
};

type UseCaseView = {
  id: string;
  name: string;
  description: string;
  version: number;
  approval: { required: boolean };
  audit: { reasonRequired: boolean };
  operations: OperationView[];
};

type OperationState = {
  filters: Record<string, unknown>;
  rows: Array<Record<string, unknown>>;
  total: number;
  selectedIds: string[];
  edits: Record<string, unknown>;
  searched: boolean;
};

const STEPS = ["جستجو و ویرایش", "بازبینی تغییرات", "تأیید / تصویب", "نتیجه"];

function emptyOperationState(): OperationState {
  return { filters: {}, rows: [], total: 0, selectedIds: [], edits: {}, searched: false };
}

export function CorrectionWizard({ useCase }: { useCase: UseCaseView }) {
  const [step, setStep] = useState(0);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [activeOp, setActiveOp] = useState(useCase.operations[0]?.id ?? "");
  const [opState, setOpState] = useState<Record<string, OperationState>>(() =>
    Object.fromEntries(useCase.operations.map((operation) => [operation.id, emptyOperationState()])),
  );
  const [preview, setPreview] = useState<{
    selectedRecords: number;
    recordsWithChanges: number;
    totalFieldChanges: number;
    approvalRequired: boolean;
    items: Array<{
      operationId?: string;
      databaseEnv?: string;
      targetTable?: string;
      recordId: string;
      beforeData: Record<string, unknown>;
      afterData: Record<string, unknown>;
      changedFields: Array<{ field: string; before: unknown; after: unknown }>;
    }>;
  } | null>(null);
  const [reason, setReason] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const currentOperation = useCase.operations.find((operation) => operation.id === activeOp) ?? useCase.operations[0];
  const currentState = opState[currentOperation.id] ?? emptyOperationState();
  const primaryKey = currentOperation.target.primaryKey;
  const multi = useCase.operations.length > 1;

  const initialEdits = useMemo(() => {
    const first = currentState.rows.find((row) =>
      currentState.selectedIds.includes(String(row[primaryKey])),
    );
    const next: Record<string, unknown> = {};
    for (const field of currentOperation.editableFields) {
      next[field.field] = first?.[field.field] ?? "";
    }
    return next;
  }, [currentState.rows, currentState.selectedIds, currentOperation.editableFields, primaryKey]);

  const hasAnySelection = useCase.operations.some(
    (operation) => (opState[operation.id]?.selectedIds.length ?? 0) > 0,
  );

  function updateOperation(id: string, patch: Partial<OperationState>) {
    setOpState((current) => ({
      ...current,
      [id]: { ...(current[id] ?? emptyOperationState()), ...patch },
    }));
  }

  async function onSearch() {
    setPending(true);
    const response = await searchRecordsAction({
      useCaseId: useCase.id,
      operationId: currentOperation.id,
      filters: currentState.filters,
      requestId: requestId ?? undefined,
    });
    setPending(false);
    if (!response.ok) {
      toast.error(`${response.error} (شناسه: ${response.referenceId})`);
      return;
    }
    setRequestId(response.data.requestId);
    updateOperation(currentOperation.id, {
      rows: response.data.rows,
      total: response.data.total,
      selectedIds: [],
      edits: {},
      searched: true,
    });
  }

  function toggle(id: string, checked: boolean) {
    const selected = currentState.selectedIds;
    let next = selected;
    if (!checked) {
      next = selected.filter((item) => item !== id);
    } else if (currentOperation.selection.mode === "single") {
      next = [id];
    } else if (selected.length < currentOperation.selection.maxRecords) {
      next = [...selected, id];
    }
    updateOperation(currentOperation.id, { selectedIds: next });
  }

  async function onPreview() {
    if (!requestId) return;
    const operations: Record<
      string,
      { recordIds: string[]; proposedByRecord: Record<string, Record<string, unknown>> }
    > = {};
    for (const operation of useCase.operations) {
      const state = opState[operation.id];
      if (!state || state.selectedIds.length === 0) {
        continue;
      }
      const first = state.rows.find((row) => state.selectedIds.includes(String(row[operation.target.primaryKey])));
      const baseline: Record<string, unknown> = {};
      for (const field of operation.editableFields) {
        baseline[field.field] = first?.[field.field] ?? "";
      }
      const proposedByRecord: Record<string, Record<string, unknown>> = {};
      for (const id of state.selectedIds) {
        proposedByRecord[id] = { ...baseline, ...state.edits };
      }
      operations[operation.id] = { recordIds: state.selectedIds, proposedByRecord };
    }
    setPending(true);
    const response = await previewChangesAction({
      requestId,
      useCaseId: useCase.id,
      operations,
    });
    setPending(false);
    if (!response.ok) {
      toast.error(`${response.error} (شناسه: ${response.referenceId})`);
      return;
    }
    setPreview(response.data);
    setStep(1);
  }

  async function onConfirm() {
    if (!requestId) return;
    setPending(true);
    const response = await confirmChangesAction({ requestId, reason });
    setPending(false);
    setConfirmOpen(false);
    if (!response.ok) {
      toast.error(`${response.error} (شناسه: ${response.referenceId})`);
      return;
    }
    setResult(response.data.status);
    setStep(3);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{useCase.name}</h1>
        <p className="mt-1 text-muted-foreground">{useCase.description}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge variant="secondary">نسخه {useCase.version}</Badge>
          {useCase.operations.map((operation) => (
            <Badge key={operation.id} variant="outline">
              {operation.target.table} ({operation.engine})
            </Badge>
          ))}
          {useCase.approval.required ? <Badge>نیاز به تصویب</Badge> : <Badge variant="secondary">اعمال مستقیم</Badge>}
        </div>
      </div>

      <ol className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
        {STEPS.map((label, index) => (
          <li
            key={label}
            className={`rounded-md border px-3 py-2 ${index === step ? "border-primary bg-primary/5 font-medium" : "text-muted-foreground"}`}
          >
            مرحله {index + 1}: {label}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="space-y-4">
          {multi ? (
            <div className="flex flex-wrap gap-2">
              {useCase.operations.map((operation) => (
                <Button
                  key={operation.id}
                  type="button"
                  variant={operation.id === currentOperation.id ? "default" : "outline"}
                  onClick={() => setActiveOp(operation.id)}
                >
                  {operation.target.table}
                </Button>
              ))}
            </div>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>یافتن رکوردهای مشکل‌دار</CardTitle>
              <CardDescription>
                {currentOperation.target.table} — {currentOperation.databaseEnv}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {currentOperation.search.allowedFilters.map((field) => (
                <DynamicField
                  key={field.field}
                  field={field}
                  value={currentState.filters[field.field]}
                  onChange={(value) =>
                    updateOperation(currentOperation.id, {
                      filters: { ...currentState.filters, [field.field]: value },
                    })
                  }
                />
              ))}
              <Button onClick={onSearch} disabled={pending}>
                جستجو
              </Button>
            </CardContent>
          </Card>
          {currentState.searched ? (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>نتایج</CardTitle>
                  <CardDescription>
                    {currentState.total} رکورد پیدا شد. حداکثر انتخاب: {currentOperation.selection.maxRecords}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ResultGrid
                    columns={currentOperation.search.select}
                    primaryKey={primaryKey}
                    rows={currentState.rows}
                    selectedIds={currentState.selectedIds}
                    onToggle={toggle}
                    maxRecords={currentOperation.selection.maxRecords}
                  />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>ویرایش فیلدهای مجاز</CardTitle>
                  <CardDescription>
                    فقط ستون‌های تعریف‌شده در مشخصات قابل تغییر هستند. کلید اصلی فقط خواندنی است.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="text-sm text-muted-foreground">
                    رکوردهای انتخاب‌شده: {currentState.selectedIds.join("، ") || "—"}
                  </div>
                  {currentOperation.editableFields.map((field) => (
                    <DynamicField
                      key={field.field}
                      field={field}
                      value={currentState.edits[field.field] ?? initialEdits[field.field]}
                      onChange={(value) =>
                        updateOperation(currentOperation.id, {
                          edits: { ...currentState.edits, [field.field]: value },
                        })
                      }
                    />
                  ))}
                  <Button onClick={onPreview} disabled={pending || !hasAnySelection}>
                    پیش‌نمایش تغییرات
                  </Button>
                </CardContent>
              </Card>
            </>
          ) : null}
        </div>
      )}

      {step === 1 && preview && (
        <Card>
          <CardHeader>
            <CardTitle>بازبینی تغییرات</CardTitle>
            <CardDescription>
              رکوردهای انتخاب‌شده: {preview.selectedRecords} — رکوردهای دارای تغییر: {preview.recordsWithChanges} — مجموع تغییرات فیلد: {preview.totalFieldChanges}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <DiffView items={preview.items} />
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep(0)}>
                بازگشت
              </Button>
              <Button onClick={() => setStep(2)}>ادامه به تأیید</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && preview && (
        <Card>
          <CardHeader>
            <CardTitle>تأیید نهایی</CardTitle>
            <CardDescription>هنوز هیچ تغییری در دیتابیس اعمال نشده است.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p>شما در حال تغییر {preview.recordsWithChanges} رکورد هستید. این عملیات قابل بازگشت خودکار نیست.</p>
            <div className="space-y-2">
              <Label htmlFor="reason">دلیل</Label>
              <Textarea id="reason" value={reason} onChange={(event) => setReason(event.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep(1)}>
                بازگشت
              </Button>
              <Button onClick={() => setConfirmOpen(true)} disabled={reason.trim().length < 8}>
                {preview.approvalRequired ? "ارسال برای تصویب" : "اعمال تغییرات"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle>نتیجه</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {result === "COMPLETED" ? (
              <p>تغییرات با موفقیت اعمال شد.</p>
            ) : result === "PENDING_APPROVAL" ? (
              <p>درخواست برای تصویب ارسال شد و تا تأیید Approver اعمال نمی‌شود.</p>
            ) : (
              <p>وضعیت: {result}</p>
            )}
            {requestId ? <p className="text-sm text-muted-foreground">شناسه درخواست: {requestId}</p> : null}
          </CardContent>
        </Card>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>تأیید عملیات خطرناک</AlertDialogTitle>
            <AlertDialogDescription>
              {preview?.recordsWithChanges} رکورد تغییر می‌کنند. آیا مطمئن هستید؟
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction onClick={onConfirm} disabled={pending}>
              تأیید
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
