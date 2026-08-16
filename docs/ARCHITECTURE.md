# معماری

Application به دو لایه تقسیم می‌شود:

1. **Generic Correction Engine** — بدون دانش Use Case خاص، Spec را load/validate می‌کند، فرم و query می‌سازد، Preview/Diff می‌گیرد، Update تراکنشی اجرا می‌کند و Audit می‌نویسد.
2. **Use Case Specifications** — هر سناریو فقط یک JSON در `specs/` است.

## مرزها

```
Browser → Next.js Server Actions → Authorization → Spec Engine → Runtime Validation → Database Adapter → Target DB
```

UI هرگز به دیتابیس وصل نمی‌شود. منطق کسب‌وکار در `src/engine/` است نه در کامپوننت‌ها.

## دیتابیس‌ها

| دیتابیس | فناوری | محتوا |
| --- | --- | --- |
| App / Metadata | Prisma + PostgreSQL | کاربران، نقش‌ها، CorrectionRequest، AuditLog، SpecOverride |
| Target (یک یا چند) | Adapter بر اساس `engine` | جداول سامانه‌های موجود؛ Postgres / MSSQL / MySQL |

Prisma مدل دامنه Target را هاردکد نمی‌کند. هر عملیات Spec با `databaseEnv` به یک connection string در `.env` ارجاع می‌دهد. Adapter فقط Identifierهای Allow-list شده را quote می‌کند و Valueها را Bind می‌کند.

چند دیتابیس مقصد در یک Spec مجاز است (`operations[]`). هر عملیات تراکنش جدا دارد؛ 2PC بین موتورها وجود ندارد. اگر عملیات بعدی شکست بخورد، تغییرات قبلی commit شده‌اند و در Audit مشخص می‌شود.

## Spec

`FileSystemSpecProvider` فایل‌های `specs/*.json` را می‌خواند. `DatabaseSpecProvider` برای آینده اسکلت شده است.

Spec هنگام load با Zod validate می‌شود. `databaseEnv` باید در `ALLOWED_TARGET_DATABASE_ENVS` باشد و جدول به صورت `ENV:table` در `ALLOWED_TARGETS`. ستون‌های سیستمی قابل ویرایش نیستند.

جستجو با `baseConditions` ساخت‌یافته است؛ SQL خام در Spec وجود ندارد.

## گردش کار

```
DRAFT → SEARCHED → PREVIEWED → EXECUTING → COMPLETED
PREVIEWED → PENDING_APPROVAL → APPROVED → EXECUTING → COMPLETED
PENDING_APPROVAL → REJECTED
```

Backend گذار نامعتبر را رد می‌کند. Execute فقط یک‌بار با claim اتمی وضعیت انجام می‌شود.

## Optimistic Concurrency

قبل از Update، رکورد دوباره خوانده می‌شود. اگر `beforeData` یا `updated_at` با Preview فرق کند، عملیات `CONFLICT` می‌شود و هیچ تغییری در آن دیتابیس اعمال نمی‌گردد.

## Observability

لاگ ساخت‌یافته شامل `requestId`, `userId`, `useCaseId`, `correctionRequestId`, `action`, `duration`, `status` است. Metrics و Error Tracker به صورت abstraction با پیاده‌سازی noop در MVP هستند.
