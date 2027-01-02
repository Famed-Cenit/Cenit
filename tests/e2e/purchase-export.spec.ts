import { test, expect } from '@playwright/test';
import ExcelJS from 'exceljs';
import { login } from './support/browser.js';
import { manualPurchaseExample } from '../../packages/contracts/src/purchases/record-examples.js';

const xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// Compras abre en el año en curso.
const year = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric' }).format(new Date());

test('descarga por teclado, conserva filtros pendientes y informa fallos sin éxito', async ({ page }) => {
  await page.route('**/api/v1/purchases/capabilities', route => route.fulfill({ json: { data: { sheetsSyncEnabled: false } } }));
  await page.route('**/api/v1/purchases/export.xlsx*', async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('q') === 'fallo') {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'La exportación no está disponible.' } }) });
      return;
    }
    if (url.searchParams.get('q') === 'sesion') {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Sesión vencida.' } }) });
      return;
    }
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet('Compras');
    await route.fulfill({ status: 200, contentType: xlsxType, body: Buffer.from(await workbook.xlsx.writeBuffer()) });
  });
  await page.route('**/api/v1/purchases*', async route => {
    const url = new URL(route.request().url());
    if (!url.pathname.endsWith('/purchases')) {
      await route.continue();
      return;
    }
    await route.fulfill({ json: {
      data: [],
      pagination: { page: 1, pageSize: 20, total: 0 },
      availableYears: [],
      totals: { currency: 'CLP', documentTotal: '0' },
    } });
  });

  await login(page, 'administrativo');
  await page.getByRole('link', { name: 'Ir a Compras', exact: true }).click();
  const button = page.getByRole('button', { name: 'Descargar Excel', exact: true });
  await expect(page.getByRole('heading', { name: 'Registro de compras', exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  // press() focuses the button first, so the route change cannot steal focus before Enter.
  await button.press('Enter');
  // The dialog explains the file and its scope before anything is requested.
  await expect(page.getByRole('alertdialog', { name: 'Descargar Excel' })).toContainText('mismo formato de la planilla de la Facultad');
  await expect(page.getByRole('radio', { name: /^Todos los resultados filtrados/ })).toBeChecked();
  await page.getByRole('alertdialog', { name: 'Descargar Excel' }).getByRole('button', { name: 'Descargar archivo', exact: true }).click(); await expect(page.getByRole('alertdialog', { name: 'Descargar Excel' })).toHaveCount(0);
  expect((await download).suggestedFilename()).toBe(`Registro de gastos - ${year}.xlsx`);
  await expect(page.getByText('Archivo descargado', { exact: true })).toBeVisible();

  await page.getByLabel('Buscar compras', { exact: true }).fill('borrador-no-aplicado');
  const exportRequest = page.waitForRequest(request => request.url().includes('/export.xlsx'));
  await page.getByRole('button', { name: 'Descargar Excel', exact: true }).click(); await page.getByRole('alertdialog', { name: 'Descargar Excel' }).getByRole('button', { name: 'Descargar archivo', exact: true }).click(); await expect(page.getByRole('alertdialog', { name: 'Descargar Excel' })).toHaveCount(0);
  const exportUrl = (await exportRequest).url();
  expect(new URL(exportUrl).searchParams.has('q')).toBe(false);

  await page.getByLabel('Buscar compras', { exact: true }).fill('fallo');
  await page.waitForURL(/q=fallo/);
  await expect(button).toBeEnabled();
  const failedExport = page.waitForResponse(response => response.url().includes('/export.xlsx') && response.url().includes('q=fallo'));
  await page.getByRole('button', { name: 'Descargar Excel', exact: true }).click(); await page.getByRole('alertdialog', { name: 'Descargar Excel' }).getByRole('button', { name: 'Descargar archivo', exact: true }).click(); await expect(page.getByRole('alertdialog', { name: 'Descargar Excel' })).toHaveCount(0);
  expect((await failedExport).status()).toBe(503);
  await expect(page.getByText('No se pudo descargar el archivo', { exact: true })).toBeVisible();
  await expect(page.getByText('Archivo descargado', { exact: true })).toHaveCount(0);

  await page.getByLabel('Buscar compras', { exact: true }).fill('sesion');
  await page.waitForURL(/q=sesion/);
  await expect(button).toBeEnabled();
  const expiredExport = page.waitForResponse(response => response.url().includes('/export.xlsx') && response.url().includes('q=sesion'));
  await page.getByRole('button', { name: 'Descargar Excel', exact: true }).click(); await page.getByRole('alertdialog', { name: 'Descargar Excel' }).getByRole('button', { name: 'Descargar archivo', exact: true }).click(); await expect(page.getByRole('alertdialog', { name: 'Descargar Excel' })).toHaveCount(0);
  expect((await expiredExport).status()).toBe(401);
  await expect(page.getByText('La sesión venció', { exact: true })).toBeVisible();
});

test('descarga de varias páginas exporta todas las compras', async ({ page }) => {
  await login(page, 'administrativo');
  await page.getByRole('link', { name: 'Ir a Compras', exact: true }).click();
  const origin = new URL(page.url()).origin;
  const prefix = `EXPORT-${crypto.randomUUID().slice(0, 8)}`;
  const ids = new Set<string>();
  for (let i = 0; i < 21; i++) {
    const input = structuredClone(manualPurchaseExample);
    input.operationId = crypto.randomUUID();
    input.record.requestNumber = `${prefix}-${i}`;
    input.record.recordDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date()); // Compras abre en el año actual
    const saved = await page.request.post('/api/v1/purchases', { headers: { origin }, data: input });
    expect(saved.status()).toBe(201);
    ids.add(((await saved.json()) as { data: { id: string } }).data.id);
  }
  await page.getByLabel('Buscar compras', { exact: true }).fill(prefix);
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: 'Descargar Excel', exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar Excel', exact: true }).click(); await page.getByRole('alertdialog', { name: 'Descargar Excel' }).getByRole('button', { name: 'Descargar archivo', exact: true }).click(); await expect(page.getByRole('alertdialog', { name: 'Descargar Excel' })).toHaveCount(0);
  const file = await download;
  expect(file.suggestedFilename()).toBe(`Registro de gastos - ${year} - Búsqueda ${prefix}.xlsx`);
  await file.saveAs('tmp/purchase-export/compras-ficticias.xlsx');
  const path = await file.path();
  expect(path).toBeTruthy();
  const workbook = await new ExcelJS.Workbook().xlsx.readFile(path!);
  const sheet = workbook.getWorksheet('Hoja 1');
  expect(sheet).toBeTruthy();
  // Columna 3: Nº Documento, en el orden de la planilla del cliente.
  const exported = sheet!.getColumn(3).values.slice(1).filter((value): value is string => typeof value === 'string');
  for (let i = 0; i < 21; i++) expect(exported).toContain(`${prefix}-${i}`);
  expect(sheet!.getCell('A2').value).toBeInstanceOf(Date);
  expect(typeof sheet!.getCell('F2').value).toBe('number');
});

