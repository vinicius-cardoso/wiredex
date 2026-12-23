import { expect, test } from "@playwright/test";
import { expectNoSidewaysScroll } from "./layout";

/**
 * The workshop end to end: a supply is added in its own tab with a photo, used up from the
 * list, never listed among the parts, and deleted.
 */
test("keep a supply in its own tab, use it up and delete it", async ({ page }) => {
  const name = `Hot glue ${test.info().project.name}-${Date.now()}`;

  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Supplies" })
    .click();
  await page.getByRole("link", { name: "New supply" }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Quantity").fill("2");
  await page.getByLabel("Whose").selectOption("At the company");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByRole("region", { name: "About" })).toContainText("At the company");

  const files = page.getByRole("region", { name: "Attachments" });
  await files.locator('input[type="file"]').setInputFiles({
    name: "glue.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await files.getByRole("button", { name: "Add attachment" }).click();
  await expect(files.getByRole("listitem").filter({ hasText: "glue.png" })).toBeVisible();

  await page.getByRole("link", { name: "Back to supplies" }).click();
  await page.getByRole("searchbox", { name: "Search" }).fill(name);
  const row = page.getByRole("row", { name: new RegExp(name) });
  await row.getByRole("button", { name: `Use one ${name}` }).click();
  await expect(row).toContainText("1");
  await expectNoSidewaysScroll(page);

  await page.goto(`/parts?q=${encodeURIComponent(name)}`);
  await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);

  await page.goto("/workshop/supplies");
  await page.getByRole("link", { name, exact: true }).click();
  await page.getByRole("button", { name: "Delete" }).first().click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(page.getByRole("heading", { name: "Supplies" })).toBeVisible();
  await expect(page.getByRole("link", { name, exact: true })).toHaveCount(0);
});
