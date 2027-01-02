import { test, expect } from '@playwright/test';
import { login } from './support/browser.js';
import { manualPurchaseExample } from '../../packages/contracts/src/purchases/record-examples.js';
import { amountLabel } from '../../apps/web/src/features/compras/model/fields.js';

// A page can close while a repeated read is still being answered; that answer no longer matters.
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }));

test('Inicio coincide con compras y el «por pagar» se actualiza al guardar y pagar', async ({ page }) => {
  await login(page, 'administrativo');
  await expect(page.locator('.home-figures')).toBeVisible();
  const summary = async () => (await (await page.request.get('/api/v1/purchases/summary')).json()).data;
  const before = await summary();
  const input = structuredClone(manualPurchaseExample);
  input.operationId = crypto.randomUUID();
  input.record.requestNumber = 'HOME-' + crypto.randomUUID().slice(0, 8);
  input.record.recordDate = before.overview.registrationMonth + '-15';
  input.record.totalAmount = '9007199254740993';
  const saved = await page.request.post('/api/v1/purchases', { headers: { Origin: new URL(page.url()).origin }, data: input });
  expect(saved.status()).toBe(201);
  const card = (label: string) => page.locator('.home-figures > div').filter({ has: page.locator('dt').filter({ hasText: new RegExp('^' + label + '$') }) }).locator('dd').first();
  const yearDetail = page.locator('.home-figures > div').nth(0).locator('.home-figure__detail');
  const monthDetail = page.locator('.home-figures > div').nth(1).locator('.home-figure__detail');
  const purchases = (count: number) => `${count} ${count === 1 ? 'compra' : 'compras'}`;
  const nav = page.getByRole('navigation', { name: 'Sistemas administrativos' });
  const home = () => nav.getByRole('link', { name: 'Inicio', exact: true }).click();
  const yearPurchases = (count: number) => new RegExp(`^${purchases(count)}( · \\d+ proyectos?)?$`);
  const openRecord = async () => {
    await nav.getByRole('link', { name: 'Registro de compras', exact: true }).click();
    await page.getByLabel('Buscar compras', { exact: true }).fill(input.record.requestNumber);
    const row = page.getByRole('region', { name: 'Compras registradas', exact: true }).getByRole('row').filter({ hasText: input.record.requestNumber });
    await expect(row).toBeVisible();
    return row;
  };
  await openRecord();
  await home();
  await expect(yearDetail).toHaveText(yearPurchases(before.overview.registeredThisYear + 1));
  await expect(card('[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+')).toHaveText(amountLabel((BigInt(before.overview.documentTotalThisMonth) + BigInt(input.record.totalAmount)).toString()));
  await expect(monthDetail).toHaveText(purchases(before.overview.registeredThisMonth + 1));
  await expect(card('Gasto en \\d{4}')).toHaveText(amountLabel((BigInt(before.overview.documentTotalThisYear) + BigInt(input.record.totalAmount)).toString()));
  expect(await summary()).toMatchObject({ pending: before.pending + 1, pendingAmount: (BigInt(before.pendingAmount) + BigInt(input.record.totalAmount)).toString() });
  // «Últimas compras» opens the sheet on the left without leaving Inicio; editing from it comes back here.
  await home();
  await page.locator('.home-recent a').filter({ hasText: input.record.requestNumber }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toHaveClass(/purchase-sheet--left/);
  await expect(page).toHaveURL(/\/administracion\?compra=/);
  await sheet.getByRole('link', { name: 'Editar', exact: true }).click();
  await page.getByRole('link', { name: 'Volver a la compra', exact: true }).click();
  await expect(page).toHaveURL(/\/administracion\?compra=/);
  await sheet.getByRole('button', { name: 'Cerrar ficha', exact: true }).click();
  await expect(page).toHaveURL(/\/administracion$/);
  const row = await openRecord();
  await row.getByRole('button', { name: new RegExp(`^Situación de pago de ${input.record.requestNumber}: pendiente`) }).click();
  await expect(row.getByRole('button', { name: new RegExp(`^Situación de pago de ${input.record.requestNumber}: pagado`) })).toBeVisible();
  await home();
  // Pagarla no cambia lo gastado: sólo la saca del «por pagar».
  await expect(yearDetail).toHaveText(yearPurchases(before.overview.registeredThisYear + 1));
  await expect(card('[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+')).toHaveText(amountLabel((BigInt(before.overview.documentTotalThisMonth) + BigInt(input.record.totalAmount)).toString()));
  expect(await summary()).toMatchObject({ pending: before.pending, pendingAmount: before.pendingAmount });
});

test('Inicio muestra error y permite reintentar hasta un resumen vacío', async ({ page }) => {
  let unavailable = true;
  await page.route('**/api/v1/purchases/summary', route => route.fulfill({
    status: unavailable ? 503 : 200, contentType: 'application/json',
    body: JSON.stringify(unavailable ? { error: { code: 'SERVICE_UNAVAILABLE', message: 'Resumen temporalmente no disponible.', requestId: crypto.randomUUID() } }
      : { data: { requests: 0, pending: 0, currency: 'CLP', pendingAmount: '0', days: [], overview: { documentTotal: '0', documentTotalThisMonth: '0', registrationMonth: '2026-10', registeredThisYear: 0, registeredThisMonth: 0, sourceCounts: { manual: 0, image_capture: 0, contract_example: 0 }, registrationDays: [], recentRecords: [] } } }),
  }));
  await login(page, 'administrativo');
  await expect(page.getByRole('alert')).toContainText('Resumen temporalmente no disponible.');
  await expect(page.locator('.home-figures')).toHaveCount(0);
  unavailable = false;
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(page.locator('.home-figures')).toBeVisible();
  await expect(page.getByText(/^Aún no hay compras registradas en \d{4}\.$/)).toBeVisible();
  // The year and the month, each with its number of purchases.
  await expect(page.locator('.home-figures > div')).toHaveCount(2);
  await expect(page.locator('.home-figure__detail').filter({ hasText: /^0 compras$/ })).toHaveCount(2);
  await expect(page.locator('.home-figure__value').filter({ hasText: /^\$0$/ })).toHaveCount(1);
  // Inicio no longer shows Bienes: recent purchases sit beside the chart and the accounts take the space below.
  await expect(page.getByRole('heading', { name: 'Bienes', exact: true })).toHaveCount(0);
  await expect(page.getByText(/^Sin cuentas contables registradas en el año\.$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Últimas compras', exact: true })).toBeVisible();
  await expect(page.getByText('Aún no hay compras registradas.', { exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Módulos de Cenit' })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Sistemas administrativos' }).getByRole('link')).toHaveCount(4);
  await expect(page.locator('.home-figures')).not.toContainText(/ejemplos/);
  // Inicio offers the frequent task directly; manual registration stays inside Compras.
  await expect(page.getByRole('link', { name: 'Registrar capturas', exact: true })).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Registrar a mano/ })).toHaveCount(0);
});

