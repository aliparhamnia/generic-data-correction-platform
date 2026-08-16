import path from "path";
import { getEnv, getAllowedTargetTables } from "@/lib/env";
import { FileSystemSpecProvider } from "./filesystem-provider";
import { correctionSpecSchema, type CorrectionSpec } from "./schema";
import { AppError } from "@/lib/errors";
import { prisma } from "@/db/metadata/prisma";
import { isImmutableColumn } from "@/lib/security/identifiers";

function specsDir() {
  return getEnv().SPECS_DIR || path.join(process.cwd(), "specs");
}

export function getSpecProvider() {
  return new FileSystemSpecProvider(specsDir());
}

export async function listSpecs() {
  const provider = getSpecProvider();
  const loaded = await provider.list();
  const overrides = await prisma.specOverride.findMany();
  const overrideMap = new Map(overrides.map((item) => [item.useCaseId, item.enabled]));

  return loaded.map((item) => {
    if (!item.valid) {
      return item;
    }
    const enabled = overrideMap.has(item.spec.id)
      ? Boolean(overrideMap.get(item.spec.id))
      : item.spec.enabled;
    return { ...item, spec: { ...item.spec, enabled } };
  });
}

export async function getEnabledSpec(id: string): Promise<CorrectionSpec> {
  const spec = await getSpecById(id);
  if (!spec.enabled) {
    throw new AppError("SPEC_DISABLED", "این مورد استفاده غیرفعال است.", 403);
  }
  return spec;
}

export async function getSpecById(id: string): Promise<CorrectionSpec> {
  const provider = getSpecProvider();
  const loaded = await provider.getById(id);
  if (!loaded) {
    throw new AppError("SPEC_NOT_FOUND", "مورد استفاده پیدا نشد.", 404);
  }
  if (!loaded.valid) {
    throw new AppError("SPEC_INVALID", "مشخصات این مورد استفاده نامعتبر است و قابل اجرا نیست.", 400);
  }

  const override = await prisma.specOverride.findUnique({ where: { useCaseId: id } });
  const spec = {
    ...loaded.spec,
    enabled: override ? override.enabled : loaded.spec.enabled,
  };
  assertSpecSafety(spec);
  return spec;
}

export function assertSpecSafety(spec: CorrectionSpec) {
  const allowedTables = getAllowedTargetTables();
  if (!allowedTables.has(spec.target.table)) {
    throw new AppError("TABLE_NOT_ALLOWED", "جدول هدف در فهرست مجاز نیست.", 403);
  }

  const allowedColumns = new Set([
    spec.target.primaryKey,
    spec.target.concurrencyField,
    ...spec.search.select,
    ...spec.search.allowedFilters.map((filter) => filter.field),
    ...spec.search.baseConditions.map((condition) => condition.field),
    ...spec.editableFields.map((field) => field.field),
  ]);

  for (const column of allowedColumns) {
    if (!column) continue;
  }

  for (const field of spec.editableFields) {
    if (isImmutableColumn(field.field) || field.field === spec.target.primaryKey) {
      throw new AppError("IMMUTABLE_FIELD", `ستون ${field.field} قابل ویرایش نیست.`, 400);
    }
    if (!spec.search.select.includes(field.field)) {
      throw new AppError("EDITABLE_NOT_SELECTED", "فیلد قابل ویرایش باید در select باشد.", 400);
    }
  }
}

export function validateSpecJson(input: unknown) {
  return correctionSpecSchema.safeParse(input);
}
