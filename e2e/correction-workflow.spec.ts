import { test, expect } from "@playwright/test";

test("operator can run a full correction workflow", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("ایمیل").fill("operator@local");
  await page.getByLabel("رمز عبور").fill(process.env.SEED_PASSWORD ?? "Password123!");
  await page.getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/corrections/);

  await page.getByRole("link", { name: /اصلاح وضعیت سفارش/ }).click();
  await page.getByRole("button", { name: "جستجو" }).click();
  await expect(page.getByText(/رکورد پیدا شد/)).toBeVisible();

  await page.locator("tbody tr").first().getByRole("checkbox").click();
  await page.getByLabel("وضعیت سفارش").click();
  await page.getByRole("option", { name: "PAID" }).click();
  await page.getByRole("button", { name: "پیش‌نمایش تغییرات" }).click();
  await expect(page.getByText("مجموع تغییرات فیلد")).toBeVisible();

  await page.getByRole("button", { name: "ادامه به تأیید" }).click();
  await page.getByLabel("دلیل").fill(
    "Payment was completed successfully but order status was not updated due to known issue.",
  );
  await page.getByRole("button", { name: "اعمال تغییرات" }).click();
  await page.getByRole("button", { name: "تأیید" }).click();
  await expect(page.getByText("تغییرات با موفقیت اعمال شد")).toBeVisible();

  await page.goto("/audit");
  await expect(page.getByText("fix-order-status").first()).toBeVisible();
});
