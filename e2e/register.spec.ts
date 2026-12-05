import { expect, test, type Page } from '@playwright/test';

async function signIn(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible({ timeout: 20_000 });
}

/**
 * Work Register (ADR-056, revised 2026-12-05 to the owner's note): pick the job worker,
 * give out starting from the cloth photo, then Recd + Defect together (the rest is OK by
 * itself), then Packed — until the row turns green. Same screens on laptop and phone.
 */
test('job worker sheet: give out from the photo → receive with defects → rework → packed → green', async ({
  page,
}) => {
  const mobile = test.info().project.name === 'mobile';
  const color = mobile ? 'Navy Blue' : 'Maroon';
  const code = mobile ? 'REG-M' : 'REG-D';
  await signIn(page, 'operator', 'Operator@123');

  // fixture: buy a roll and cut 5dz PIPE under our own code
  await page.goto('/purchases');
  await page.getByRole('button', { name: '+ New purchase' }).click();
  await page.getByRole('dialog').getByLabel('Vendor').selectOption({ index: 1 });
  await page.getByRole('dialog').getByLabel('Color').selectOption({ label: color });
  await page.getByRole('dialog').getByLabel('Length (yards)').fill('50');
  await page.getByRole('dialog').getByLabel('Width (inches)').fill('44');
  await page.getByRole('dialog').getByLabel('Rate per yard').fill('40');
  await page.getByRole('button', { name: 'Save purchase' }).click();
  await expect(page.getByRole('cell', { name: /RM-\d+/ }).first()).toBeVisible();
  await page.goto('/cutting');
  await page.getByRole('button', { name: '+ New cutting' }).click();
  const cutDialog = page.getByRole('dialog', { name: 'New cutting' });
  await cutDialog
    .getByRole('button', { name: new RegExp(`^${color} ·`) })
    .last()
    .click();
  await cutDialog.getByLabel('Size').selectOption({ label: 'PIPE' });
  await cutDialog.getByLabel('Code 1').fill(code);
  await cutDialog.getByRole('textbox', { name: 'Dozens' }).fill('5');
  await cutDialog.getByLabel('Cloth per piece 1').fill('10');
  await cutDialog.getByLabel('Pieces across width 1').fill('3');
  await page.getByRole('button', { name: 'Record cutting' }).click();
  await expect(page.getByRole('cell', { name: /CUT-\d+/ }).first()).toBeVisible();

  // 1. pick the job worker
  await page.goto('/register');
  const workerSelect = page.getByLabel('Job worker');
  const meena = await workerSelect
    .locator('option', { hasText: 'Meena Stitching Works' })
    .getAttribute('value');
  await workerSelect.selectOption(meena!);

  // 2. give out: first the cloth photo, then size + qty
  await page.getByRole('button', { name: 'Give out to Meena Stitching Works' }).click();
  const which = page.getByRole('dialog', { name: /which cloth/ });
  await which.getByRole('button', { name: new RegExp(`^${code} · ${color}`) }).click();
  const give = page.getByRole('dialog', { name: 'Give out to Meena Stitching Works' });
  await give.getByLabel('Size 1').selectOption({ label: 'PIPE (5dz cut)' });
  await give.getByRole('textbox', { name: 'Dozens' }).fill('5');
  await give.getByRole('button', { name: 'Give 5dz to Meena Stitching Works' }).click();
  await expect(give).toBeHidden();

  // the row and its cells, by their names
  const cellName = (col: string, value: string) => `${col} PIPE ${code} ${color}: ${value}`;
  const shows = (col: string, value: string) =>
    expect(page.getByLabel(cellName(col, value), { exact: true })).toBeVisible();
  const open = (col: string) =>
    page.getByRole('button', { name: new RegExp(`^${col} PIPE ${code} ${color}:`) }).click();
  await shows('Qty', '5dz');

  // 3. receive 4dz; 6 pieces are defective (stitching) — they go back to Meena
  await open('Recd');
  let d = page.getByRole('dialog', { name: `Receive — ${code} ${color} PIPE` });
  await d
    .getByRole('group', { name: 'Received now' })
    .getByRole('textbox', { name: 'Dozens' })
    .fill('4');
  await d
    .getByRole('group', { name: 'Defective (of these)' })
    .getByRole('textbox', { name: 'Pieces' })
    .fill('6');
  await d.getByRole('radio', { name: 'Stitching' }).click();
  await expect(d.getByText('OK (passed):')).toContainText('3dz 6pc');
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(d).toBeHidden();
  await shows('Recd', '4dz');
  await shows('Defect', '6pc');
  const row = page.getByRole('row', { name: `${code} · ${color} PIPE` });
  await expect(row).toContainText('1dz 6pc at job worker, 3dz 6pc to pack');

  // 4. the rest and the 6 fixed come back — "All" fills it in
  await open('Recd');
  d = page.getByRole('dialog', { name: `Receive — ${code} ${color} PIPE` });
  await d.getByRole('button', { name: 'All (1dz 6pc)' }).click();
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(d).toBeHidden();
  await shows('Recd', '5dz 6pc');

  // 5. packed: all 5dz
  await open('Packed');
  d = page.getByRole('dialog', { name: `Packed — ${code} ${color} PIPE` });
  await d.getByRole('button', { name: 'All (5dz)' }).click();
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(d).toBeHidden();

  // 6. done: it leaves "Pending" and is green under "Done"
  await expect(row).toBeHidden();
  await page.getByLabel('Show').selectOption('done');
  await expect(page.getByRole('row', { name: `${code} · ${color} PIPE — done` })).toBeVisible();
});
