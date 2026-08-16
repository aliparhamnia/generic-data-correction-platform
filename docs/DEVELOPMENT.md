# توسعه

## پیش‌نیاز

- Node 22+
- pnpm
- Docker (برای PostgreSQL)

## راه‌اندازی

```bash
cp .env.example .env
docker compose up -d postgres
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

## تست

```bash
pnpm test
pnpm test:e2e
```

تست‌های E2E از Chrome نصب‌شده روی سیستم استفاده می‌کنند (`channel: "chrome"`). اگر Chrome ندارید:

```bash
pnpm exec playwright install chromium
```

## ساختار مهم

```
src/engine/     منطق اصلاح، Spec، جستجو، اعتبارسنجی، workflow
src/db/         Prisma (App DB) و Adapter هدف
src/app/        صفحات App Router و Server Actions
specs/          Use Caseهای JSON
tests/          واحد، امنیت، integration
e2e/            Playwright
```

## متغیرهای محیطی

به `.env.example` مراجعه کنید. Secret را commit نکنید.

دیتابیس‌های مقصد با `ALLOWED_TARGET_DATABASE_ENVS` و `ALLOWED_TARGETS` (قالب `ENV_KEY:table`) تعریف می‌شوند. Connection string همان کلید env است که در Spec با `databaseEnv` ارجاع داده می‌شود.

برای نمونه MSSQL (`HsePlatform.hse_incidents`):

```bash
pnpm db:seed:mssql
```

سپس در برنامه Use Case «اصلاح وضعیت حادثه HSE» را باز کنید.

برای SSO، `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` را ست کنید.

## Docker کامل

```bash
docker compose up --build
```

سرویس `app` بعد از migrate/seed دستی App DB ممکن است نیاز به اجرای `pnpm db:setup` روی Postgres داشته باشد.
