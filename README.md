# پلتفرم اصلاح کنترل‌شده داده

سامانه داخلی Support/Operations برای اصلاح امن داده‌های دیتابیس، بدون SQL خام و بدون ویرایش دستی.

اصل اصلی: **سناریوی جدید = فقط JSON Spec، بدون کد فیچر جدید.**

## اجرای محلی

```bash
cp .env.example .env
docker compose up -d postgres
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

سپس http://localhost:3000

Postgres محلی روی پورت **5433** اجرا می‌شود تا با Postgresهای دیگر تداخل نداشته باشد.

| کاربر | ایمیل | نقش |
| --- | --- | --- |
| مشاهده‌گر | `viewer@local` | VIEWER |
| اپراتور | `operator@local` | OPERATOR |
| تصویب‌کننده | `approver@local` | APPROVER |
| مدیر | `admin@local` | ADMIN |

رمز عبور پیش‌فرض همه: `Password123!` (قابل تنظیم با `SEED_PASSWORD`)

## مستندات

- [ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [SECURITY.md](docs/SECURITY.md)
- [SPEC_GUIDE.md](docs/SPEC_GUIDE.md)
- [DEVELOPMENT.md](docs/DEVELOPMENT.md)
