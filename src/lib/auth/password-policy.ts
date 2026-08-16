import { AppError } from "@/lib/errors";

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

export function assertPasswordPolicy(password: string) {
  if (password !== password.trim()) {
    throw new AppError("WEAK_PASSWORD", "رمز عبور نباید با فاصله شروع یا تمام شود.", 400);
  }
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    throw new AppError(
      "WEAK_PASSWORD",
      `رمز عبور باید بین ${PASSWORD_MIN_LENGTH} تا ${PASSWORD_MAX_LENGTH} کاراکتر باشد.`,
      400,
    );
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new AppError("WEAK_PASSWORD", "رمز عبور باید حداقل یک حرف لاتین و یک عدد داشته باشد.", 400);
  }
}

export function generateTemporaryPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = new Uint8Array(14);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]);
  chars.splice(bytes[0] % chars.length, 0, "K");
  chars.splice(bytes[1] % (chars.length + 1), 0, "8");
  return chars.join("");
}
