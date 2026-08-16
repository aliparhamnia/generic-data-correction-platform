"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { setSpecEnabledAction, validateSpecAction } from "@/app/actions/admin";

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
                <div className="flex items-center gap-3">
                  <Switch checked={item.spec.enabled} onCheckedChange={(checked) => toggle(item.spec.id, checked)} />
                  <Button variant="outline" size="sm" onClick={() => validate(item.spec.id)}>
                    اعتبارسنجی مشخصات
                  </Button>
                </div>
              </>
            ) : (
              <ul className="list-disc ps-5 text-sm text-destructive">
                {item.issues.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
