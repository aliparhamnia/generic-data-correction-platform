import { AppError } from "@/lib/errors";

export function assertUpdated(rowCount: number) {
  if (rowCount !== 1) {
    throw new AppError(
      "CONFLICT",
      "داده در این فاصله تغییر کرده است. عملیات متوقف شد.",
      409,
    );
  }
}