test('los gráficos muestran detalles al interactuar y conservan sus cifras accesibles', async ({ page }) => {
  await page.route('**/api/v1/purchases/summary', async route => {
    const response = await route.fetch();
    const body = await response.json();
    const year = body.data.overview.registrationMonth.slice(0, 4);
    body.data.overview.registrationMonth = `${year}-03`;
    body.data.overview.monthlyTotals = Array.from({ length: 12 }, (_, index) => ({ month: `${year}-${String(index + 1).padStart(2, '0')}`, count: index < 3 ? index + 1 : 0, amount: ['100000', '450000', '200000'][index] ?? '0' }));
    body.data.overview.documentTypes = [{ documentType: 'FACTURA', count: 3, amount: '450000' }, { documentType: 'BOLETA', count: 1, amount: '200000' }];
    body.data.overview.lineTotal = '650000';
    body.data.overview.projects = [{ code: '20702029', name: 'Programa de especialidades', count: 3, amount: '450000', months: ['100000', '250000', '100000', ...Array(9).fill('0')] }, { code: null, name: null, count: 1, amount: '200000', months: ['0', '200000', ...Array(10).fill('0')] }];
    const zeros = Array(12).fill('0'), none = Array(12).fill(0);
    body.data.overview.accounts = [{ code: '410103', name: 'Remuneraciones Profesores Hora', count: 3, amount: '450000', months: ['100000', '350000', ...zeros.slice(2)], monthCounts: [1, 2, ...none.slice(2)] },
      { code: '420405', name: 'Comestibles y Bebidas', count: 1, amount: '200000', months: ['0', '0', '200000', ...zeros.slice(3)], monthCounts: [0, 0, 1, ...none.slice(3)] }];
    await route.fulfill({ response, json: body });
  });
  await login(page, 'administrativo');
  // Every month carries its figure, and each bar is exactly proportional to the largest month.
  const columns = page.locator('.home-chart__column');
  await expect(columns).toHaveCount(12);
  await expect(columns.nth(2)).toHaveClass(/is-current/);
  const compact = (value: number) => `$${new Intl.NumberFormat('es-CL', { notation: 'compact', maximumFractionDigits: 1 }).format(value)}`;
  await expect(columns.nth(1).locator('.home-chart__value')).toHaveText(compact(450000));
  await expect(columns.nth(2).locator('.home-chart__value')).toHaveText(compact(200000));
  const barHeight = (index: number) => columns.nth(index).locator('.home-chart__bar').evaluate(element => element.getBoundingClientRect().height);
  expect((await barHeight(1)) / (await barHeight(2))).toBeCloseTo(450000 / 200000, 1);
  expect((await barHeight(1)) / (await barHeight(0))).toBeCloseTo(450000 / 100000, 1);
  const table = page.getByRole('table', { name: 'Monto por mes' });
  await expect(table.getByRole('row')).toHaveCount(4);
  await expect(table.getByRole('row').nth(2)).toContainText(amountLabel('450000'));
  // The general Inicio no longer repeats a table per project (the picker opens each one): the year is split by account
  // into blocks whose area is their share, each one describing its account, amount and share for screen readers too.
  await expect(page.getByRole('columnheader', { name: 'Proyecto', exact: true })).toHaveCount(0);
  const accounts = page.getByRole('list', { name: 'Gasto por cuenta contable', exact: true }).getByRole('listitem');
  await expect(accounts).toHaveCount(2);
  await expect(accounts.first()).toContainText('Remuneraciones Profesores Hora');
  await expect(accounts.first()).toContainText(amountLabel('450000'));
  await expect(accounts.first()).toContainText('69%');
  const area = (index: number) => accounts.nth(index).evaluate(element => { const rect = element.getBoundingClientRect(); return rect.width * rect.height; });
  expect((await area(0)) / (await area(1))).toBeCloseTo(450000 / 200000, 1);
});

