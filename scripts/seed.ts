import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";

const prisma = new PrismaClient();

async function seedApp() {
  const password = process.env.SEED_PASSWORD ?? "Password123!";
  const passwordHash = await bcrypt.hash(password, 12);

  const users = [
    { email: "viewer@local", name: "مشاهده‌گر", role: "VIEWER" as const },
    { email: "operator@local", name: "اپراتور", role: "OPERATOR" as const },
    { email: "approver@local", name: "تصویب‌کننده", role: "APPROVER" as const },
    { email: "admin@local", name: "مدیر", role: "ADMIN" as const },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: { name: user.name, role: user.role, passwordHash },
      create: { ...user, passwordHash },
    });
  }
}

async function seedTarget() {
  const url = process.env.TARGET_DATABASE_URL;
  if (!url) {
    throw new Error("TARGET_DATABASE_URL is required");
  }

  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        state TEXT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL REFERENCES customers(id),
        status TEXT NOT NULL,
        payment_status TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id),
        amount NUMERIC(12,2) NOT NULL,
        status TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query("DELETE FROM payments");
    await client.query("DELETE FROM orders");
    await client.query("DELETE FROM customers");

    await client.query(`
      INSERT INTO customers (id, email, state, is_active, updated_at) VALUES
        ('cust-1', 'ali@example.com', 'ACTIVE', TRUE, NOW()),
        ('cust-2', 'sara@example.com', 'ACTIVE', FALSE, NOW()),
        ('cust-3', 'reza@example.com', 'INACTIVE', TRUE, NOW()),
        ('cust-4', 'neda@example.com', 'SUSPENDED', FALSE, NOW());
    `);

    await client.query(`
      INSERT INTO orders (id, customer_id, status, payment_status, updated_at) VALUES
        ('ord-1001', 'cust-1', 'PENDING', 'PAID', NOW()),
        ('ord-1002', 'cust-1', 'PENDING', 'PAID', NOW()),
        ('ord-1003', 'cust-2', 'PENDING', 'PAID', NOW()),
        ('ord-1004', 'cust-3', 'PAID', 'PAID', NOW()),
        ('ord-1005', 'cust-4', 'FAILED', 'FAILED', NOW());
    `);

    await client.query(`
      INSERT INTO payments (id, order_id, amount, status, updated_at) VALUES
        ('pay-1', 'ord-1001', 120000, 'SUCCESS', NOW()),
        ('pay-2', 'ord-1002', 85000, 'SUCCESS', NOW()),
        ('pay-3', 'ord-1003', 43000, 'SUCCESS', NOW()),
        ('pay-4', 'ord-1004', 99000, 'SUCCESS', NOW()),
        ('pay-5', 'ord-1005', 15000, 'FAILED', NOW());
    `);

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

async function main() {
  await seedApp();
  await seedTarget();
  console.log("Seed completed.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
