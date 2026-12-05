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
test('job worker → all their jobs as blocks: give, receive with defects + pack, rework → complete', async ({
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

  // 1. all the job workers → tap one
  await page.goto('/register');
  await page.getByRole('button', { name: 'Meena Stitching Works' }).click();
  await expect(page.getByRole('heading', { name: 'Meena Stitching Works' })).toBeVisible();

  // 2. give a new cloth: first its photo, then size + qty
  await page.getByRole('button', { name: /Give a new cloth/ }).click();
  const which = page.getByRole('dialog', { name: /which cloth/ });
  await which.getByRole('button', { name: new RegExp(`^${code} · ${color}`) }).click();
  const give = page.getByRole('dialog', { name: 'Give out to Meena Stitching Works' });
  await give.getByLabel('Size 1').selectOption({ label: 'PIPE (5dz cut)' });
  await give.getByRole('textbox', { name: 'Dozens' }).fill('5');
  await give.getByRole('button', { name: 'Give 5dz to Meena Stitching Works' }).click();
  await expect(give).toBeHidden();

  // 3. the new job is a block among all of Meena's jobs — "Give a new cloth" stays first
  const blocks = page.locator('section[role="group"], button:has-text("Give a new cloth")');
  await expect(blocks.first()).toHaveText(/Give a new cloth/);
  const block = page.getByRole('group', { name: new RegExp(`^${code} ${color} `) });
  const shows = (part: string, value: string) =>
    expect(block.getByLabel(`${part} PIPE: ${value}`, { exact: true })).toBeVisible();
  const open = (part: string) =>
    block.getByRole('button', { name: new RegExp(`^${part} PIPE:`) }).click();
  await shows('Allotted', '5dz');

  // 4. received 4dz; 6 pieces defective (stitching) — they go back to Meena; the good
  //    ones are checked and packed in the same save
  await open('Received');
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
  await expect(d.getByText('OK (passed) and packed:')).toContainText('3dz 6pc');
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(d).toBeHidden();
  await shows('Received', '4dz');
  await shows('Defects', '6pc');
  await expect(block).not.toHaveAccessibleName(/complete/); // open until the defects are fixed

  // 5. the rest and the 6 fixed come back — "All" fills it in
  await open('Received');
  d = page.getByRole('dialog', { name: `Receive — ${code} ${color} PIPE` });
  await d.getByRole('button', { name: 'All (1dz 6pc)' }).click();
  await d.getByRole('button', { name: 'Save' }).click();
  await expect(d).toBeHidden();
  await shows('Received', '5dz 6pc');

  // 6. the block is complete (green)
  await expect(block).toHaveAccessibleName(/ — complete$/);

  // 7. Details: everything that happened, in plain rows (who checked, who packed)
  await block.getByRole('button', { name: /^Details of/ }).click();
  const details = page.getByRole('dialog', { name: new RegExp(`^Details — ${code} ${color}`) });
  const happened = details.getByLabel('What happened');
  await expect(happened).toContainText('Given');
  await expect(happened).toContainText('Defect (stitching)');
  await expect(happened).toContainText('Checked — OK');
  await expect(happened).toContainText('Packed');
  await details.getByRole('button', { name: 'Close' }).click();
});
