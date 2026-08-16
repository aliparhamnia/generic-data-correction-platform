import path from "path";
import { getEnv, isAllowedDatabaseEnv, isTargetAllowed } from "@/lib/env";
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

export async function getSpecJsonForDownload(id: string) {
  const provider = getSpecProvider();
  const loaded = await provider.getById(id);
  if (!loaded) {
    throw new AppError("SPEC_NOT_FOUND", "مورد استفاده پیدا نشد.", 404);
  }
  const json = loaded.spec;
  if (!json) {
    throw new AppError("SPEC_NOT_FOUND", "محتوای مشخصات برای دانلود موجود نیست.", 404);
  }
  const filename = loaded.valid ? `${loaded.spec.id}.json` : (loaded.issues.file ?? `${id}.json`);
  return { filename, json, valid: loaded.valid };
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
  for (const operation of spec.operations) {
    if (!isAllowedDatabaseEnv(operation.databaseEnv)) {
      throw new AppError("DATABASE_NOT_ALLOWED", "دیتابیس مقصد در فهرست مجاز نیست.", 403);
    }
    if (!isTargetAllowed(operation.databaseEnv, operation.target.table)) {
      throw new AppError("TABLE_NOT_ALLOWED", "جدول هدف در فهرست مجاز نیست.", 403);
    }

    for (const field of operation.editableFields) {
      if (isImmutableColumn(field.field) || field.field === operation.target.primaryKey) {
        throw new AppError("IMMUTABLE_FIELD", `ستون ${field.field} قابل ویرایش نیست.`, 400);
      }
      if (!operation.search.select.includes(field.field)) {
        throw new AppError("EDITABLE_NOT_SELECTED", "فیلد قابل ویرایش باید در select باشد.", 400);
      }
    }
  }
}

export function validateSpecJson(input: unknown) {
  return correctionSpecSchema.safeParse(input);
}
