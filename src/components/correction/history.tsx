"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { DiffView } from "@/components/diff/diff-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { listUseCaseHistoryAction, requestRollbackAction } from "@/app/actions/corrections";
import type { UseCaseHistoryItem } from "@/engine/correction-service";

const STATUS_LABEL: Record<UseCaseHistoryItem["status"], string> = {
  COMPLETED: "اجرا شده",
  PENDING_ROLLBACK: "در انتظار تصویب بازگرداندن",
  ROLLING_BACK: "در حال بازگرداندن",
  ROLLED_BACK: "بازگردانده شده",
};

export function UseCaseHistory({
  useCaseId,
  initial,
  canRollback,
}: {
  useCaseId: string;
  initial: UseCaseHistoryItem[];
  canRollback: boolean;
}) {
  const [items, setItems] = useState(initial);
  const [pending, setPending] = useState(false);
  const [target, setTarget] = useState<UseCaseHistoryItem | null>(null);
  const [reason, setReason] = useState("");

  const reload = useCallback(async () => {
    const result = await listUseCaseHistoryAction(useCaseId);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setItems(result.data);
  }, [useCaseId]);

  useEffect(() => {
    function onFocus() {
      void reload();
    }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reload]);

  async function submitRollback() {
    if (!target) {
      return;
    }
    setPending(true);
    const result = await requestRollbackAction({ requestId: target.id, reason });
    setPending(false);
    if (!result.ok) {
      toast.error(`${result.error} (شناسه: ${result.referenceId})`);
      return;
    }
    toast.success(
      result.data.status === "PENDING_ROLLBACK"
        ? "بازگرداندن برای تصویب ارسال شد."
        : "اجرا بازگردانده شد.",
    );
    setTarget(null);
    setReason("");
    await reload();
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold">تاریخچه اجراها</h2>
          <p className="text-sm text-muted-foreground">
            اجراهای موفق همین فرم. بازگرداندن، همه رکوردهای همان اجرا را به مقدار قبل برمی‌گرداند.
          </p>
        </div>
        <Button variant="outline" onClick={() => void reload()}>
          به‌روزرسانی
        </Button>
      </div>

      {items.length === 0 ? (
        <p className="text-muted-foreground">هنوز اجرای موفقی برای این فرم ثبت نشده است.</p>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <Card key={item.id}>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
                <div className="space-y-1">
                  <CardTitle className="text-base">
                    {formatDate(item.executedAt ?? item.createdAt)}
                  </CardTitle>
                  <CardDescription>
                    اپراتور: {item.createdBy.name ?? item.createdBy.email} — {item.items.length} رکورد
                  </CardDescription>
                </div>
                <Badge variant={statusVariant(item.status)}>{STATUS_LABEL[item.status]}</Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm">دلیل اجرا: {item.reason ?? "—"}</p>
                {item.rollbackReason ? (
                  <p className="text-sm">دلیل بازگرداندن: {item.rollbackReason}</p>
                ) : null}
                {item.rolledBackBy ? (
                  <p className="text-sm text-muted-foreground">
                    بازگرداننده: {item.rolledBackBy.name ?? item.rolledBackBy.email}
                    {item.rolledBackAt ? ` — ${formatDate(item.rolledBackAt)}` : ""}
                  </p>
                ) : null}
                {item.error ? <p className="text-sm text-destructive">{item.error}</p> : null}
                <DiffView items={item.items} />
                {canRollback && item.status === "COMPLETED" ? (
                  <Button
                    variant="destructive"
                    onClick={() => {
                      setTarget(item);
                      setReason("");
                    }}
                  >
                    بازگرداندن
                  </Button>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>بازگرداندن کل اجرا</DialogTitle>
            <DialogDescription>
              {target?.items.length ?? 0} رکورد این اجرا به مقدار قبل از اصلاح برمی‌گردند.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="rollback-reason">دلیل</Label>
            <Textarea
              id="rollback-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="حداقل ۸ نویسه"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)}>
              انصراف
            </Button>
            <Button
              variant="destructive"
              disabled={pending || reason.trim().length < 8}
              onClick={() => void submitRollback()}
            >
              تأیید بازگرداندن
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("fa-IR");
}

function statusVariant(status: UseCaseHistoryItem["status"]) {
  if (status === "COMPLETED") return "default" as const;
  if (status === "ROLLED_BACK") return "secondary" as const;
  if (status === "PENDING_ROLLBACK") return "outline" as const;
  return "outline" as const;
}
