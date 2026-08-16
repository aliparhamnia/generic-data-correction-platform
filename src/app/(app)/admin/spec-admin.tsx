"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { downloadSpecJsonAction, setSpecEnabledAction, validateSpecAction } from "@/app/actions/admin";

type SpecListItem =
  | {
      valid: true;
      spec: {
        id: string;
        name: string;
        description: string;
        version: number;
        enabled: boolean;
      };
    }
  | {
      valid: false;
      spec?: { id?: string; name?: string };
      issues: { file?: string; errors: string[] };
    };

function downloadJsonFile(filename: string, json: unknown) {
  const blob = new Blob([JSON.stringify(json, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function SpecAdmin({ items }: { items: SpecListItem[] }) {
  const [rows, setRows] = useState(items);

  async function toggle(id: string, enabled: boolean) {
    const result = await setSpecEnabledAction(id, enabled);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setRows((current) =>
      current.map((item) =>
        item.valid && item.spec.id === id ? { ...item, spec: { ...item.spec, enabled } } : item,
      ),
    );
  }

  async function validate(id: string) {
    const result = await validateSpecAction(id);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(result.data.valid ? "مشخصات معتبر است" : "مشخصات نامعتبر است");
  }

  async function download(id: string) {
    const result = await downloadSpecJsonAction(id);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    downloadJsonFile(result.data.filename, result.data.json);
    toast.success("فایل مشخصات برای بررسی دانلود شد");
  }

  return (
    <div className="space-y-4">
      {rows.map((item, index) => (
        <Card key={item.valid ? item.spec.id : item.issues.file ?? index}>
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-4">
              <span>{item.valid ? item.spec.name : item.spec?.id ?? "مشخصات نامعتبر"}</span>
              {item.valid ? (
                <Badge variant={item.spec.enabled ? "default" : "secondary"}>
                  {item.spec.enabled ? "فعال" : "غیرفعال"}
                </Badge>
              ) : (
                <Badge variant="destructive">نامعتبر</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {item.valid ? (
              <>
                <p className="text-sm text-muted-foreground">{item.spec.description}</p>
                <p className="text-sm">شناسه: {item.spec.id} — نسخه {item.spec.version}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <Switch checked={item.spec.enabled} onCheckedChange={(checked) => toggle(item.spec.id, checked)} />
                  <Button variant="outline" size="sm" onClick={() => validate(item.spec.id)}>
                    اعتبارسنجی مشخصات
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => download(item.spec.id)}>
                    <Download className="h-3.5 w-3.5" />
                    دانلود JSON
                  </Button>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <ul className="list-disc ps-5 text-sm text-destructive">
                  {item.issues.errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
                {item.spec?.id ? (
                  <Button variant="outline" size="sm" onClick={() => download(item.spec!.id!)}>
                    <Download className="h-3.5 w-3.5" />
                    دانلود JSON برای بررسی
                  </Button>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
