import { expect, test } from "@playwright/test";

test("the Phase 0 page shows the signed-in user and all eight checks", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Swim USA Tech Crew" })).toBeVisible();
  await expect(page.getByRole("banner").getByText("Signed in as operator@swimusa.com")).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(8);
  await expect(page.getByText("Waiting on settings: GRAPH_TENANT_ID").first()).toBeVisible();
});

test("an operator runs a check with the keyboard and sees the result", async ({ page }) => {
  await page.goto("/");
  const first = page.getByRole("listitem").first();
  await first.getByRole("button", { name: "Run check" }).focus();
  await page.keyboard.press("Enter");
  // Locally the database works, but the check only passes on Databricks.
  await expect(first.getByText("Failed")).toBeVisible();
  await expect(first.getByText(/running locally, not on Databricks/)).toBeVisible();
});

test("a check that lacks its settings reports that it is waiting on setup", async ({ page }) => {
  await page.goto("/");
  const mail = page.getByRole("listitem").nth(1);
  await mail.getByRole("button", { name: "Run check" }).click();
  await expect(mail.getByText("Waiting on setup")).toBeVisible();
});
