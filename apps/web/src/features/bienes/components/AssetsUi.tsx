import { useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { PlusIcon } from '@phosphor-icons/react/dist/csr/Plus';
import { DownloadSimpleIcon } from '@phosphor-icons/react/dist/csr/DownloadSimple';
import { HandArrowDownIcon } from '@phosphor-icons/react/dist/csr/HandArrowDown';
import { ArrowsLeftRightIcon } from '@phosphor-icons/react/dist/csr/ArrowsLeftRight';
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft';
import type { AssetFormOptions, AssetKind, AssetStatus } from '@cenit/contracts/assets';
import { downloadPdf, getAssetFormOptions, getAssetSummary } from '../api/assets.js';
import { initials, statuses } from '../model/labels.js';
import { assetIcon } from '../model/icons.js';
import { rutaListadoBienes, rutasBienes } from '../model/routes.js';
import { Combobox } from '../../../shared/components/Combobox.js';
import { DateField } from '../../../shared/components/DateField.js';
import { LoadingLabel, Skeleton, TableSkeleton } from '../../../shared/components/Skeleton.js';
import { useArrival } from '../../../shared/lib/use-enter-on-change.js';
import { HttpError } from '../../../shared/lib/http.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';
import { isValidRut } from '@cenit/contracts/academic';
import { formatField, formatRut } from '../../personal/model/format.js';

export const summaryKey = ['assets', 'summary'] as const;
export function useAssetSummary() {
  return useQuery({ queryKey: summaryKey, queryFn: ({ signal }) => getAssetSummary(signal), refetchOnMount: 'always' });
}

export function useAssetFormOptions() {
  return useQuery({ queryKey: ['assets', 'form-options'], queryFn: ({ signal }) => getAssetFormOptions(signal) }).data;
}

export function assetOptionValues(options: AssetFormOptions | undefined, kind: AssetKind, field: AssetFormOptions['attributes'][number]['field']) {
  return (options?.attributes ?? []).filter(option => option.kind === kind && option.field === field).map(option => option.value);
}

// Encabezado común de las cuatro vistas: título, acciones y pestañas. A la derecha de las pestañas va la herramienta de la vista
// (la búsqueda del inventario); los préstamos vencidos se anuncian en su pestaña.
export function AssetsHeader({ actions, tools }: { actions?: ReactNode; tools?: ReactNode }) {
  const summaryQuery = useAssetSummary(), summary = summaryQuery.data, pathname = useLocation().pathname;
  // Con una ficha abierta (/entregas/:id) la pestaña sigue siendo la de su listado.
  const path = rutaListadoBienes(pathname) ?? pathname;
  const tabs = [
    { to: rutasBienes.inventario.path, label: 'Inventario', count: summary?.total },
    { to: rutasBienes.entregas.path, label: 'Entregas', count: summary?.deliveries },
    { to: rutasBienes.prestamos.path, label: 'Préstamos', count: summary && (summary.overdue ? `${summary.overdue} ${summary.overdue === 1 ? 'vencido' : 'vencidos'}` : summary.loans), tone: summary?.overdue ? 'late' : '' },
    { to: rutasBienes.responsables.path, label: 'Responsables', count: summary?.people, tone: summary?.peopleReview ? 'warn' : '' },
  ];
  return <>
    <header className="assets-heading">
      <div><h1>Bienes</h1><p>Inventario de la Facultad, de un vistazo.</p></div>
      <div className="assets-actions" key={path}>{actions ?? <>
        <Link className="cenit-button" to={rutasBienes.nuevaEntrega.path}><HandArrowDownIcon size={16} aria-hidden="true" />Nueva entrega</Link>
        <Link className="cenit-button" to={rutasBienes.nuevoPrestamo.path}><ArrowsLeftRightIcon size={16} aria-hidden="true" />Nuevo préstamo</Link>
        <Link className="cenit-button cenit-button--primary" to={rutasBienes.nuevoBien.path}><PlusIcon size={16} aria-hidden="true" />Registrar bien</Link>
      </>}</div>
    </header>
    {summaryQuery.isPending && <LoadingLabel>Cargando el resumen de bienes…</LoadingLabel>}
    <div className="assets-tabbar">
      <nav className="assets-tabs" aria-label="Secciones de Bienes">
        {tabs.map(tab => <Link key={tab.to} to={tab.to} aria-current={path === tab.to ? 'page' : undefined}>
          {tab.label}{tab.count !== undefined ? <span className={`assets-count${tab.tone ? ` assets-count--${tab.tone}` : ''}`}>{tab.count}</span> : summaryQuery.isPending && <Skeleton className="assets-count" width="1.6rem" height="1.55em" />}
        </Link>)}
      </nav>
      {tools && <div className="assets-tabbar__tools">{tools}</div>}
    </div>
  </>;
}

/** Cuadro con el ícono del bien (sugerido por su descripción). En rojo cuando su préstamo está vencido. */
export function AssetTile({ description, kind, size = 'md', late = false }: { description: string; kind?: AssetKind; size?: 'sm' | 'md' | 'lg'; late?: boolean }) {
  const Icon = assetIcon(description, kind);
  return <span className={`assets-icon assets-icon--${size}${late ? ' assets-icon--late' : ''}`} aria-hidden="true"><Icon size={{ sm: 18, md: 20, lg: 30 }[size]} weight="duotone" /></span>;
}

export function StatusChip({ status }: { status: AssetStatus }) {
  return <span className={`assets-chip assets-chip--${statuses[status].tone}`}>{statuses[status].label}</span>;
}
export function Avatar({ name, inactive = false }: { name: string; inactive?: boolean }) {
  return <span className={`assets-avatar${inactive ? ' assets-avatar--inactive' : ''}`} aria-hidden="true">{initials(name)}</span>;
}
export function BackLink({ to = rutasBienes.inventario.path, children = 'Volver a Bienes' }: { to?: string; children?: ReactNode }) {
  return <Link className="assets-back" to={to}><ArrowLeftIcon size={14} aria-hidden="true" />{children}</Link>;
}
export function LoadState({ query, label, columns }: { query: { isPending: boolean; isError: boolean; error: Error | null; refetch: () => unknown }; label: string; columns?: number[] }) {
  const arrived = useArrival(query.isPending);
  if (query.isPending) return <>
    <LoadingLabel>{`Cargando ${label}…`}</LoadingLabel>
    {columns ? <TableSkeleton className="assets-table-wrap assets-table-loading" columns={columns} /> : <div className="assets-loading" aria-hidden="true">
      <Skeleton width="15rem" height="34px" /><Skeleton width="23rem" />
      <div className="assets-layout">{[0, 1].map(index => <div className="assets-card assets-loading__card" key={index}>
        <Skeleton width="9rem" height="22px" /><Skeleton /><Skeleton width="75%" /><Skeleton width="55%" />
      </div>)}</div>
    </div>}
  </>;
  if (query.isError) return <div className="assets-state" role="alert"><p>{query.error?.message}</p><button type="button" className="cenit-button" onClick={() => { void query.refetch(); }}>Reintentar</button></div>;
  // La marca hace entrar suave lo que viene a continuación, sólo si antes hubo que esperar.
  return arrived ? <span className="cenit-arrival" hidden /> : null;
}

/** Botón que pide el PDF al servidor y lo descarga; informa el error junto al botón. */
export function PdfButton({ path, fileName, children, primary = false }: { path: string; fileName: string; children: ReactNode; primary?: boolean }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function run() {
    setBusy(true); setError('');
    try { await downloadPdf(path, fileName); } catch (cause) { setError(cause instanceof HttpError ? cause.message : 'No pudimos preparar el documento.'); } finally { setBusy(false); }
  }
  return <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-end' }}>
    <button type="button" className={`cenit-button${primary ? ' cenit-button--primary' : ''}`} onClick={() => { void run(); }} disabled={busy} aria-busy={busy}>
      <DownloadSimpleIcon size={16} aria-hidden="true" />{busy ? 'Preparando…' : children}
    </button>
    {error && <span className="assets-error" role="alert">{error}</span>}
  </span>;
}

// Campo de texto simple con etiqueta, ayuda y error; con `suggestions`, sugiere valores con la lista de la app (se puede escribir otro).
export function TextField({ id, label, value, onChange, optional, hint, error: given, textarea, suggestions, placeholder, inputMode, wide, max, format }: {
  id: string; label: string; value: string; onChange: (value: string) => void; optional?: boolean; hint?: string; error?: string;
  textarea?: boolean; suggestions?: string[]; placeholder?: string; inputMode?: 'numeric'; wide?: boolean;
  /** Largo máximo del contrato: se avisa al escribir, sin recortar el texto. */
  max?: number; format?: (value: string) => string;
}) {
  const error = given || lengthError(value, max);
  const props = { ...noAutofill(id), id, value, className: 'cenit-input', placeholder, 'aria-invalid': !!error || undefined, 'aria-describedby': error ? `${id}-error` : hint ? `${id}-hint` : undefined };
  return <div className={`assets-field${wide ? ' assets-wide' : ''}`}>
    <label htmlFor={id}>{label}{optional && <small> (opcional)</small>}</label>
    {textarea ? <textarea {...props} rows={3} onChange={event => onChange(event.target.value)} />
      : suggestions ? <Combobox {...props} onValueChange={onChange} options={suggestions.map(place => ({ value: place }))} emptyText="Sin coincidencias. Puedes dejar lo escrito." />
      : <input {...props} inputMode={inputMode} onChange={event => onChange(format ? formatField(event.target, format, value) : event.target.value)} />}
    {error ? <p className="assets-error" id={`${id}-error`}>{error}</p> : hint && <p id={`${id}-hint`}>{hint}</p>}
  </div>;
}
export const lengthError = (value: string, max = 255) => {
  const length = [...value.trim()].length;
  return length > max ? `Usa como máximo ${max} caracteres; hay ${length}.` : '';
};
export const nullable = (value: string) => value.trim() ? value.trim() : null;

/** Fecha con etiqueta, ayuda y error; muestra también el aviso del campo cuando el día o el mes no existen. */
export function DateBlock({ id, label, value, onChange, optional, hint, error }: { id: string; label: string; value: string; onChange: (value: string) => void; optional?: boolean; hint?: string; error?: string }) {
  const [warning, setWarning] = useState('');
  const shown = error || warning;
  return <div className="assets-field">
    <label htmlFor={id}>{label}{optional && <small> (opcional)</small>}</label>
    <DateField id={id} label={label} value={value} onValueChange={onChange} onValidationError={setWarning} aria-invalid={!!shown || undefined} aria-describedby={shown ? `${id}-error` : hint ? `${id}-hint` : undefined} />
    {shown ? <p className="assets-error" id={`${id}-error`}>{shown}</p> : hint && <p id={`${id}-hint`}>{hint}</p>}
  </div>;
}

/** Tras mostrar los errores de un formulario, lleva el foco al primer campo marcado. */
export function focusFirstError() {
  window.requestAnimationFrame(() => document.querySelector<HTMLElement>('.assets-form [aria-invalid="true"]')?.focus());
}
export const missingMessage = (count: number) => count === 1 ? 'Hay 1 dato por completar o corregir. Revisa el mensaje bajo el campo marcado.' : `Hay ${count} datos por completar o corregir. Revisa los mensajes bajo cada campo.`;

export type PersonDraft = { name: string; rut: string; unit: string; position: string };
/** Qué falta corregir para agregar a una persona. El RUT es opcional; si se escribe, debe ser válido. */
export function personError(draft: PersonDraft) {
  if (!draft.name.trim()) return 'Escribe el nombre completo.';
  if (draft.rut.trim() && !isValidRut(draft.rut)) return 'El RUT no es válido. Revisa el número y el dígito verificador.';
  return lengthError(draft.name, 200) || lengthError(draft.unit) || lengthError(draft.position) ? 'Acorta el texto marcado.' : '';
}
/** Datos de una persona nueva; los mismos al agregarla desde Responsables, una entrega o un préstamo. */
export function PersonFields({ id, draft, onChange }: { id: string; draft: PersonDraft; onChange: (draft: PersonDraft) => void }) {
  const set = (key: keyof PersonDraft) => (value: string) => onChange({ ...draft, [key]: value });
  return <>
    <TextField id={`${id}-name`} label="Nombre completo" value={draft.name} onChange={set('name')} max={200} />
    <TextField id={`${id}-rut`} label="RUT" optional value={draft.rut} onChange={set('rut')} format={formatRut} placeholder="12.345.678-5" />
    <TextField id={`${id}-unit`} label="Unidad" optional value={draft.unit} onChange={set('unit')} />
    <TextField id={`${id}-position`} label="Cargo" optional value={draft.position} onChange={set('position')} />
  </>;
}
