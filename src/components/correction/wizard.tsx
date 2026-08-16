"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import type { AllowedFilter, EditableField } from "@/engine/spec/schema";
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

type UseCaseView = {
  id: string;
  name: string;
  description: string;
  version: number;
  search: { allowedFilters: AllowedFilter[]; select: string[] };
  selection: { mode: "single" | "multiple"; maxRecords: number };
  editableFields: EditableField[];
  approval: { required: boolean };
  audit: { reasonRequired: boolean };
  target: { table: string; primaryKey: string };
};

const STEPS = ["یافتن رکوردها", "ویرایش داده", "بازبینی تغییرات", "تأیید / تصویب", "نتیجه"];

export function CorrectionWizard({ useCase }: { useCase: UseCaseView }) {
  const [step, setStep] = useState(0);
  const [filters, setFilters] = useState<Record<string, unknown>>({});
  const [requestId, setRequestId] = useState<string | null>(null);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [total, setTotal] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<string, unknown>>({});
  const [preview, setPreview] = useState<{
    selectedRecords: number;
    recordsWithChanges: number;
    totalFieldChanges: number;
    approvalRequired: boolean;
    items: Array<{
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

  const primaryKey = useCase.target.primaryKey;

  const initialEdits = useMemo(() => {
    const first = rows.find((row) => selectedIds.includes(String(row[primaryKey])));
    const next: Record<string, unknown> = {};
    for (const field of useCase.editableFields) {
      next[field.field] = first?.[field.field] ?? "";
    }
    return next;
  }, [rows, selectedIds, useCase.editableFields, primaryKey]);

  async function onSearch() {
    setPending(true);
    const response = await searchRecordsAction({ useCaseId: useCase.id, filters });
    setPending(false);
    if (!response.ok) {
      toast.error(`${response.error} (شناسه: ${response.referenceId})`);
      return;
    }
    setRequestId(response.data.requestId);
    setRows(response.data.rows);
    setTotal(response.data.total);
    setSelectedIds([]);
    setStep(1);
  }

  function toggle(id: string, checked: boolean) {
    setSelectedIds((current) => {
      if (!checked) return current.filter((item) => item !== id);
      if (useCase.selection.mode === "single") return [id];
      if (current.length >= useCase.selection.maxRecords) return current;
      return [...current, id];
    });
  }

  async function onPreview() {
    if (!requestId) return;
    const proposedByRecord: Record<string, Record<string, unknown>> = {};
    for (const id of selectedIds) {
      proposedByRecord[id] = { ...initialEdits, ...edits };
    }
    setPending(true);
    const response = await previewChangesAction({
      requestId,
      useCaseId: useCase.id,
      recordIds: selectedIds,
      proposedByRecord,
    });
    setPending(false);
    if (!response.ok) {
      toast.error(`${response.error} (شناسه: ${response.referenceId})`);
      return;
    }
    setPreview(response.data);
    setStep(2);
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
    setStep(4);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{useCase.name}</h1>
        <p className="mt-1 text-muted-foreground">{useCase.description}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge variant="secondary">نسخه {useCase.version}</Badge>
          <Badge variant="outline">{useCase.target.table}</Badge>
          {useCase.approval.required ? <Badge>نیاز به تصویب</Badge> : <Badge variant="secondary">اعمال مستقیم</Badge>}
        </div>
      </div>

      <ol className="grid grid-cols-2 gap-2 text-sm md:grid-cols-5">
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
        <Card>
          <CardHeader>
            <CardTitle>یافتن رکوردهای مشکل‌دار</CardTitle>
            <CardDescription>فقط فیلترهای مجاز این مورد استفاده نمایش داده می‌شوند.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {useCase.search.allowedFilters.map((field) => (
              <DynamicField
                key={field.field}
                field={field}
                value={filters[field.field]}
                onChange={(value) => setFilters((current) => ({ ...current, [field.field]: value }))}
              />
            ))}
            <Button onClick={onSearch} disabled={pending}>
              جستجو
            </Button>
          </CardContent>
        </Card>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>نتایج</CardTitle>
              <CardDescription>
                {total} رکورد پیدا شد. حداکثر انتخاب: {useCase.selection.maxRecords}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ResultGrid
                columns={useCase.search.select}
                primaryKey={primaryKey}
                rows={rows}
                selectedIds={selectedIds}
                onToggle={toggle}
                maxRecords={useCase.selection.maxRecords}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>ویرایش فیلدهای مجاز</CardTitle>
              <CardDescription>فقط ستون‌های تعریف‌شده در مشخصات قابل تغییر هستند. کلید اصلی فقط خواندنی است.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="text-sm text-muted-foreground">رکوردهای انتخاب‌شده: {selectedIds.join("، ") || "—"}</div>
              {useCase.editableFields.map((field) => (
                <DynamicField
                  key={field.field}
                  field={field}
                  value={edits[field.field] ?? initialEdits[field.field]}
                  onChange={(value) => setEdits((current) => ({ ...current, [field.field]: value }))}
                />
              ))}
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setStep(0)}>
                  بازگشت
                </Button>
                <Button onClick={onPreview} disabled={pending || selectedIds.length === 0}>
                  پیش‌نمایش تغییرات
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {step === 2 && preview && (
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
              <Button variant="outline" onClick={() => setStep(1)}>
                بازگشت
              </Button>
              <Button onClick={() => setStep(3)}>ادامه به تأیید</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 3 && preview && (
        <Card>
          <CardHeader>
            <CardTitle>تأیید نهایی</CardTitle>
            <CardDescription>هنوز هیچ تغییری در دیتابیس اعمال نشده است.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p>
              شما در حال تغییر {preview.recordsWithChanges} رکورد هستید. این عملیات قابل بازگشت خودکار نیست.
            </p>
            <div className="space-y-2">
              <Label htmlFor="reason">دلیل</Label>
              <Textarea id="reason" value={reason} onChange={(event) => setReason(event.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep(2)}>
                بازگشت
              </Button>
              <Button onClick={() => setConfirmOpen(true)} disabled={reason.trim().length < 8}>
                {preview.approvalRequired ? "ارسال برای تصویب" : "اعمال تغییرات"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 4 && (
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
