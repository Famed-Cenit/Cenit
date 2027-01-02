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
  await expect(loanSheet.getByText(/^Préstamo N° \d+\/\d{4}(?! guardado)/)).toBeVisible();
  await expect(loanSheet.getByRole('heading', { name: borrower, exact: true })).toBeVisible();
  // El aviso se ve y se puede cerrar aunque la ficha esté abierta.
  const notice = page.getByRole('region', { name: /^Avisos/ }).getByRole('listitem').filter({ hasText: /^Préstamo N° .* guardado/ });
  await notice.getByRole('button', { name: 'Cerrar aviso', exact: true }).click();
  await expect(notice).toHaveCount(0);
  await expect(loanSheet).toBeVisible();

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

test('Bienes: una entrega no se guarda con un bien a medio escribir', async ({ page }) => {
  await login(page, 'administrativo');
  await page.goto('/administracion/bienes/entregas/nueva');
  await page.getByRole('combobox', { name: 'Persona que recibe', exact: true }).fill('Persona a medio escribir');
  await page.getByRole('option', { name: /^Agregar «/ }).click();
  const person = page.getByRole('group', { name: 'Persona nueva' });
  await person.getByLabel(/^RUT/).fill('123456789');
  await person.getByRole('button', { name: 'Agregar persona', exact: true }).click();
  await expect(person.getByRole('alert')).toContainText('El RUT no es válido');
  await person.getByLabel(/^RUT/).fill('');
  await person.getByRole('button', { name: 'Agregar persona', exact: true }).click();
  await page.getByLabel('Motivo', { exact: true }).fill('Uso docente ficticio');
  await page.getByRole('button', { name: 'Agregar un bien que no está en el inventario', exact: true }).click();
  await page.locator('#fresh-description').fill('Cable ficticio');
  await page.getByRole('button', { name: 'Guardar entrega', exact: true }).click();
  await expect(page.locator('.assets-footer').getByRole('alert')).toContainText('Este bien aún no está en la entrega');
  await expect(page.locator('#fresh-description')).toBeFocused();
  await expect(page).toHaveURL(/\/entregas\/nueva$/);
});

test('Bienes: un préstamo registrado por error se anula con su motivo', async ({ page }) => {
  await login(page, 'administrativo');
  const suffix = crypto.randomUUID().slice(0, 8), headers = { origin: new URL(page.url()).origin };
  const post = async (path: string, data: unknown) => (await (await page.request.post(`/api/v1/assets${path}`, { headers, data })).json()).data as { id: string };
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date());
  const person = await post('/people', { name: `Persona ${suffix}`, rut: null, unit: null, position: null });
  const asset = await post('', { operationId: crypto.randomUUID(), kind: 'equipo', quantity: 1, description: `Bien ${suffix}`, inventoryNumber: null, brand: null, model: null, serialNumber: null, furnitureType: null, material: null,
    dimensions: null, area: null, systemPart: false, wallMounted: false, assembled: false, notes: null, purchaseId: null, unitValue: null, location: 'Docencia', custodianId: null, registeredOn: today });
  const loan = await post('/loans', { operationId: crypto.randomUUID(), borrowerId: person.id, loanedOn: today, dueOn: null, location: null, authorizerName: 'Autoriza Ficticio', authorizerUnit: null, notes: null, assetIds: [asset.id] });
  await page.goto(`/administracion/bienes/prestamos/${loan.id}`);
  const sheet = page.locator('dialog.purchase-sheet');
  await sheet.getByRole('button', { name: 'Anular préstamo', exact: true }).click();
  const confirm = page.getByRole('alertdialog');
  await confirm.getByRole('button', { name: 'Anular', exact: true }).click();
  await expect(confirm.getByRole('alert')).toHaveText('Escribe por qué se anula.');
  await confirm.getByLabel('Motivo', { exact: true }).fill('Se eligió otra persona');
  await confirm.getByRole('button', { name: 'Anular', exact: true }).click();
  await expect(sheet.getByText('Anulado', { exact: true })).toBeVisible();
  await expect(sheet.getByText('Se eligió otra persona', { exact: true })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /Descargar|devolución|Anular/ })).toHaveCount(0);
  await page.goto(`/administracion/bienes/prestamos?estado=anulado&q=${suffix}`);
  await expect(page.getByRole('button', { name: /^Anulados/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(`Persona ${suffix}`)).toBeVisible();
  await page.goto(`/administracion/bienes/${asset.id}`);
  await expect(page.getByText(`Se anuló el préstamo a Persona ${suffix}`, { exact: true })).toBeVisible();
});
