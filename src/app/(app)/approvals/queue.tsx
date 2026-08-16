"use client";

import { useState } from "react";
import { toast } from "sonner";
import { DiffView } from "@/components/diff/diff-view";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { approveRequestAction, rejectRequestAction } from "@/app/actions/corrections";

type Item = {
  recordId: string;
  changedFields: Array<{ field: string; before: unknown; after: unknown }>;
};

type RequestRow = {
  id: string;
  useCaseId: string;
  useCaseVersion: number;
  reason: string | null;
  createdBy: { email: string; name: string | null };
  items: Item[];
};

export function ApprovalQueue({ requests }: { requests: RequestRow[] }) {
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  async function approve(id: string) {
    const result = await approveRequestAction(id);
    if (!result.ok) {
      toast.error(`${result.error} (شناسه: ${result.referenceId})`);
      return;
    }
    toast.success("درخواست تصویب و اجرا شد");
    window.location.reload();
  }

  async function reject(id: string) {
    const result = await rejectRequestAction(id, reason);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("درخواست رد شد");
    window.location.reload();
  }

  if (requests.length === 0) {
    return <p className="text-muted-foreground">درخواست معلقی وجود ندارد.</p>;
  }

  return (
    <div className="space-y-4">
      {requests.map((request) => (
        <Card key={request.id}>
          <CardHeader>
            <CardTitle>{request.useCaseId}</CardTitle>
            <CardDescription>
              نسخه {request.useCaseVersion} — اپراتور: {request.createdBy.name ?? request.createdBy.email}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm">دلیل: {request.reason}</p>
            <DiffView items={request.items} />
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => approve(request.id)}>تصویب و اجرا</Button>
              <Button variant="outline" onClick={() => setRejecting(request.id)}>
                رد
              </Button>
            </div>
            {rejecting === request.id ? (
              <div className="space-y-2">
                <Textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="دلیل رد" />
                <Button variant="destructive" onClick={() => reject(request.id)}>
                  تأیید رد
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
