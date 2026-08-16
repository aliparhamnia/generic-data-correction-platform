# راهنمای مشخصات Use Case

برای افزودن یک سناریوی اصلاح داده، **کد جدید ننویسید**. یک فایل JSON در `specs/` بسازید.

هر Spec یک یا چند **عملیات مستقل** دارد. هر عملیات دیتابیس مقصد را با کلید env و موتور (`postgres` / `mssql` / `mysql`) مشخص می‌کند. Connection string فقط در `.env` است؛ در Spec فقط نام کلید می‌آید.

## حداقل فیلدها

```json
{
  "id": "fix-example",
  "name": "عنوان فارسی",
  "description": "توضیح کوتاه",
  "version": 1,
  "enabled": true,
  "operations": [
    {
      "id": "order-status",
      "databaseEnv": "TARGET_DATABASE_URL",
      "engine": "postgres",
      "target": {
        "table": "orders",
        "primaryKey": "id",
        "concurrencyField": "updated_at"
      },
      "search": {
        "type": "query",
        "allowedFilters": [
          { "field": "id", "label": "شناسه", "type": "string", "operator": "equals" }
        ],
        "baseConditions": [
          { "field": "status", "operator": "equals", "value": "PENDING" }
        ],
        "select": ["id", "status", "updated_at"],
        "defaultLimit": 50,
        "maxLimit": 100
      },
      "selection": { "mode": "multiple", "maxRecords": 50 },
      "editableFields": [
        {
          "field": "status",
          "label": "وضعیت",
          "type": "select",
          "required": true,
          "options": ["PENDING", "PAID"]
        }
      ],
      "validation": [{ "type": "required", "field": "status" }],
      "update": { "strategy": "update-by-primary-key" }
    }
  ],
  "approval": { "required": false },
  "audit": { "reasonRequired": true }
}
```

پس از ذخیره فایل، Use Case در صفحه «اصلاح داده‌ها» ظاهر می‌شود: فرم جستجو، جدول نتایج، فیلدهای ویرایش و Validation همگی از همین Spec ساخته می‌شوند. اگر چند عملیات باشد، هر کدام جستجو و ویرایش جدا دارد و تأیید نهایی همه را با هم اجرا می‌کند.

`databaseEnv` باید در `ALLOWED_TARGET_DATABASE_ENVS` باشد. جدول باید به صورت `ENV:table` در `ALLOWED_TARGETS` آمده باشد. ستون‌هایی مثل `id`, `created_at`, `tenant_id` حتی اگر در Spec بیایند قابل ویرایش نیستند.

کلیدهایی مثل `AUTH_SECRET` و `DATABASE_URL` هرگز دیتابیس مقصد نیستند.

## مثال‌های موجود

- [`specs/fix-order-status.json`](../specs/fix-order-status.json)
- [`specs/fix-customer-account-state.json`](../specs/fix-customer-account-state.json)
- [`specs/fix-hse-incident-status.json`](../specs/fix-hse-incident-status.json) — نمونه MSSQL روی جدول `hse_incidents`

مثال دوم نشان می‌دهد برای سناریوی جدید فقط Spec عوض شده است؛ فرم دوم کد جدا ندارد. برای MSSQL بعد از تنظیم `TARGET_HSE_URL` در `.env`، `pnpm db:seed:mssql` را اجرا کنید.

## نسخه‌گذاری

وقتی Spec را تغییر می‌دهید `version` را افزایش دهید. درخواست‌های قبلی همان نسخه‌ای را که با آن ساخته شده‌اند نگه می‌دارند.

فعال/غیرفعال کردن از Admin بدون دستکاری فایل، در جدول `SpecOverride` ذخیره می‌شود.

## JSON Schema

طرح رسمی در [`src/engine/spec/json-schema.json`](../src/engine/spec/json-schema.json) و Zod در [`src/engine/spec/schema.ts`](../src/engine/spec/schema.ts) است.