for (const exit of ['logout', 'expiry-and-account-change'] as const) {
  test(`descarga pendiente se descarta ante ${exit}`, async ({ page }) => {
    let release!: () => void;
    let completed!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const handled = new Promise<void>(resolve => { completed = resolve; });
    let requests = 0, downloads = 0;
    page.on('download', () => downloads++);
    await page.route('**/api/v1/purchases/export.xlsx*', async route => {
      requests++;
      await gate;
      try { await route.fulfill({ contentType: xlsxType, body: Buffer.from('respuesta tardía ficticia') }); }
      catch { /* The request was cancelled when the protected screen unmounted. */ }
      finally { completed(); }
    });
    await login(page, 'administrativo');
    await page.getByRole('link', { name: 'Ir a Compras', exact: true }).click();
    const requested = page.waitForRequest(request => request.url().includes('/export.xlsx'));
    await page.getByRole('button', { name: 'Descargar Excel', exact: true }).click(); await page.getByRole('alertdialog', { name: 'Descargar Excel' }).getByRole('button', { name: 'Descargar archivo', exact: true }).click(); await expect(page.getByRole('alertdialog', { name: 'Descargar Excel' })).toHaveCount(0);
    await requested;
    const busy = page.getByRole('button', { name: 'Generando Excel…', exact: true });
    await expect(busy).toBeDisabled();
    await busy.evaluate((button: HTMLButtonElement) => button.click());
    expect(requests).toBe(1);
    if (exit === 'logout') {
      await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
    } else {
      await page.evaluate(() => window.dispatchEvent(new Event('cenit:unauthenticated')));
      await expect(page.getByLabel('Correo electrónico', { exact: true })).toBeVisible();
      // Client-side invalidation is simulated; explicitly revoke its server cookie before changing account.
      expect((await page.request.post('/api/v1/auth/logout', { headers: { Origin: new URL(page.url()).origin }, data: {} })).status()).toBe(204);
      await login(page, 'docente');
    }
    release();
    await handled;
    await expect(page.getByText('Archivo descargado', { exact: true })).toHaveCount(0);
    expect(downloads).toBe(0);
  });
}

