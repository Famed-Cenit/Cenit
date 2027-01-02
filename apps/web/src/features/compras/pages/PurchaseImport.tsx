import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check';
import { InfoIcon } from '@phosphor-icons/react/dist/csr/Info';
import { MicrosoftExcelLogoIcon } from '@phosphor-icons/react/dist/csr/MicrosoftExcelLogo';
import { WarningCircleIcon } from '@phosphor-icons/react/dist/csr/WarningCircle';
import { IMPORT_LIMITS, type ImportPreview, type ImportResult, type ImportRow, type ImportStatus } from '@cenit/contracts/purchases';
import { errorCode, importPurchases, previewPurchaseImport } from '../api/purchases.js';
import { amountLabel, dateLabel, purchasesLabel } from '../model/fields.js';
import { DropPanel, useFileDrop } from '../components/FileDrop.js';
import { usePurchaseReturnTo } from '../model/location.js';
import { BackTitle } from '../../../shared/components/BackTitle.js';
import { DataList, TwoLines, type DataColumn } from '../../../shared/components/DataList.js';
import { EmptyPanel } from '../../../shared/components/EmptyPanel.js';
import { PageControl, Paginacion } from '../../../shared/components/Paginacion.js';
import { useGuardedLink, useProtectUnsavedChanges } from '../../../shared/components/UnsavedChanges.js';
import { companyName, sentenceCase } from '../../../shared/lib/text-case.js';
import '../records.css';

type Review = { file: Blob; name: string; operationId: string; preview: ImportPreview };
const tabs: { status: ImportStatus; label: string; help: string }[] = [
  { status: 'new', label: 'Nuevas', help: 'Se registrarán en Cenit.' },
  { status: 'repeated', label: 'Posibles repetidas', help: 'Coinciden con otra compra. Marca sólo las que sean compras distintas.' },
  { status: 'invalid', label: 'Con errores', help: 'No se importarán. Corrígelas en la planilla y vuelve a subirla: lo ya importado no se repite.' },
  { status: 'registered', label: 'Ya registradas', help: 'Están en Cenit con los mismos datos. No se vuelven a guardar.' },
];
const rowsWithout = (count: number, field: string, value: string) => `${count.toLocaleString('es-CL')} ${count === 1 ? `fila no trae ${field}: quedará` : `filas no traen ${field}: quedarán`} como «${value}».`;
const shownDate = (value: string | null) => !value ? 'Sin fecha' : /^\d{4}-\d{2}-\d{2}$/.test(value) ? dateLabel(value) : value;
const shownAmount = (value: string | null) => !value ? 'Sin monto' : /^\d+$/.test(value) ? amountLabel(value) : value;

