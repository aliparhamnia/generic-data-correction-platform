"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function ResultGrid({
  columns,
  primaryKey,
  rows,
  selectedIds,
  onToggle,
  maxRecords,
}: {
  columns: string[];
  primaryKey: string;
  rows: Array<Record<string, unknown>>;
  selectedIds: string[];
  onToggle: (id: string, checked: boolean) => void;
  maxRecords: number;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10" />
          {columns.map((column) => (
            <TableHead key={column}>{column}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const id = String(row[primaryKey]);
          const checked = selectedIds.includes(id);
          const disableNew = !checked && selectedIds.length >= maxRecords;
          return (
            <TableRow key={id} data-state={checked ? "selected" : undefined}>
              <TableCell>
                <Checkbox
                  checked={checked}
                  disabled={disableNew}
                  onCheckedChange={(value) => onToggle(id, value === true)}
                />
              </TableCell>
              {columns.map((column) => (
                <TableCell key={column}>{formatCell(row[column])}</TableCell>
              ))}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function formatCell(value: unknown) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "بله" : "خیر";
  return String(value);
}
