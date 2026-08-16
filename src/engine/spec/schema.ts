import { z } from "zod";

export const fieldTypeSchema = z.enum([
  "string",
  "number",
  "boolean",
  "date",
  "datetime",
  "select",
  "textarea",
  "enum",
]);

export const operatorSchema = z.enum([
  "equals",
  "notEquals",
  "contains",
  "startsWith",
  "endsWith",
  "greaterThan",
  "lessThan",
  "greaterThanOrEqual",
  "lessThanOrEqual",
  "in",
  "isNull",
  "isNotNull",
  "between",
]);

export const identifierSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, "شناسه جدول/ستون نامعتبر است");

export const conditionSchema = z.object({
  field: identifierSchema,
  operator: operatorSchema,
  value: z.unknown().optional(),
});

export const allowedFilterSchema = z.object({
  field: identifierSchema,
  label: z.string().optional(),
  type: fieldTypeSchema,
  operator: operatorSchema,
  required: z.boolean().optional().default(false),
  options: z.array(z.string()).optional(),
});

export const editableFieldSchema = z.object({
  field: identifierSchema,
  label: z.string().min(1),
  type: fieldTypeSchema,
  required: z.boolean().optional().default(false),
  options: z.array(z.string()).optional(),
  nullable: z.boolean().optional().default(false),
});

const simpleValidationSchema = z.object({
  type: z.enum([
    "required",
    "type",
    "min",
    "max",
    "minLength",
    "maxLength",
    "regex",
    "enum",
    "nullable",
  ]),
  field: identifierSchema,
  value: z.unknown().optional(),
  values: z.array(z.unknown()).optional(),
  pattern: z.string().optional(),
  message: z.string().optional(),
});

const conditionalValidationSchema = z.object({
  type: z.literal("conditional"),
  when: conditionSchema,
  rules: z.array(conditionSchema).min(1),
  message: z.string().optional(),
});

export const validationRuleSchema = z.union([simpleValidationSchema, conditionalValidationSchema]);

export const correctionSpecSchema = z
  .object({
    id: z
      .string()
      .min(1)
      .max(100)
      .regex(/^[a-z0-9-]+$/),
    name: z.string().min(1),
    description: z.string().min(1),
    version: z.number().int().positive(),
    enabled: z.boolean(),
    target: z.object({
      table: identifierSchema,
      primaryKey: identifierSchema,
      schema: identifierSchema.optional(),
      concurrencyField: identifierSchema.optional().default("updated_at"),
    }),
    search: z.object({
      type: z.literal("query"),
      allowedFilters: z.array(allowedFilterSchema),
      baseConditions: z.array(conditionSchema).default([]),
      select: z.array(identifierSchema).min(1),
      sort: z
        .object({
          field: identifierSchema,
          direction: z.enum(["asc", "desc"]),
        })
        .optional(),
      defaultLimit: z.number().int().positive().max(500).default(50),
      maxLimit: z.number().int().positive().max(500).default(100),
    }),
    selection: z.object({
      mode: z.enum(["single", "multiple"]),
      maxRecords: z.number().int().positive().max(200),
    }),
    editableFields: z.array(editableFieldSchema).min(1),
    validation: z.array(validationRuleSchema).default([]),
    update: z.object({
      strategy: z.enum(["update-by-primary-key"]),
    }),
    approval: z.object({
      required: z.boolean(),
      secondApprovalRequired: z.boolean().optional().default(false),
    }),
    audit: z.object({
      reasonRequired: z.boolean(),
    }),
  })
  .superRefine((spec, ctx) => {
    const select = new Set(spec.search.select);
    if (!select.has(spec.target.primaryKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "ستون کلید اصلی باید در select باشد",
        path: ["search", "select"],
      });
    }
    if (spec.target.concurrencyField && !select.has(spec.target.concurrencyField)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "ستون concurrency باید در select باشد",
        path: ["search", "select"],
      });
    }
    for (const field of spec.editableFields) {
      if (field.field === spec.target.primaryKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "کلید اصلی قابل ویرایش نیست",
          path: ["editableFields"],
        });
      }
    }
    if (spec.search.defaultLimit > spec.search.maxLimit) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "defaultLimit نمی‌تواند از maxLimit بزرگ‌تر باشد",
        path: ["search", "defaultLimit"],
      });
    }
  });

export type FieldType = z.infer<typeof fieldTypeSchema>;
export type Operator = z.infer<typeof operatorSchema>;
export type Condition = z.infer<typeof conditionSchema>;
export type AllowedFilter = z.infer<typeof allowedFilterSchema>;
export type EditableField = z.infer<typeof editableFieldSchema>;
export type ValidationRule = z.infer<typeof validationRuleSchema>;
export type CorrectionSpec = z.infer<typeof correctionSpecSchema>;
