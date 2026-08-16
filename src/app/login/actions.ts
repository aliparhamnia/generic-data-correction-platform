"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/lib/auth/auth";

export async function loginAction(_prev: { error?: string } | undefined, formData: FormData) {
  try {
    await signIn("credentials", {
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
      redirectTo: "/corrections",
    });
    return {};
  } catch (error) {
    if (error instanceof AuthError) {
      return { error: "ایمیل یا رمز عبور نادرست است." };
    }
    throw error;
  }
}