test('Inicio cabe en la ventana sin desplazar la página de 1280×720 a 2560×1440, en dos columnas', async ({ page }) => {
  await page.route('**/api/v1/purchases/capabilities', route => route.fulfill({ json: { data: { sheetsSyncEnabled: true } } }));
  await page.route('**/api/v1/purchases/sheets-sync*', route => route.fulfill({ json: { data: { status: 'pending', pending: 2, lastSyncedAt: '2026-10-22T14:00:00.000Z', url: 'https://docs.google.com/spreadsheets/d/qa_only/edit' } } }));
  await page.route('**/api/v1/purchases/summary', route => route.fulfill({ json: { data: {
    requests: 86, pending: 3, currency: 'CLP', pendingAmount: '1200000', days: [], overview: {
      documentTotal: '28000000', documentTotalThisMonth: '3520000', registrationMonth: '2026-10', registeredThisYear: 48, registeredThisMonth: 21,
      sourceCounts: { manual: 50, image_capture: 26, contract_example: 10 },
      registrationDays: Array.from({ length: 30 }, (_, index) => ({ date: new Date(Date.UTC(2026, 8, 23 + index)).toISOString().slice(0, 10), count: index % 4 })),
      year: '2026', availableYears: [2026, 2025], documentTotalThisYear: '28000000', lineTotal: '28000000', projectCount: 14,
      monthlyTotals: Array.from({ length: 12 }, (_, index) => ({ month: `2026-${String(index + 1).padStart(2, '0')}`, count: index < 10 ? 4 : 0, amount: index < 10 ? String(1500000 + index * 250000) : '0' })),
      // More projects and accounts than fit on a small window: each list scrolls inside itself.
      projects: Array.from({ length: 14 }, (_, index) => ({ code: String(99000100 + index), name: `Proyecto de prueba ${index + 1}`, count: 3, amount: String(2000000 - index * 100000), months: Array.from({ length: 12 }, (_, month) => month < 10 ? '150000' : '0') })),
      // As many accounts as the client has: the smaller ones continue in columns to the side.
      accounts: Array.from({ length: 35 }, (_, index) => ({ code: String(420100 + index), name: `Cuenta de prueba ${index + 1}`, count: 4, amount: String(index < 6 ? 3500000 - index * 400000 : 200000 - index * 4000),
        months: Array(12).fill('0'), monthCounts: Array(12).fill(0) })),
      recentRecords: Array.from({ length: 8 }, (_, index) => ({ id: `00000000-0000-4000-8000-0000000000${String(index).padStart(2, '0')}`, requestNumber: `QA-2026-0${String(index).padStart(2, '0')}`, description: 'MATERIALES PARA LABORATORIO DE NUTRICIÓN Y DIETÉTICA', sentDate: '2026-10-22', totalAmount: '1200000', createdAt: '2026-10-22T14:00:00.000Z', source: 'manual' })),
    },
  } } }));
  await page.setViewportSize({ width: 1280, height: 720 });
  await login(page, 'administrativo');
  await expect(page.locator('.home-figures > div').nth(0).locator('.home-figure__detail')).toHaveText('48 compras · 14 proyectos');
  // Descriptions stored in capitals read as normal text.
  await expect(page.locator('.home-recent strong').first()).toHaveText('Materiales para laboratorio de nutrición y dietética');
  await expect(page.locator('.home-figures > div').nth(1).locator('dd').first()).toHaveText(amountLabel('3520000'));
  await expect(page.getByRole('region', { name: 'Sincronización con Google Sheets' })).toContainText('Pendiente de sincronización');
  for (const [width, height] of [[1280, 720], [1366, 768], [1440, 900], [1920, 1080], [1920, 1090], [2560, 1440]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // The whole summary fits: only a list that has more rows than fit (loans, recent purchases) scrolls inside itself.
    await expect.poll(() => page.locator('.admin-content').evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
    // No list opens with a row cut in half, none leaves a blank gap under its last row, and none moves sideways.
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.home-fit__scroll')].every(list => {
      const box = list.parentElement!.getBoundingClientRect(), bottom = Math.min(list.getBoundingClientRect().bottom, box.bottom);
      const cut = [...list.querySelectorAll('[data-row]')].some(row => { const rect = row.getBoundingClientRect(); return rect.top < bottom - 1 && rect.bottom > bottom + 1; });
      const overflowing = list.scrollHeight > list.clientHeight + 1;
      return !cut && list.scrollWidth <= list.clientWidth && (!overflowing || box.bottom - list.getBoundingClientRect().bottom <= 1);
    }))).toBe(true);
    await expect(page.locator('.home-map__tile')).toHaveCount(35);
    // On a laptop screen the 35 accounts continue to the side; a larger window holds more of them, up to all at once.
    if (width <= 1440) await expect.poll(() => page.locator('.home-map__plot').evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
    const months = await page.locator('.home-chart__months').boundingBox(), mapHeading = await page.locator('.home-map .home-heading').boundingBox();
    expect(months!.y + months!.height).toBeLessThanOrEqual(mapHeading!.y);
    // Every account block shows only what fits in it: nothing spills out of its tile at any window size.
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.home-map__tile')].every(tile => tile.scrollHeight <= tile.clientHeight + 1 && tile.scrollWidth <= tile.clientWidth + 1))).toBe(true);
    // Spending and recent purchases sit side by side on top; the accounts take the whole width below them.
    const spend = await page.locator('.home-spend').boundingBox(), rail = await page.locator('.home-rail').boundingBox(), map = await page.locator('.home-map').boundingBox();
    expect(rail!.x).toBeGreaterThan(spend!.x + spend!.width);
    expect(rail!.width).toBeGreaterThanOrEqual(340);
    expect(map!.y).toBeGreaterThan(rail!.y + rail!.height);
    expect(map!.width).toBeGreaterThan(spend!.width + rail!.width);
  }
  // The search does not filter: it keeps every account, marks the match and brings it into view.
  const search = page.getByLabel('Buscar cuenta por nombre o código', { exact: true });
  await search.fill('prueba 35');
  await expect(page.locator('.home-map__tile')).toHaveCount(35);
  await expect(page.locator('.home-map__tile.is-match')).toHaveCount(1);
  await expect(page.locator('.home-map__tile.is-target')).toBeInViewport();
  await expect(page.locator('.home-map__found')).toHaveText('1 de 1');
  await search.fill('420105');
  await expect(page.locator('.home-map__tile.is-target')).toContainText('Cuenta de prueba 6');
  await expect(page.locator('.home-map__tile.is-target')).toBeInViewport();
  await search.press('Escape');
  await expect(page.locator('.home-map__tile.is-dim')).toHaveCount(0);
});

