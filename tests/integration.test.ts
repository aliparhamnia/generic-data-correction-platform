import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { PrismaClient, type Role } from "@prisma/client";
import { createPostgresAdapter } from "@/db/adapters/postgres-adapter";
import {
  confirmChanges,
  previewChanges,
  requestRollback,
  searchRecords,
  type Actor,
} from "@/engine/correction-service";
import type { RequestContext } from "@/lib/request-context";

const hasDb = process.env.INTEGRATION_DB === "1";

function actor(role: Role, id: string, email: string): Actor {
  return { id, email, name: role, role };
}

function ctx(userId: string, email: string): RequestContext {
  return {
    userId,
    username: email,
    role: "OPERATOR",
    requestId: "test-request",
  };
}

describe.skipIf(!hasDb)("integration workflow", () => {
  const prisma = new PrismaClient();
  const pool = new Pool({ connectionString: process.env.TARGET_DATABASE_URL });
  let operator: Actor;

  beforeAll(async () => {
    const user = await prisma.user.findUnique({ where: { email: "operator@local" } });
    if (!user) {
      throw new Error("Seed the database before running integration tests");
    }
    operator = actor("OPERATOR", user.id, user.email);
    await pool.query(`UPDATE orders SET status = 'PENDING', payment_status = 'PAID' WHERE id = 'ord-1001'`);
  });

  afterAll(async () => {
    await prisma.$disconnect().catch(() => undefined);
    await pool.end().catch(() => undefined);
  });

  it("searches, previews, executes, and writes audit", async () => {
    const search = await searchRecords(operator, {
      useCaseId: "fix-order-status",
      filters: { id: "ord-1001" },
    });
    expect(search.total).toBeGreaterThanOrEqual(1);
    expect(search.rows[0]?.id).toBe("ord-1001");

    const preview = await previewChanges(operator, {
      requestId: search.requestId,
      useCaseId: "fix-order-status",
      recordIds: ["ord-1001"],
      proposedByRecord: { "ord-1001": { status: "PAID" } },
    });
    expect(preview.totalFieldChanges).toBeGreaterThan(0);

    const executed = await confirmChanges(operator, ctx(operator.id, operator.email), {
      requestId: search.requestId,
      reason: "Payment completed but order status was stuck on PENDING.",
    });
    expect(executed.status).toBe("COMPLETED");

    const row = await pool.query(`SELECT status FROM orders WHERE id = 'ord-1001'`);
    expect(row.rows[0].status).toBe("PAID");

    const audit = await prisma.auditLog.findFirst({
      where: { targetRecordId: "ord-1001", useCaseId: "fix-order-status" },
      orderBy: { timestamp: "desc" },
    });
    expect(audit?.status).toBe("COMPLETED");
    expect(audit?.reason).toContain("Payment completed");
  });

  it("fails on optimistic concurrency conflict", async () => {
    await pool.query(`UPDATE orders SET status = 'PENDING', payment_status = 'PAID' WHERE id = 'ord-1002'`);
    const search = await searchRecords(operator, {
      useCaseId: "fix-order-status",
      filters: { id: "ord-1002" },
    });
    await previewChanges(operator, {
      requestId: search.requestId,
      useCaseId: "fix-order-status",
      recordIds: ["ord-1002"],
      proposedByRecord: { "ord-1002": { status: "PAID" } },
    });
    await pool.query(`UPDATE orders SET status = 'CANCELLED', updated_at = NOW() WHERE id = 'ord-1002'`);
    await expect(
      confirmChanges(operator, ctx(operator.id, operator.email), {
        requestId: search.requestId,
        reason: "Trying to apply a stale preview should fail.",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("rolls back partial multi-row updates", async () => {
    const adapter = createPostgresAdapter("TARGET_DATABASE_URL");
    await expect(
      adapter.executeTransaction(async (tx) => {
        await tx.executeUpdate({
          table: "orders",
          primaryKey: "id",
          primaryKeyValue: "ord-1003",
          changes: { status: "PAID" },
          allowedUpdateFields: new Set(["status"]),
        });
        throw new Error("force rollback");
      }),
    ).rejects.toThrow("force rollback");
    const row = await pool.query(`SELECT status FROM orders WHERE id = 'ord-1003'`);
    expect(row.rows[0].status).toBe("PENDING");
  });

  it("does not execute the same request twice", async () => {
    await pool.query(`UPDATE orders SET status = 'PENDING', payment_status = 'PAID' WHERE id = 'ord-1005'`);
    const search = await searchRecords(operator, {
      useCaseId: "fix-order-status",
      filters: { id: "ord-1005" },
    });
    await previewChanges(operator, {
      requestId: search.requestId,
      useCaseId: "fix-order-status",
      recordIds: ["ord-1005"],
      proposedByRecord: { "ord-1005": { status: "FAILED" } },
    });
    await confirmChanges(operator, ctx(operator.id, operator.email), {
      requestId: search.requestId,
      reason: "Idempotency check for duplicate execute.",
    });
    await expect(
      confirmChanges(operator, ctx(operator.id, operator.email), {
        requestId: search.requestId,
        reason: "Idempotency check for duplicate execute.",
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENT_SKIP" });
  });

  it("rolls back a completed request and skips already-restored rows", async () => {
    await pool.query(`UPDATE orders SET status = 'PENDING', payment_status = 'PAID' WHERE id = 'ord-1004'`);
    const search = await searchRecords(operator, {
      useCaseId: "fix-order-status",
      filters: { id: "ord-1004" },
    });
    await previewChanges(operator, {
      requestId: search.requestId,
      useCaseId: "fix-order-status",
      recordIds: ["ord-1004"],
      proposedByRecord: { "ord-1004": { status: "PAID" } },
    });
    await confirmChanges(operator, ctx(operator.id, operator.email), {
      requestId: search.requestId,
      reason: "Order paid; status should move to PAID.",
    });
    const afterExecute = await pool.query(`SELECT status FROM orders WHERE id = 'ord-1004'`);
    expect(afterExecute.rows[0].status).toBe("PAID");

    const rolled = await requestRollback(operator, ctx(operator.id, operator.email), {
      requestId: search.requestId,
      reason: "Need to restore the previous order status.",
    });
    expect(rolled.status).toBe("ROLLED_BACK");
    const afterRollback = await pool.query(`SELECT status FROM orders WHERE id = 'ord-1004'`);
    expect(afterRollback.rows[0].status).toBe("PENDING");

    const audit = await prisma.auditLog.findFirst({
      where: { targetRecordId: "ord-1004", action: "ROLLBACK" },
      orderBy: { timestamp: "desc" },
    });
    expect(audit?.status).toBe("COMPLETED");

    await expect(
      requestRollback(operator, ctx(operator.id, operator.email), {
        requestId: search.requestId,
        reason: "Need to restore the previous order status.",
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENT_SKIP" });
  });

  it("skips rollback when the row already matches beforeData", async () => {
    await pool.query(`UPDATE orders SET status = 'PENDING', payment_status = 'PAID' WHERE id = 'ord-1003'`);
    const search = await searchRecords(operator, {
      useCaseId: "fix-order-status",
      filters: { id: "ord-1003" },
    });
    await previewChanges(operator, {
      requestId: search.requestId,
      useCaseId: "fix-order-status",
      recordIds: ["ord-1003"],
      proposedByRecord: { "ord-1003": { status: "PAID" } },
    });
    await confirmChanges(operator, ctx(operator.id, operator.email), {
      requestId: search.requestId,
      reason: "Prepare a completed request for idempotent rollback.",
    });
    await pool.query(`UPDATE orders SET status = 'PENDING', updated_at = NOW() WHERE id = 'ord-1003'`);
    const rolled = await requestRollback(operator, ctx(operator.id, operator.email), {
      requestId: search.requestId,
      reason: "Row was already restored manually before retry.",
    });
    expect(rolled.status).toBe("ROLLED_BACK");
    const row = await pool.query(`SELECT status FROM orders WHERE id = 'ord-1003'`);
    expect(row.rows[0].status).toBe("PENDING");
  });

  it("fails rollback with CONFLICT when the row matches neither after nor before", async () => {
    await pool.query(`UPDATE orders SET status = 'PENDING', payment_status = 'PAID' WHERE id = 'ord-1001'`);
    const search = await searchRecords(operator, {
      useCaseId: "fix-order-status",
      filters: { id: "ord-1001" },
    });
    await previewChanges(operator, {
      requestId: search.requestId,
      useCaseId: "fix-order-status",
      recordIds: ["ord-1001"],
      proposedByRecord: { "ord-1001": { status: "PAID" } },
    });
    await confirmChanges(operator, ctx(operator.id, operator.email), {
      requestId: search.requestId,
      reason: "Execute so we can test a concurrent rollback conflict.",
    });
    await pool.query(`UPDATE orders SET status = 'CANCELLED', updated_at = NOW() WHERE id = 'ord-1001'`);
    await expect(
      requestRollback(operator, ctx(operator.id, operator.email), {
        requestId: search.requestId,
        reason: "Someone else changed this row after execute.",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    const request = await prisma.correctionRequest.findUnique({ where: { id: search.requestId } });
    expect(request?.status).toBe("COMPLETED");
    const row = await pool.query(`SELECT status FROM orders WHERE id = 'ord-1001'`);
    expect(row.rows[0].status).toBe("CANCELLED");
  });
});
