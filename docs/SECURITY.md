# امنیت

این سامانه روی داده Production اثر می‌گذارد. در تعارض بین راحتی و امنیت، امنیت انتخاب شده است.

## اصول

- Default Deny
- Allow List برای جدول، ستون، اپراتور و فیلد قابل ویرایش
- Validation سمت سرور
- Transaction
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

کاربر، حتی Admin برنامه، نمی‌تواند SQL دلخواه اجرا کند.

## Injection

Query Builder هرگز مقدار کاربر را concatenate نمی‌کند. Identifierها با regex `^[a-zA-Z_][a-zA-Z0-9_]*$` و quoting `"column"` محدود می‌شوند. مقدارها فقط `$1, $2, ...` هستند.

Spec هم SQL خام ندارد؛ شرط‌ها ساخت‌یافته‌اند.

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

جدول `AuditLog` در App DB است. کد برنامه فقط `create` دارد. Migration دسترسی UPDATE/DELETE عمومی را revoke می‌کند. در Production بهتر است نقش دیتابیس اپلیکیشن فقط `INSERT` روی این جدول داشته باشد.

## سایر کنترل‌ها

- محدودیت اندازه Server Action
- Rate limit حافظه‌ای per user
- Security headers و CSP در `next.config.ts`
- خطای کاربر عمومی است و `Reference ID` دارد؛ جزئیات در لاگ سرور است
