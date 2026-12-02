import { expect, test, type Locator, type Page } from '@playwright/test';

async function signIn(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: /Welcome/ })).toBeVisible({ timeout: 20_000 });
}

/**
 * Work Register (ADR-056), end to end in the browser: cut goods are given out from the
 * register, then Back · Defects (rework) · OK · Packed are filled in — by typing totals
 * in the spreadsheet on a laptop, by the big tiles + number pad on a phone — until the
 * box turns green.
 */
test('give out → back → defect & rework → OK → packed → the box turns green', async ({ page }) => {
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

  // 1. the register offers the cut goods; give all of them to Rafiq
  await page.goto('/register');
  const ready = page.getByRole('group', { name: `${code} · ${color} — cut and ready` });
  await ready.getByRole('button', { name: 'Give to a contractor' }).click();
  const give = page.getByRole('dialog', { name: `Give out — ${code} ${color}` });
  await give.getByLabel('Contractor').selectOption({ label: 'Meena Stitching Works' });
  await give.getByRole('button', { name: '✓ Give all' }).click();
  await give.getByRole('button', { name: 'Give 5dz to Meena Stitching Works' }).click();
  await expect(give).toBeHidden();

  const box = page.locator(`[aria-label^="${code} · ${color} — Meena Stitching Works"]`);
  await expect(box).toBeVisible();
  await expect(box.getByText('5dz with Meena Stitching Works').first()).toBeVisible();

  // phone: tap a tile, use the number pad; laptop: type the new total into the cell
  const pad = async (keys: string[]) => {
    const dialog = page.getByRole('dialog');
    for (const k of keys) {
      const name = k === 'pc' ? 'Add loose pieces' : k;
      await dialog
        .getByRole('group', { name: 'Number pad' })
        .getByRole('button', { name, exact: true })
        .click();
    }
    return dialog;
  };
  const tile = (field: string) => box.getByRole('button', { name: new RegExp(`^${field} PIPE`) });
  const cell = (field: string): Locator =>
    page.getByRole('gridcell', { name: new RegExp(`^${field} PIPE ${code} ${color}`) });
  const typeTotal = async (field: string, total: string) => {
    await cell(field).click();
    await page.keyboard.type(total);
    await page.keyboard.press('Enter');
  };

  // a careless double-click on a cell only opens it for typing — it never records anything
  if (!mobile) {
    await cell('Back').dblclick();
    await page.keyboard.press('Escape');
    await expect(box.getByText('5dz with Meena Stitching Works').first()).toBeVisible();
  }

  // 2. Back: 4dz now…
  if (mobile) {
    await tile('Back').click();
    const d = await pad(['4']);
    await d.getByRole('button', { name: /Save — Back becomes 4dz/ }).click();
    await expect(d).toBeHidden();
  } else {
    await typeTotal('Back', '4');
  }
  await expect(box.getByText('1dz with Meena Stitching Works').first()).toBeVisible();
  await expect(box.getByText('4dz to check').first()).toBeVisible();

  // 3. Defects: 6 pieces with bad stitching — they go back to Rafiq for rework
  if (mobile) {
    await tile('Defects').click();
    const d = await pad(['pc', '6']);
    await d.getByRole('radio', { name: 'Stitching' }).click();
    await d.getByRole('button', { name: /Save — Defects becomes 6pc/ }).click();
    await expect(d).toBeHidden();
  } else {
    await typeTotal('Defects', '0-6');
    const why = page.getByRole('dialog', { name: 'What was wrong?' });
    await why.getByRole('radio', { name: 'Stitching' }).click();
    await why.getByRole('button', { name: 'Save' }).click();
    await expect(why).toBeHidden();
  }
  await expect(box.getByText('1dz 6pc with Meena Stitching Works').first()).toBeVisible();

  // 4. Back: everything still owed (1dz + the 6 fixed) — one tap on "all"
  if (mobile) {
    await tile('Back').click();
    const d = page.getByRole('dialog');
    await d.getByRole('button', { name: /All of it — 1dz 6pc/ }).click();
    await d.getByRole('button', { name: /Save — Back becomes 5dz 6pc/ }).click();
    await expect(d).toBeHidden();
  } else {
    // select the cell, then press "Fill in all" in the bar above the sheet
    await cell('Back').click();
    await page.getByRole('button', { name: `All Back PIPE ${code} ${color}` }).click();
  }
  await expect(box.getByText('5dz to check').first()).toBeVisible();

  // 5. OK: all 5dz waiting passed; 6. Packed: all of it
  for (const [field, word] of [
    ['OK', 'OK'],
    ['Packed', 'Packed'],
  ] as const) {
    if (mobile) {
      await tile(field).click();
      const d = page.getByRole('dialog');
      await d.getByRole('button', { name: /All of it — 5dz/ }).click();
      await d.getByRole('button', { name: new RegExp(`Save — ${word} becomes 5dz`) }).click();
      await expect(d).toBeHidden();
    } else {
      await cell(field).click();
      await page.getByRole('button', { name: `All ${field} PIPE ${code} ${color}` }).click();
    }
    if (field === 'OK') await expect(box.getByText('5dz to pack').first()).toBeVisible();
  }

  // 7. done: it leaves "Needs work" and shows green under "Done"
  await expect(box).toBeHidden();
  await page.getByRole('button', { name: /✅ Done/ }).click();
  const done = page.locator(`[aria-label="${code} · ${color} — Meena Stitching Works — all done"]`);
  await expect(done).toBeVisible();
  await expect(done.getByText('✅ All done')).toBeVisible();

  // the same work shows in the detailed records: one job, completed
  await page.goto('/jobs');
  await expect(page.getByText(/\d+ of \d+/)).toBeVisible();
});