/** Trae al registro la planilla de la Facultad. Primero muestra qué se va a guardar; nada se escribe hasta confirmar. */
export function PurchaseImport() {
  const returnTo = usePurchaseReturnTo(), client = useQueryClient();
  const heading = useRef<HTMLHeadingElement>(null), controller = useRef<AbortController | null>(null);
  const [review, setReview] = useState<Review | null>(null), [reading, setReading] = useState(false), [error, setError] = useState('');
  const [status, setStatus] = useState<ImportStatus>('new'), [accepted, setAccepted] = useState<ReadonlySet<number>>(new Set());
  const [page, setPage] = useState(1), [pageSize, setPageSize] = useState(20), [done, setDone] = useState<ImportResult | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { if (review || done) heading.current?.focus({ preventScroll: true }); }, [review, done]);

  async function inspect(file: Blob, name: string) {
    controller.current?.abort();
    const current = new AbortController(); controller.current = current;
    setReading(true); setError('');
    try {
      // Se guarda una copia en memoria: lo que se importa es exactamente lo que se revisó, aunque el archivo cambie después.
      const copy = new Blob([await file.arrayBuffer()]);
      const { data } = await previewPurchaseImport(copy, current.signal);
      if (current.signal.aborted) return;
      setReview({ file: copy, name, operationId: crypto.randomUUID(), preview: data });
      setAccepted(new Set()); setPage(1);
      setStatus(tabs.find(tab => data.counts[tab.status] > 0)?.status ?? 'new');
    } catch (problem) {
      if (!current.signal.aborted) setError(problem instanceof Error ? problem.message : 'No se pudo leer la planilla.');
    } finally { if (!current.signal.aborted) setReading(false); }
  }
  function choose(files: File[]) {
    const file = files[0];
    if (!file || reading) return;
    if (files.length > 1) setError('Sube una planilla a la vez.');
    else if (!/\.xlsx$/i.test(file.name)) setError('Elige una planilla de Excel (.xlsx). Si la tienes en Google Sheets, descárgala como Microsoft Excel.');
    else if (file.size > IMPORT_LIMITS.maxBytes) setError('La planilla supera 5 MB. Divídela en archivos más pequeños.');
    else void inspect(file, file.name);
  }
  const mutation = useMutation({ mutationFn: importPurchases, onSuccess: ({ data }) => {
    void client.invalidateQueries({ queryKey: ['purchases'] });
    setDone(data); setReview(null);
    toast.success(data.created === 1 ? 'Compra importada' : 'Compras importadas', { description: `${purchasesLabel(data.created)} en el registro` });
  } });
  useProtectUnsavedChanges(!!review && !mutation.isPending, mutation.isPending, () => {});
  const back = { to: returnTo, label: 'Volver al registro', onClick: useGuardedLink() };
  const drop = useFileDrop({ label: 'Planilla del Registro de gastos', accept: '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', onFiles: choose });
  const alert = error && <p className="capture-notice" role="alert"><WarningCircleIcon size={18} aria-hidden="true" /><span>{error}</span></p>;

  if (done) {
    const year = done.dateFrom.slice(0, 4), range = year === done.dateTo.slice(0, 4) ? { dateFrom: `${year}-01-01`, dateTo: `${year}-12-31` } : { dateFrom: done.dateFrom, dateTo: done.dateTo };
    return <section className="purchase-records capture-start admin-fill">
      <BackTitle {...back} title="Importar planilla" />
      <EmptyPanel headingRef={heading} icon={<CheckIcon size={26} weight="bold" aria-hidden="true" />}
        title={done.created === 1 ? 'Se importó 1 compra' : `Se importaron ${purchasesLabel(done.created)}`}
        text={<>Van del {dateLabel(done.dateFrom)} al {dateLabel(done.dateTo)} y ya cuentan en Inicio y en el registro.</>}
        actions={<>
          <Link className="cenit-button cenit-button--primary" to={`/administracion/compras?${new URLSearchParams(range)}`}>Ver las compras</Link>
          <button type="button" className="cenit-button" onClick={() => { setDone(null); mutation.reset(); }}>Importar otra planilla</button>
        </>} />
    </section>;
  }

  if (!review) return <section className="purchase-records capture-start admin-fill">
    {drop.picker}
    <BackTitle {...back} title="Importar planilla"><p>Sube el Registro de gastos de la Facultad y Cenit trae sus compras. Antes de guardar verás cuáles son nuevas y cuáles ya están.</p></BackTitle>
    {alert}
    <DropPanel drop={drop} busy={reading}
      icon={<MicrosoftExcelLogoIcon size={26} aria-hidden="true" />}
      title={reading ? 'Leyendo la planilla…' : 'Arrastra aquí tu planilla'}
      text={<>Un archivo de Excel (.xlsx), hasta 5 MB.<br />Con los mismos encabezados que ya usas.</>}
      actions={<button type="button" className="cenit-button cenit-button--primary" disabled={reading}>Elegir planilla</button>}
      steps={[{ title: 'Sube tu planilla', text: 'La misma de siempre, sin cambiarle nada.' },
        { title: 'Revisa lo que encontró', text: 'Las compras nuevas, las repetidas y las que tienen un error.' },
        { title: 'Importa', text: 'Se guardan todas juntas. Si la subes otra vez, no se duplican.' }]} />
  </section>;

  const { preview } = review, { counts, defaults, missingColumns } = preview;
  const total = counts.new + accepted.size, visible = tabs.filter(tab => counts[tab.status] > 0), current = tabs.find(tab => tab.status === status)!;
  const list = preview.rows.filter(row => row.status === status), lastPage = Math.max(1, Math.ceil(list.length / pageSize)), shownPage = Math.min(page, lastPage);
  const several = new Set(preview.rows.map(row => row.sheet)).size > 1;
  const toggle = (id: number) => setAccepted(previous => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; });
  const withNotes = status === 'repeated' || status === 'invalid';
  const columns: DataColumn<ImportRow>[] = [
    ...(status === 'repeated' ? [{ key: 'pick', header: 'Importar', headerHidden: true, track: '28px', cell: (row: ImportRow) => <input className="purchase-import__check" type="checkbox" checked={accepted.has(row.id)} disabled={mutation.isPending}
      onChange={() => toggle(row.id)} aria-label={`Importar igual la fila ${row.row}, Nº Documento ${row.requestNumber}`} /> }] : []),
    { key: 'row', header: 'Fila', track: several ? '130px' : '52px', cell: row => several ? <TwoLines main={row.row} sub={row.sheet} /> : row.row },
    { key: 'date', header: 'Fecha', track: '96px', cell: row => shownDate(row.recordDate) },
    { key: 'number', header: 'Nº Documento', track: '112px', rowHeader: true, cell: row => row.requestNumber ?? 'Sin número' },
    { key: 'provider', header: 'Proveedor y detalle', cell: row => <TwoLines main={row.provider ? companyName(row.provider) : 'Sin proveedor'} sub={row.description ? sentenceCase(row.description) : 'Sin detalle'} /> },
    ...(withNotes ? [{ key: 'notes', header: status === 'invalid' ? 'Qué corregir' : 'Coincidencia', className: 'purchase-import__notes', cell: (row: ImportRow) => row.notes.join(' ') }] : []),
    { key: 'amount', header: 'Monto', track: '128px', align: 'end', cell: row => <span className="data-strong">{shownAmount(row.totalAmount)}</span> },
  ];
  const pager = { title: current.label, page: shownPage, pageSize, total: list.length, updating: false, setPage, setPageSize: (size: number) => { setPageSize(size); setPage(1); } };
  const warnings = [
    ...(missingColumns.length ? [`La planilla no trae ${missingColumns.length === 1 ? 'la columna' : 'las columnas'} ${missingColumns.map(name => `«${name}»`).join(', ')}.`] : []),
    ...(defaults.paymentSituation ? [rowsWithout(defaults.paymentSituation, 'situación de pago', 'Pendiente')] : []),
    ...(defaults.document ? [rowsWithout(defaults.document, 'documento', 'Sistema de compras')] : []),
  ];
  const changed = errorCode(mutation.error) === 'IMPORT_CHANGED';
  return <section className="purchase-records purchase-import cenit-page-enter" aria-busy={mutation.isPending}>
    {drop.picker}
    <div className="purchase-page-heading"><BackTitle {...back} title="Importar planilla"><p>{review.name}</p></BackTitle>
      <div className="purchase-heading-actions">
        <button type="button" className="cenit-button" disabled={mutation.isPending || reading} onClick={drop.open}>{reading ? 'Leyendo…' : 'Elegir otra'}</button>
        <button type="button" className="cenit-button cenit-button--primary" disabled={!total || mutation.isPending || reading || changed}
          onClick={() => mutation.mutate({ file: review.file, operationId: review.operationId, expectedNew: counts.new, accepted: [...accepted].sort((a, b) => a - b) })}>
          {mutation.isPending ? 'Importando…' : total ? `Importar ${purchasesLabel(total)}` : 'Nada por importar'}</button>
      </div>
    </div>
    {alert}
    {mutation.isError && <div className="capture-notice" role="alert"><WarningCircleIcon size={18} aria-hidden="true" /><span>{mutation.error.message}{!changed && ' Puedes intentarlo otra vez: ninguna compra se duplicará.'}</span>
      {changed && <button type="button" className="cenit-button" disabled={reading} onClick={() => { mutation.reset(); void inspect(review.file, review.name); }}>Revisar otra vez</button>}</div>}
    {warnings.length > 0 && <div className="cenit-notice purchase-import__notice"><InfoIcon size={18} aria-hidden="true" /><div>{warnings.map(text => <p key={text}>{text}</p>)}</div></div>}
    <div className="purchase-list-heading">
      <h2 className="data-list__sr" ref={heading} tabIndex={-1}>{`Revisión de la planilla: ${purchasesLabel(counts.new)} por importar`}</h2>
      <div className="purchase-segmented" role="group" aria-label="Filas de la planilla">{visible.map(tab => <button key={tab.status} type="button" aria-pressed={tab.status === status}
        onClick={() => { setStatus(tab.status); setPage(1); }}>{tab.label}<span className="purchase-count">{counts[tab.status].toLocaleString('es-CL')}</span></button>)}</div>
      <div className="purchase-list-heading__end">
        {status === 'new' && <span className="purchase-total">Total <strong>{amountLabel(preview.newTotal)}</strong></span>}
        {list.length > pageSize && <PageControl {...pager} menuSide="bottom" />}
      </div>
    </div>
    <p className="purchase-import__help">{current.help}</p>
    <DataList label={current.label} className="purchase-import__list" columns={columns} rowKey={row => String(row.id)}
      sections={[{ key: status, groups: [{ key: status, rows: list.slice((shownPage - 1) * pageSize, shownPage * pageSize) }] }]} />
    {list.length > pageSize && <Paginacion {...pager} />}
  </section>;
}
