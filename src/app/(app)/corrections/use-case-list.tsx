"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type UseCase = {
  id: string;
  name: string;
  description: string;
  version: number;
  approvalRequired: boolean;
};

export function UseCaseList({ items }: { items: UseCase[] }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(
    () =>
      items.filter((item) =>
        `${item.name} ${item.description} ${item.id}`.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [items, query],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">اصلاح داده‌ها</h1>
        <p className="text-muted-foreground">یک مورد استفاده را انتخاب کنید. فرم‌ها از روی مشخصات JSON ساخته می‌شوند.</p>
      </div>
      <Input placeholder="جستجوی مورد استفاده..." value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="grid gap-4 md:grid-cols-2">
        {filtered.map((item) => (
          <Link key={item.id} href={`/corrections/${item.id}`}>
            <Card className="h-full transition hover:border-primary">
              <CardHeader>
                <CardTitle>{item.name}</CardTitle>
                <CardDescription>{item.description}</CardDescription>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                نسخه {item.version}
                {item.approvalRequired ? " — نیاز به تصویب" : ""}
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
