# امنیت

این سامانه روی داده Production اثر می‌گذارد. در تعارض بین راحتی و امنیت، امنیت انتخاب شده است.

## اصول

- Default Deny
- Allow List برای دیتابیس مقصد (کلید env)، جدول، ستون، اپراتور و فیلد قابل ویرایش
- Validation سمت سرور
- Transaction در محدودهٔ هر دیتابیس مقصد
- Audit فقط Append
- Authorization روی هر Mutation
- بررسی همزمانی
- Confirmation صریح

## چیزهایی که وجود ندارند

هیچ UI یا API برای موارد زیر وجود ندارد:

- Raw SQL
- Arbitrary UPDATE / DELETE / INSERT
- SQL Console حتی برای Admin
- ویرایش یا حذف Audit Log
- Connection string داخل Spec

کاربر، حتی Admin برنامه، نمی‌تواند SQL دلخواه اجرا کند.

## Injection

Query Builder هرگز مقدار کاربر را concatenate نمی‌کند. Identifierها با regex `^[a-zA-Z_][a-zA-Z0-9_]*$` و quoting متناسب با دیالکت (`"column"` / `` `column` `` / `[column]`) محدود می‌شوند. مقدارها فقط Bind می‌شوند: `$1` در Postgres، `?` در MySQL، `@pN` در MSSQL.

Spec هم SQL خام ندارد؛ شرط‌ها ساخت‌یافته‌اند. `databaseEnv` فقط نام کلید env است و باید در `ALLOWED_TARGET_DATABASE_ENVS` باشد. کلیدهایی مثل `AUTH_SECRET` و `DATABASE_URL` در فهرست مقصد مجاز نیستند.

## احراز هویت و دسترسی

- Auth.js با Credentials برای توسعه
- Provider OIDC وقتی `OIDC_*` ست باشد
- نقش واقعی هنگام Mutation از App DB خوانده می‌شود
- نقش‌ها: VIEWER, OPERATOR, APPROVER, ADMIN

## Session و Headerها

- Cookie امن از طریق Auth.js
- `AUTH_SECRET` فقط سمت سرور
- IP فقط اگر `TRUSTED_PROXY_COUNT > 0` از `X-Forwarded-For` استخراج شود

## Audit

جدول `AuditLog` در App DB است. فیلد `database` نام کلید env مقصد را نگه می‌دارد. کد برنامه فقط `create` دارد. Migration دسترسی UPDATE/DELETE عمومی را revoke می‌کند. در Production بهتر است نقش دیتابیس اپلیکیشن فقط `INSERT` روی این جدول داشته باشد.

## سایر کنترل‌ها

- محدودیت اندازه Server Action
- Rate limit حافظه‌ای per user
- Security headers و CSP در `next.config.ts`
- خطای کاربر عمومی است و `Reference ID` دارد؛ جزئیات در لاگ سرور است