test('Inicio por cuenta: la ficha lista sus compras, muestra la elegida al lado y el mes filtra la vista', async ({ page }) => {
  await login(page, 'administrativo');
  const origin = new URL(page.url()).origin;
  // Un año propio para no mezclar cifras con las demás pruebas; las compras se eliminan al terminar.
  const create = async (accountingCode: string | null, month: string, amount: string) => {
    const input = structuredClone(manualPurchaseExample);
    input.operationId = crypto.randomUUID();
    Object.assign(input.record, { requestNumber: 'CTA-' + crypto.randomUUID().slice(0, 8), recordDate: `2031-${month}-10`, totalAmount: amount, accountingCode });
    const response = await page.request.post('/api/v1/purchases', { headers: { Origin: origin }, data: input });
    expect(response.status()).toBe(201);
    return (await response.json()).data as { id: string; version: number; record: { requestNumber: string } };
  };
  const saved = [await create('410103', '03', '700000'), await create('410103', '04', '100000'), await create('420405', '04', '300000'), await create(null, '04', '50000')];
  try {
    await page.goto('/administracion?year=2031');
    const tiles = page.getByRole('list', { name: 'Gasto por cuenta contable', exact: true }).getByRole('button');
    await expect(tiles).toHaveCount(3);
    await tiles.filter({ hasText: '410103' }).click();
    await expect(page).toHaveURL(/cuenta=410103/);
    const sheet = page.getByRole('dialog');
    const rows = sheet.locator('.home-account__list button');
    await expect(rows).toHaveCount(2);
    // Elegir una compra la muestra al lado, sin salir de Inicio.
    await rows.filter({ hasText: saved[0]!.record.requestNumber }).click();
    await expect(page.locator('.side-peek')).toBeVisible();
    await expect(page.locator('.side-peek')).toContainText(amountLabel('700000'));
    // La tarjeta no cambia de alto al pasar a otra compra: nada crece hacia abajo.
    const height = () => page.locator('.side-peek').evaluate(element => (element as HTMLElement).offsetHeight);
    const tall = await height();
    await rows.filter({ hasText: saved[1]!.record.requestNumber }).click();
    await expect(page.locator('.side-peek')).toContainText(amountLabel('100000'));
    expect(await height()).toBe(tall);
    await rows.filter({ hasText: saved[0]!.record.requestNumber }).click();
    await expect(page.locator('.side-peek')).toContainText(amountLabel('700000'));
    await expect(page).toHaveURL(/\/administracion\?year=2031&cuenta=410103$/);
    // Se paga y se deja pendiente desde la misma tarjeta; la lista lo refleja.
    const card = page.locator('.side-peek'), state = rows.filter({ hasText: saved[0]!.record.requestNumber }).locator('span');
    await card.getByRole('button', { name: 'Marcar como pagado', exact: true }).click();
    await expect(state).toHaveText('Pagado');
    await card.getByRole('button', { name: 'Volver a pendiente', exact: true }).click();
    await expect(state).toHaveText('Pendiente');
    // «Editar» abre el formulario y volver deja la cuenta abierta con la compra al lado.
    await card.getByRole('link', { name: 'Editar', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Editar compra', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Volver a la compra', exact: true }).click();
    await expect(page).toHaveURL(/\/administracion\?year=2031&cuenta=410103$/);
    await expect(card).toContainText(saved[0]!.record.requestNumber);
    // ← y → del teclado recorren las cuentas, como las flechas de la ficha, también varias veces seguidas y con la
    // compra abierta al lado. Se espera la ficha nueva: la dirección cambia un instante antes que ella.
    for (const [key, place] of [['ArrowRight', '2 de 3'], ['ArrowRight', '3 de 3'], ['ArrowLeft', '2 de 3'], ['ArrowLeft', '1 de 3']] as const) {
      await page.keyboard.press(key);
      await expect(sheet.locator('.purchase-sheet__nav')).toContainText(place);
      // La cabecera toma el color del bloque de la cuenta que se está mirando (cambia con una transición corta).
      const paint = (selector: string) => page.locator(selector).first().evaluate(element => getComputedStyle(element).backgroundColor);
      await expect.poll(async () => await paint('.home-sheet--account .purchase-sheet__header') === await paint('.home-map__tile[aria-current="true"]')).toBe(true);
    }
    await expect(page).toHaveURL(/cuenta=410103/);
    await rows.filter({ hasText: saved[0]!.record.requestNumber }).click();
    await expect(page.locator('.side-peek')).toContainText(amountLabel('700000'));
    // Escape cierra primero la compra y después la cuenta.
    await page.keyboard.press('Escape');
    await expect(page.locator('.side-peek')).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/\/administracion\?year=2031$/);
    // La cuenta sin código también abre sus compras.
    await tiles.filter({ hasText: 'Sin cuenta contable' }).click();
    await expect(sheet.locator('.home-account__list button')).toHaveCount(1);
    await sheet.getByRole('button', { name: 'Cerrar ficha', exact: true }).click();
    // El mes elegido en el gráfico manda en las cifras, los bloques, las compras y la ficha.
    await page.getByRole('button', { name: /^Ver abril: / }).click();
    // El total del año se mantiene; sólo cambia el bloque del mes.
    await expect(page.locator('.home-figure--main')).toContainText('Gasto en 2031');
    await expect(page.locator('.home-figure--month dt')).toHaveText('Abril');
    await expect(page.locator('.home-figure--month .home-figure__value')).toHaveText(amountLabel('450000'));
    await expect(page.getByRole('heading', { name: 'Compras de abril', exact: true })).toBeVisible();
    await expect(page.locator('.home-recent li')).toHaveCount(3);
    await tiles.filter({ hasText: '410103' }).click();
    await expect(sheet.locator('.home-account__list button')).toHaveCount(1);
    await sheet.getByRole('button', { name: 'Cerrar ficha', exact: true }).click();
    await page.getByRole('button', { name: 'Quitar el filtro de Abril', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Últimas compras', exact: true })).toBeVisible();
  } finally {
    for (const record of saved) {
      // Pagarla y editarla cambian la versión.
      const current = (await (await page.request.get(`/api/v1/purchases/${record.id}`)).json()).data as { version: number };
      await page.request.delete(`/api/v1/purchases/${record.id}`, { headers: { Origin: origin }, data: { expectedVersion: current.version } });
    }
  }
});

test('Inicio por proyecto: toda la fila abre la compra y las migas vuelven al resumen general del mismo año', async ({ page }) => {
  const purchaseId = '00000000-0000-4000-8000-000000000101';
  await page.route('**/api/v1/purchases/projects/99000002*', route => route.fulfill({ json: { data: {
    code: '99000002', name: 'Proyecto de prueba', inCatalog: true, year: '2026', availableYears: [2026], count: 1, amount: '1200000', lineCount: 1, linesWithoutAmount: 0,
    yearLineTotal: '4800000', providerCount: 12, units: [{ code: '990101', name: 'Unidad de prueba', count: 1, amount: '1200000' }],
    accounts: ['420405', '420401', '420105', '420632'].map(code => ({ code, name: `Cuenta contable de prueba ${code}`, count: 1, amount: '300000' })),
    providers: [{ name: 'Proveedor de prueba', count: 1, amount: '600000' }, ...Array.from({ length: 11 }, (_, index) => ({ name: `Proveedor ficticio ${index + 1}`, count: 0, amount: '50000' }))],
    monthlyTotals: Array.from({ length: 12 }, (_, index) => ({ month: `2026-${String(index + 1).padStart(2, '0')}`, count: index === 9 ? 1 : 0, amount: index === 9 ? '1200000' : '0' })),
    purchases: [{ id: purchaseId, requestNumber: 'QA-PROY-01', sentDate: '2026-10-22', description: 'Materiales de laboratorio', provider: 'Proveedor de prueba', accountingCode: '420405', accountName: 'Comestibles y Bebidas', documentType: 'FACTURA', amount: '1200000' }],
    lastSentDate: '2026-10-22',
  } } }));
  await login(page, 'administrativo');
  await page.goto('/administracion?year=2026&project=99000002');
  await expect(page.getByRole('heading', { level: 1, name: 'Proyecto de prueba' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Unidades del proyecto' })).toContainText('990101');
  // Clicking anywhere on the row (here, the provider) opens the purchase; the number stays the keyboard link.
  const purchases = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Proveedor', exact: true }) });
  await expect(purchases.getByRole('link', { name: 'Abrir la compra QA-PROY-01 de Proveedor de prueba', exact: true })).toBeVisible();
  await purchases.getByText('Proveedor de prueba', { exact: true }).click();
  // The sheet opens over the project itself, on the right, and closing it gives the focus back to the row.
  await expect(page).toHaveURL(new RegExp(`/administracion\\?year=2026&project=99000002&compra=${purchaseId}$`));
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet).not.toHaveClass(/purchase-sheet--left/);
  await sheet.getByRole('button', { name: 'Cerrar ficha', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page).toHaveURL(/\/administracion\?year=2026&project=99000002$/);
  const opener = purchases.getByRole('link', { name: 'Abrir la compra QA-PROY-01 de Proveedor de prueba', exact: true });
  await expect(opener).toBeFocused();
  // With the mouse the focus comes back without a ring; keyboard navigation shows it again.
  await expect(opener).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(opener).toHaveCSS('outline-style', 'solid');
  // Four figures and two rows of cards aligned at two thirds and one third; the page itself never scrolls.
  await expect(page.locator('.home-kpis > div')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Quitar el filtro de proyecto' })).toHaveCount(0);
  for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    await expect.poll(() => page.locator('.admin-content').evaluate(element => element.scrollHeight <= element.clientHeight + 1 && element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    // Una lista que no cabe desplaza dentro de su tarjeta y su contenido no toca la barra.
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.home-project .home-fit__scroll')]
      .every(list => list.scrollHeight <= list.clientHeight + 1 || parseFloat(getComputedStyle(list).paddingRight) >= 12))).toBe(true);
    const [chart, list] = await Promise.all(['chart', 'list'].map(row => page.locator(`.home-project__row--${row} > section`).first().boundingBox()));
    expect(Math.abs(chart!.width - list!.width)).toBeLessThanOrEqual(1);
  }
  // Every account and provider is listed, even the ones that only show after scrolling.
  await expect(page.getByRole('region', { name: 'Gasto del proyecto por cuenta contable' }).getByRole('listitem')).toHaveCount(4);
  await expect(page.getByRole('region', { name: 'Proveedores con más gasto' }).getByRole('listitem')).toHaveCount(12);
  // The project summary reads as its own screen: the breadcrumb goes back to the general Inicio, keeping the year.
  await page.getByRole('navigation', { name: 'Ubicación' }).getByRole('link', { name: 'Inicio', exact: true }).click();
  await expect(page).toHaveURL(/\/administracion\?year=2026$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Inicio', exact: true })).toBeVisible();
});

test('Inicio por proyecto sin compras: el recuadro llena el alto y ofrece registrar u otro proyecto', async ({ page }) => {
  await page.route('**/api/v1/purchases/projects/99000003*', route => route.fulfill({ json: { data: {
    code: '99000003', name: 'Proyecto sin movimiento', inCatalog: true, year: '2026', availableYears: [2026], count: 0, amount: '0', lineCount: 0, linesWithoutAmount: 0,
    yearLineTotal: '4800000', providerCount: 0, units: [], accounts: [], providers: [],
    monthlyTotals: Array.from({ length: 12 }, (_, index) => ({ month: `2026-${String(index + 1).padStart(2, '0')}`, count: 0, amount: '0' })), purchases: [], lastSentDate: null,
  } } }));
  await page.route('**/api/v1/purchases/projects?*', route => route.fulfill({ json: { data: { year: '2026', projects: [
    { code: '99000002', name: 'Proyecto con gasto', units: [], inCatalog: true, count: 2, amount: '1200000' },
  ] } } }));
  await login(page, 'administrativo');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/administracion?year=2026&project=99000003');
  await expect(page.getByRole('heading', { level: 2, name: /no tiene compras en 2026|aún no tiene compras en 2026/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver compras' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Registrar capturas', exact: true })).toBeVisible();
  const [box, content] = await Promise.all([page.locator('.home-project-empty').boundingBox(), page.locator('.admin-content').boundingBox()]);
  expect(content!.y + content!.height - (box!.y + box!.height)).toBeLessThanOrEqual(24);
  await page.getByRole('link', { name: /Proyecto con gasto/ }).click();
  await expect(page).toHaveURL(/year=2026&project=99000002$/);
});
