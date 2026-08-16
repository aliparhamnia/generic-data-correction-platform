process.env.DATABASE_URL ||= "postgresql://gdcp:gdcp@localhost:5433/app";
process.env.TARGET_DATABASE_URL ||= "postgresql://gdcp:gdcp@localhost:5433/target";
process.env.AUTH_SECRET ||= "test-secret-test-secret-32chars";
process.env.ALLOWED_TARGET_DATABASE_ENVS ||= "TARGET_DATABASE_URL";
process.env.ALLOWED_TARGETS ||=
  "TARGET_DATABASE_URL:orders,TARGET_DATABASE_URL:customers,TARGET_DATABASE_URL:payments";
process.env.TRUSTED_PROXY_COUNT ||= "0";

try {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient();
  await prisma.$queryRaw`SELECT 1`;
  const operator = await prisma.user.findUnique({ where: { email: "operator@local" } });
  await prisma.$disconnect();
  process.env.INTEGRATION_DB = operator ? "1" : "0";
} catch {
  process.env.INTEGRATION_DB = "0";
}

export {};
