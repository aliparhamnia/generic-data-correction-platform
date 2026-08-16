# معماری

Application به دو لایه تقسیم می‌شود:

1. **Generic Correction Engine** — بدون دانش Use Case خاص، Spec را load/validate می‌کند، فرم و query می‌سازد، Preview/Diff می‌گیرد، Update تراکنشی اجرا می‌کند و Audit می‌نویسد.
2. **Use Case Specifications** — هر سناریو فقط یک JSON در `specs/` است.

## مرزها

```
Browser → Next.js Server Actions → Authorization → Spec Engine → Runtime Validation → Database Adapter → Target DB
```

UI هرگز به دیتابیس وصل نمی‌شود. منطق کسب‌وکار در `src/engine/` است نه در کامپوننت‌ها.

## دو دیتابیس

| دیتابیس | فناوری | محتوا |
| --- | --- | --- |
| App / Metadata | Prisma + PostgreSQL | کاربران، نقش‌ها، CorrectionRequest، AuditLog، SpecOverride |
| Target | `pg` + DatabaseAdapter | جداول سامانه‌های موجود (`orders`, `customers`, `payments`, ...) |

Prisma مدل دامنه Target را هاردکد نمی‌کند. Adapter فقط Identifierهای Allow-list شده را quote می‌کند و Valueها را Bind می‌کند.

## Spec

`FileSystemSpecProvider` فایل‌های `specs/*.json` را می‌خواند. `DatabaseSpecProvider` برای آینده اسکلت شده است.

Spec هنگام load با Zod validate می‌شود. جدول هدف باید در `ALLOWED_TARGET_TABLES` باشد. ستون‌های سیستمی قابل ویرایش نیستند.

جستجو با `baseConditions` ساخت‌یافته است؛ SQL خام در Spec وجود ندارد.

## گردش کار

```
DRAFT → SEARCHED → PREVIEWED → EXECUTING → COMPLETED
PREVIEWED → PENDING_APPROVAL → APPROVED → EXECUTING → COMPLETED
PENDING_APPROVAL → REJECTED
```

Backend گذار نامعتبر را رد می‌کند. Execute فقط یک‌بار با claim اتمی وضعیت انجام می‌شود.

## Optimistic Concurrency

قبل از Update، رکورد دوباره خوانده می‌شود. اگر `beforeData` یا `updated_at` با Preview فرق کند، عملیات `CONFLICT` می‌شود و هیچ تغییری اعمال نمی‌گردد.

## Observability

لاگ ساخت‌یافته شامل `requestId`, `userId`, `useCaseId`, `correctionRequestId`, `action`, `duration`, `status` است. Metrics و Error Tracker به صورت abstraction با پیاده‌سازی noop در MVP هستند.
