"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { searchAuditAction } from "@/app/actions/admin";

type AuditRow = {
  id: string;
  timestamp: Date | string;
  username: string;
  useCaseId: string;
  action: string;
  targetTable: string;
  database?: string;
  targetRecordId: string;
  status: string;
  reason: string | null;
  requestId: string;
};

export function AuditSearch({ initial }: { initial: AuditRow[] }) {
  const [rows, setRows] = useState(initial);
  const [useCaseId, setUseCaseId] = useState("");
  const [targetRecordId, setTargetRecordId] = useState("");

  async function onSearch() {
    const result = await searchAuditAction({
      useCaseId: useCaseId || undefined,
      targetRecordId: targetRecordId || undefined,
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setRows(result.data);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-2">
          <Label>مورد استفاده</Label>
          <Input value={useCaseId} onChange={(event) => setUseCaseId(event.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>شناسه رکورد</Label>
          <Input value={targetRecordId} onChange={(event) => setTargetRecordId(event.target.value)} />
        </div>
        <div className="flex items-end">
          <Button onClick={onSearch}>جستجو</Button>
        </div>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>زمان</TableHead>
            <TableHead>کاربر</TableHead>
            <TableHead>مورد استفاده</TableHead>
            <TableHead>جدول</TableHead>
            <TableHead>دیتابیس</TableHead>
            <TableHead>رکورد</TableHead>
            <TableHead>وضعیت</TableHead>
            <TableHead>دلیل</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>{new Date(row.timestamp).toLocaleString("fa-IR")}</TableCell>
              <TableCell>{row.username}</TableCell>
              <TableCell>{row.useCaseId}</TableCell>
              <TableCell>{row.targetTable}</TableCell>
              <TableCell>{row.database ?? "—"}</TableCell>
              <TableCell>{row.targetRecordId}</TableCell>
              <TableCell>{row.status}</TableCell>
              <TableCell>{row.reason}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
