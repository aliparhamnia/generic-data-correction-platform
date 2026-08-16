"use client";

import type { AllowedFilter, EditableField } from "@/engine/spec/schema";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type FieldLike = Pick<AllowedFilter, "field" | "label" | "type" | "options" | "required"> | EditableField;

export function DynamicField({
  field,
  value,
  onChange,
  disabled,
}: {
  field: FieldLike;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
}) {
  const id = field.field;
  const label = field.label ?? field.field;
  const stringValue = value == null ? "" : String(value);

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {label}
        {"required" in field && field.required ? <span className="text-destructive"> *</span> : null}
      </Label>
      {renderControl({ field, id, stringValue, value, onChange, disabled })}
    </div>
  );
}

function renderControl({
  field,
  id,
  stringValue,
  value,
  onChange,
  disabled,
}: {
  field: FieldLike;
  id: string;
  stringValue: string;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
}) {
  switch (field.type) {
    case "number":
      return (
        <Input
          id={id}
          type="number"
          disabled={disabled}
          value={stringValue}
          onChange={(event) => onChange(event.target.value === "" ? "" : Number(event.target.value))}
        />
      );
    case "boolean":
      return (
        <div className="flex items-center gap-2">
          <Checkbox
            id={id}
            disabled={disabled}
            checked={value === true || value === "true"}
            onCheckedChange={(checked) => onChange(checked === true)}
          />
          <span className="text-sm text-muted-foreground">فعال</span>
        </div>
      );
    case "date":
      return (
        <Input id={id} type="date" disabled={disabled} value={stringValue.slice(0, 10)} onChange={(event) => onChange(event.target.value)} />
      );
    case "datetime":
      return (
        <Input
          id={id}
          type="datetime-local"
          disabled={disabled}
          value={toDateTimeLocal(stringValue)}
          onChange={(event) => onChange(event.target.value)}
        />
      );
    case "textarea":
      return <Textarea id={id} disabled={disabled} value={stringValue} onChange={(event) => onChange(event.target.value)} />;
    case "select":
    case "enum":
      return (
        <Select disabled={disabled} value={stringValue} onValueChange={onChange}>
          <SelectTrigger id={id}>
            <SelectValue placeholder="انتخاب کنید" />
          </SelectTrigger>
          <SelectContent>
            {(field.options ?? []).map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    default:
      return <Input id={id} disabled={disabled} value={stringValue} onChange={(event) => onChange(event.target.value)} />;
  }
}

function toDateTimeLocal(value: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toISOString().slice(0, 16);
}
