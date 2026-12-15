import { expect, test } from "@playwright/test";
import { openE2eDatabase, resetE2eDatabase, setupUrl } from "./helpers/database";

test.beforeEach(resetE2eDatabase);

test("a link in a reply asks in the app's own dialog before it leaves", async ({ page }) => {
  await page.goto(await setupUrl());
  await page.locator("#name").fill("Link Tester");
  await page.locator("#email").fill("link-safety@overtchat-test.local");
  await page.locator("#password").fill("test-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/");

  const db = openE2eDatabase();
  try {
    const owner = db.prepare("SELECT id FROM user LIMIT 1").get() as { id: string };
    db.prepare(
      "INSERT INTO chats (id, user_id, title) VALUES ('link-safety', ?, 'Docs')",
    ).run(owner.id);
    db.prepare(
      "INSERT INTO messages (id, chat_id, role, parts, created_at) VALUES (?, 'link-safety', 'assistant', ?, 1)",
    ).run(
      "link-answer",
      JSON.stringify([{ type: "text", text: "Read [the docs](https://example.org/docs) first." }]),
    );
  } finally {
    db.close();
  }

  await page.goto("/chat/link-safety");
  await page.getByRole("button", { name: "the docs" }).click();

  // The app's dialog is a Base UI popup, which carries `data-open`; Streamdown's
  // built-in fallback does not, so this fails if the reply stops passing it.
  const dialog = page.locator('[data-streamdown="link-safety-modal"][data-open]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("https://example.org/docs");

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});
