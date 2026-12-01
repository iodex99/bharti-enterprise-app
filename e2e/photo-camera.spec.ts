import { expect, test, type Page } from '@playwright/test';

// 1×1 transparent PNG — enough for the upload route (sharp re-encodes it to webp).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

async function signIn(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible({ timeout: 20_000 });
}

test('on a phone, a photo can be taken with the camera or picked from the gallery', async ({
  page,
  isMobile,
}) => {
  // Phones only (touch screen + coarse pointer): there the picker offers Camera AND
  // Gallery; a desktop just gets one "Add photo" button.
  test.skip(!isMobile, 'camera button is phone-only');
  await signIn(page, 'operator', 'Operator@123');
  await page.goto('/purchases');
  await page.getByRole('button', { name: '+ New purchase' }).click();
  const dialog = page.getByRole('dialog');
  const input = dialog.locator('input[type=file]');

  // "Take photo" opens the file chooser in camera mode (capture=environment → rear camera)
  const [camera] = await Promise.all([
    page.waitForEvent('filechooser'),
    dialog.getByRole('button', { name: 'Take photo', exact: true }).click(),
  ]);
  await expect(input).toHaveAttribute('capture', 'environment');
  await camera.setFiles({ name: 'shot.png', mimeType: 'image/png', buffer: PNG });
  await expect(dialog.getByRole('img', { name: 'Reference' })).toBeVisible();

  // after a photo is in, both options stay available; "gallery" drops camera mode
  await expect(dialog.getByRole('button', { name: 'Retake photo', exact: true })).toBeVisible();
  const [gallery] = await Promise.all([
    page.waitForEvent('filechooser'),
    dialog.getByRole('button', { name: 'Choose from gallery', exact: true }).click(),
  ]);
  await expect(input).not.toHaveAttribute('capture', /.*/);
  await gallery.setFiles({ name: 'pick.png', mimeType: 'image/png', buffer: PNG });
  await expect(dialog.getByRole('img', { name: 'Reference' })).toBeVisible();
});

test('a saved photo shows in the list itself and opens full screen', async ({ page }) => {
  await signIn(page, 'operator', 'Operator@123');
  await page.goto('/purchases');
  await page.getByRole('button', { name: '+ New purchase' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Vendor').selectOption({ label: 'Sharma Textiles' });
  await dialog.getByLabel('Color').selectOption({ label: 'Maroon' });
  await dialog.getByLabel('Length (yards)').fill('10');
  await dialog.getByLabel('Width (inches)').fill('44');
  await dialog.getByLabel('Rate per yard').fill('40');
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'bill.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(dialog.getByRole('img', { name: 'Reference' })).toBeVisible();
  await page.getByRole('button', { name: 'Save purchase' }).click();
  await expect(dialog).toBeHidden();

  // the newest purchase's row carries its photo; tapping it opens the viewer, not the row
  const thumb = page.getByRole('button', { name: /^View purchase RM-/i }).first();
  await expect(thumb).toBeVisible();
  await thumb.click();
  const viewer = page.getByRole('dialog', { name: /^Purchase RM-/ });
  await expect(viewer).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1); // the row's edit form did not open
  await viewer.getByRole('button', { name: 'Close photo' }).click();
  await expect(viewer).toBeHidden();

  // a new cutting opens on the cloth photos, and the chosen roll's purchase photo is
  // already filled in as the product photo
  await page.goto('/cutting');
  await page.getByRole('button', { name: '+ New cutting' }).click();
  const cut = page.getByRole('dialog', { name: 'New cutting' });
  const tile = cut.getByRole('button', { name: /^Maroon ·/ }).last();
  await expect(tile.locator('img')).toBeVisible();
  await tile.click();
  // the roll has its purchase photo, so there is no photo to add here at all…
  await expect(cut.locator('input[type=file]')).toHaveCount(0);
  await cut.getByLabel('Size').selectOption({ label: 'HR' });
  await cut.getByLabel('Code 1').fill('PH-1');
  await cut.getByRole('textbox', { name: 'Dozens' }).fill('1');
  await cut.getByLabel('Cloth per piece 1').fill('10');
  await cut.getByLabel('Pieces across width 1').fill('3');
  await page.getByRole('button', { name: 'Record cutting' }).click();
  await expect(cut).toBeHidden();
  // …and the new code carries the purchase photo straight into the list
  await expect(page.getByRole('button', { name: /^View PH-1-HR/i }).first()).toBeVisible();
});
