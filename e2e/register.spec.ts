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
 * into the spreadsheet on a laptop, by tapping a cell and using the number pad on a
 * phone — until the row turns green.
 */
test('give out → back → defect & rework → OK → packed → the row turns green', async ({ page }) => {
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

  // 1. the register offers the cut goods; give all of them to Meena
  await page.goto('/register');
  if (mobile) await page.getByText(/Cut — ready to give out/).click(); // folded on a phone
  const ready = page.getByRole('row', { name: `${code} · ${color} — cut and ready` });
  await ready.getByRole('button', { name: 'Give to a contractor' }).click();
  const give = page.getByRole('dialog', { name: `Give out — ${code} ${color}` });
  await give.getByLabel('Contractor').selectOption({ label: 'Meena Stitching Works' });
  await give.getByRole('button', { name: 'Give all' }).click();
  await give.getByRole('button', { name: 'Give 5dz to Meena Stitching Works' }).click();
  await expect(give).toBeHidden();

  // the row and its cells, by their names
  const row = page.getByRole('row', { name: new RegExp(`^${code} · ${color} PIPE — Meena`) });
  const cell = (field: string): Locator =>
    page.getByRole('gridcell', { name: new RegExp(`^${field} PIPE ${code} ${color}:`) });
  const shows = (field: string, value: string) =>
    expect(cell(field)).toHaveAccessibleName(`${field} PIPE ${code} ${color}: ${value}`);
  await expect(row).toBeVisible();
  await shows('Given', '5dz');
  await shows('At contractor', '5dz');

  // laptop: click the cell and type the new total; phone: tap it, number pad, Save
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
  const typeTotal = async (field: string, total: string) => {
    await cell(field).click();
    await page.keyboard.type(total);
    await page.keyboard.press('Enter');
  };
  /** "Fill in all": laptop — the formula bar button; phone — "All" in the cell's window. */
  const fillAll = async (field: string) => {
    await cell(field).click();
    if (mobile) {
      const d = page.getByRole('dialog');
      await d.getByRole('button', { name: /^All — makes it/ }).click();
      await d.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(d).toBeHidden();
    } else {
      await page.getByRole('button', { name: `All ${field} PIPE ${code} ${color}` }).click();
    }
  };

  // a careless double-click on a cell only opens it for typing — it never records anything
  if (!mobile) {
    await cell('Back').dblclick();
    await page.keyboard.press('Escape');
    await shows('At contractor', '5dz');
  }

  // 2. Back: 4dz now
  if (mobile) {
    await cell('Back').click();
    const d = await pad(['4']);
    await d.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(d).toBeHidden();
  } else {
    await typeTotal('Back', '4');
  }
  await shows('Back', '4dz');
  await shows('At contractor', '1dz');
  await shows('To check', '4dz');

  // 3. Defects: 6 pieces with bad stitching — they go back to Meena for rework
  if (mobile) {
    await cell('Defects').click();
    const d = await pad(['pc', '6']);
    await d.getByRole('radio', { name: 'Stitching' }).click();
    await d.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(d).toBeHidden();
  } else {
    await typeTotal('Defects', '0-6');
    const why = page.getByRole('dialog', { name: 'What was wrong?' });
    await why.getByRole('radio', { name: 'Stitching' }).click();
    await why.getByRole('button', { name: 'Save' }).click();
    await expect(why).toBeHidden();
  }
  await shows('Defects', '6pc');
  await shows('At contractor', '1dz 6pc');

  // 4. Back: everything still owed (1dz + the 6 fixed) in one go
  await fillAll('Back');
  await shows('Back', '5dz 6pc');
  await shows('To check', '5dz');

  // 5. OK: all 5dz waiting passed; 6. Packed: all of it
  await fillAll('OK');
  await shows('To pack', '5dz');
  await fillAll('Packed');

  // 7. done: it leaves "Pending" and shows green under "Done"
  await expect(row).toBeHidden();
  await page.getByLabel('Show').selectOption('done');
  await expect(
    page.getByRole('row', { name: `${code} · ${color} PIPE — Meena Stitching Works — done` }),
  ).toBeVisible();
});
