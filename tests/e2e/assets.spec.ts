import { expect, test } from '@playwright/test';
import { login } from './support/browser.js';

test('Bienes: registrar, encontrar, prestar y confirmar la devolución', async ({ page }) => {
  await login(page, 'administrativo');
  const suffix = crypto.randomUUID().slice(0, 8);
  const description = `Proyector ficticio ${suffix}`, borrower = `Persona ficticia ${suffix}`;
  const loanLocation = `Aula temporal ${suffix}`, authorizer = `Autorización ficticia ${suffix}`;
  const inventory = page.getByRole('navigation', { name: 'Sistemas administrativos' }).getByRole('link', { name: 'Bienes', exact: true });
  await inventory.click();
  await page.locator('.assets-heading').getByRole('link', { name: 'Registrar bien', exact: true }).click();
  await page.getByLabel('Descripción', { exact: true }).fill(description);
  await page.getByRole('combobox', { name: 'Ubicación', exact: true }).fill('Laboratorio ficticio');
  await page.getByRole('button', { name: 'Registrar bien', exact: true }).click();
  const heading = page.getByRole('heading', { name: description, exact: true });
  await expect(heading).toBeVisible();
  const assetPath = new URL(page.url()).pathname;
  const asset = page.getByRole('list', { name: 'Inventario de bienes' }).getByRole('listitem').filter({ hasText: description });
  const status = asset.locator('.assets-chip');
  // La ficha es un panel modal sobre el listado: se cierra antes de usar el resto de la pantalla.
  const closeSheet = () => page.getByRole('button', { name: 'Cerrar ficha', exact: true }).click();

  await closeSheet();
  await page.getByRole('combobox', { name: 'Buscar bienes', exact: true }).fill(description);
  await expect(status).toHaveText('Sin responsable');
  await asset.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`${assetPath}$`));
  await page.getByRole('link', { name: 'Prestar', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: description })).toBeVisible();
  await page.getByRole('combobox', { name: 'Persona que recibe el préstamo', exact: true }).fill(borrower);
  await page.getByRole('option', { name: `Agregar «${borrower}» como persona nueva`, exact: true }).click();
  await page.getByRole('group', { name: 'Persona nueva' }).getByRole('button', { name: 'Agregar persona', exact: true }).click();
  await expect(page.locator('.assets-picked').getByText(borrower, { exact: true })).toBeVisible();
  const useLocation = page.getByRole('combobox', { name: /Dónde se usará/ });
  await useLocation.fill('Laboratorio');
  await expect(page.getByRole('option', { name: 'Laboratorio ficticio', exact: true })).toBeVisible();
  await useLocation.fill(loanLocation);
  await page.getByLabel('Nombre de quien autoriza', { exact: true }).fill(authorizer);
  await page.getByRole('button', { name: 'Guardar préstamo', exact: true }).click();
  const loanSheet = page.getByRole('dialog');
  await expect(loanSheet.getByText(/^Préstamo N° \d+\/\d{4}/)).toBeVisible();
  await expect(loanSheet.getByRole('heading', { name: borrower, exact: true })).toBeVisible();

  // El bien se mira al lado, sin salir del préstamo; desde su ficha completa se vuelve al mismo préstamo.
  const loanUrl = page.url();
  const trigger = loanSheet.getByRole('button', { name: description });
  const peek = loanSheet.getByRole('region', { name: description, exact: true });
  await trigger.click();
  await expect(peek.getByText('Laboratorio ficticio', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(peek).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(loanUrl);
  await trigger.click();
  await peek.getByRole('link', { name: 'Abrir ficha completa', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${assetPath}$`));
  await page.getByRole('button', { name: /^Volver al préstamo \d+\/\d{4}$/ }).click();
  await expect(page).toHaveURL(loanUrl);
  await expect(loanSheet.getByRole('heading', { name: borrower, exact: true })).toBeVisible();

  await closeSheet();
  await inventory.click();
  await page.getByRole('combobox', { name: 'Buscar bienes', exact: true }).fill(description);
  await expect(status).toHaveText('En préstamo');
  await asset.getByRole('link').click();
  await page.getByRole('button', { name: 'Registrar devolución', exact: true }).click();
  const confirm = page.getByRole('alertdialog', { name: /^Registrar devolución del préstamo/ });
  await confirm.getByRole('button', { name: 'Registrar', exact: true }).click();
  const history = page.getByRole('region', { name: 'Historial del bien', exact: true });
  await expect(history.getByText(`Devuelto por ${borrower}`, { exact: true })).toBeVisible();
  await page.reload();
  await expect(heading).toBeVisible();
  await expect(history.getByText(`Devuelto por ${borrower}`, { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Prestar', exact: true })).toBeVisible();
  const next = await page.context().newPage();
  await next.goto(`/administracion/bienes/prestamos/nuevo?bien=${assetPath.split('/').at(-1)}`);
  await next.getByRole('combobox', { name: /Dónde se usará/ }).fill(suffix);
  await expect(next.getByRole('option', { name: loanLocation, exact: true })).toBeVisible();
  await next.getByLabel('Nombre de quien autoriza', { exact: true }).fill(suffix);
  await expect(next.getByRole('option', { name: authorizer, exact: true })).toBeVisible();

  await closeSheet();
  await inventory.click();
  await page.getByRole('combobox', { name: 'Buscar bienes', exact: true }).fill(description);
  await expect(status).toHaveText('Sin responsable');
});
