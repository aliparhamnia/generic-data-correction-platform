import type { Role } from "@prisma/client";
import { AppError } from "@/lib/errors";

export type Permission =
  | "usecase:view"
  | "usecase:search"
  | "correction:edit"
  | "correction:preview"
  | "correction:submit"
  | "correction:approve"
  | "admin:specs"
  | "admin:users"
  | "audit:view";

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  VIEWER: ["usecase:view", "usecase:search", "audit:view"],
  OPERATOR: [
    "usecase:view",
    "usecase:search",
    "correction:edit",
    "correction:preview",
    "correction:submit",
    "audit:view",
  ],
  APPROVER: [
    "usecase:view",
    "usecase:search",
    "correction:approve",
    "audit:view",
  ],
  ADMIN: [
    "usecase:view",
    "usecase:search",
    "correction:edit",
    "correction:preview",
    "correction:submit",
    "correction:approve",
    "admin:specs",
    "admin:users",
    "audit:view",
  ],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function assertPermission(role: Role, permission: Permission) {
  if (!hasPermission(role, permission)) {
    throw new AppError("FORBIDDEN", "شما مجوز این عملیات را ندارید.", 403);
  }
}

export function parseRole(value: string | undefined | null): Role {
  if (value === "VIEWER" || value === "OPERATOR" || value === "APPROVER" || value === "ADMIN") {
    return value;
  }
  return "VIEWER";
}