test('fechas incompletas o invertidas conservan los últimos filtros válidos al exportar', async ({ page }) => {
  await page.route(/\/api\/v1\/purchases\?/, route => route.fulfill({ json: {
    data: [], pagination: { page: 1, pageSize: 20, total: 0 }, availableYears: [2026],
    totals: { currency: 'CLP', documentTotal: '0' },
  } }));
  const queries: URLSearchParams[] = [];
  await page.route('**/api/v1/purchases/export.xlsx*', route => {
    queries.push(new URL(route.request().url()).searchParams);
    return route.fulfill({ status: 503, json: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Fallo ficticio', requestId: 'export-date-review' } } });
  });
  await login(page, 'administrativo');
  await page.goto('/administracion/compras?dateFrom=2026-10-01&dateTo=2026-10-31');
  await page.getByRole('button', { name: 'Más filtros', exact: true }).click();
  await page.getByLabel('Rango de fechas: desde, año', { exact: true }).fill('202');
  await page.getByRole('button', { name: 'Descargar Excel', exact: true }).click(); await page.getByRole('alertdialog', { name: 'Descargar Excel' }).getByRole('button', { name: 'Descargar archivo', exact: true }).click(); await expect(page.getByRole('alertdialog', { name: 'Descargar Excel' })).toHaveCount(0);
  await expect.poll(() => queries.length).toBe(1);
  expect(queries[0]!.get('dateFrom')).toBe('2026-10-01');
  expect(queries[0]!.get('dateTo')).toBe('2026-10-31');
  await page.getByLabel('Rango de fechas: desde, mes', { exact: true }).fill('11');
  await page.getByLabel('Rango de fechas: desde, año', { exact: true }).fill('2026');
  await expect(page.getByRole('button', { name: 'Descargar Excel', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Descargar Excel', exact: true }).click(); await page.getByRole('alertdialog', { name: 'Descargar Excel' }).getByRole('button', { name: 'Descargar archivo', exact: true }).click(); await expect(page.getByRole('alertdialog', { name: 'Descargar Excel' })).toHaveCount(0);
  await expect.poll(() => queries.length).toBe(2);
  expect(queries[1]!.get('dateFrom')).toBe('2026-10-01');
  expect(queries[1]!.get('dateTo')).toBe('2026-10-31');
});

test('importa la planilla descargada y avisa lo que ya está o no se puede leer', async ({ page }) => {
  await login(page, 'administrativo');
  const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Hoja 1'), number = Number(String(Date.now()).slice(-9));
  sheet.addRow(['Fecha', 'Documento', 'Nº Documento', 'PROVEEDOR', 'DETALLE', ' Monto ', 'Tipo documento', 'bi', 'Unidad', 'Código del Proyecto', 'Código Contable', 'RUT', 'UNIDAD', 'ITEM', 'Situación de pago']);
  const row = (offset: number, amount: unknown) => sheet.addRow([new Date('2024-05-06T00:00:00Z'), 'SISTEMA DE COMPRAS', number + offset, 'PROVEEDOR FICTICIO', 'COMPRA IMPORTADA', amount, 'COTIZACIÓN', 'S/N', 270101, '0000000', 420405, null, 'FAMED', null, null]);
  row(0, 1000); row(1, 2500); row(2, 'sin monto');
  const file = { name: 'Registro de gastos.xlsx', mimeType: xlsxType, buffer: Buffer.from(await book.xlsx.writeBuffer()) };
  await page.goto('/administracion/compras');
  await page.getByRole('link', { name: 'Importar Excel', exact: true }).click();
  await page.getByLabel('Planilla del Registro de gastos').setInputFiles({ ...file, name: 'notas.txt' });
  await expect(page.getByRole('alert')).toContainText('Elige una planilla de Excel');
  await page.getByLabel('Planilla del Registro de gastos').setInputFiles(file);
  await expect(page.getByText('2 filas no traen situación de pago: quedarán como «Pendiente».')).toBeVisible();
  await page.getByRole('button', { name: /^Con errores/ }).click();
  await expect(page.getByRole('table')).toContainText('debe ser un número entero');
  await page.getByRole('button', { name: 'Importar 2 compras', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Se importaron 2 compras' })).toBeVisible();
  await page.getByRole('link', { name: 'Ver las compras' }).click();
  await expect(page.getByRole('link', { name: `Abrir la ficha de la compra ${number}` })).toBeVisible();
  await page.goto('/administracion/compras/importar');
  await page.getByLabel('Planilla del Registro de gastos').setInputFiles(file);
  await expect(page.getByRole('button', { name: 'Nada por importar', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: /^Ya registradas/ }).click();
  await expect(page.getByRole('table')).toContainText(String(number + 1));
});
