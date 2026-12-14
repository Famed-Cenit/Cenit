import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import type { ListSection } from '../lib/list-groups.js';
import './data-list.css';

export type DataColumn<Row> = {
  key: string; header: ReactNode; cell: (row: Row) => ReactNode;
  /** Ancho de la columna en la cuadrícula; en la columna del riel no se usa. */
  track?: string;
  /** Se oculta cuando la lista queda angosta. */
  optional?: boolean;
  /** El rótulo va sobre el riel y la celda queda sólo para lectores de pantalla: el riel ya la muestra. */
  inRail?: boolean;
  headerHidden?: boolean; rowHeader?: boolean;
  /** La celda empieza con un avatar o ícono: el rótulo va sobre el texto, no sobre la figura. */
  lead?: boolean; align?: 'end' | 'center'; className?: string;
  sort?: 'ascending' | 'descending';
};

/** Lista de la app: bloques redondeados por grupo, con un riel a la izquierda que dice en qué orden va. Todas las listas
 *  grandes la usan, para que filas, columnas y estados midan lo mismo en cada pantalla. */
export function DataList<Row>({ label, columns, sections, rowKey, rail = false, compact = false, className = '', caption, selectedKey, onRowClick }: {
  label: string; columns: DataColumn<Row>[]; sections: ListSection<Row>[]; rowKey: (row: Row) => string;
  rail?: boolean; compact?: boolean; className?: string; caption?: ReactNode; selectedKey?: string | null;
  onRowClick?: (event: MouseEvent<HTMLDivElement>, row: Row) => void;
}) {
  const tracks = (list: DataColumn<Row>[]) => list.filter(column => !column.inRail).map(column => column.track ?? 'minmax(0, 1fr)').join(' ');
  const columnStyle = { '--data-cols': tracks(columns), '--data-cols-narrow': tracks(columns.filter(column => !column.optional)) } as CSSProperties;
  const cellClass = (column: DataColumn<Row>) => `data-list__cell${column.inRail ? ' data-list__cell--rail' : ''}${column.align ? ` data-list__cell--${column.align}` : ''}${column.optional ? ' data-list__optional' : ''}${column.className ? ` ${column.className}` : ''}`;
  return <div role="table" aria-label={label} style={columnStyle} className={`data-list${rail ? ' data-list--rail' : ''}${compact ? ' data-list--compact' : ''}${className ? ` ${className}` : ''}`}>
    {caption && <div role="caption" className="data-list__caption">{caption}</div>}
    {/* Cabecera con la misma forma y las mismas columnas que los bloques: cada rótulo queda sobre su dato. */}
    <div role="rowgroup" className="data-list__head"><div role="row" className="data-list__row">
      {columns.map(column => <div key={column.key} role="columnheader" aria-sort={column.sort}
        className={`data-list__heading${column.inRail ? ' data-list__heading--rail' : ''}${column.lead ? ' data-list__heading--lead' : ''}${column.align ? ` data-list__cell--${column.align}` : ''}${column.optional ? ' data-list__optional' : ''}`}>
        {column.headerHidden ? <span className="data-list__sr">{column.header}</span> : column.header}</div>)}
    </div></div>
    {sections.map(section => <div role="rowgroup" key={section.key} className="data-list__section">
      {section.title && <div role="row" className="data-list__title"><div role="cell" aria-colspan={columns.length}>
        <strong>{section.title}</strong><span aria-hidden="true" className="data-list__rule" />{section.aside && <span className="data-list__aside">{section.aside}</span>}
      </div></div>}
      <div role="presentation" className="data-list__groups">
        {section.groups.map(group => <div role="presentation" key={group.key} className="data-list__group">
          {rail && <><span className="data-list__label" aria-hidden="true">{group.label}</span><span aria-hidden="true" className={group.label ? `data-list__dot${group.tone ? ` data-list__dot--${group.tone}` : ''}` : undefined} /></>}
          <div role="presentation" className="data-list__block">
            {group.rows.map(row => { const key = rowKey(row);
              return <div role="row" key={key} data-row aria-selected={selectedKey === undefined ? undefined : key === selectedKey} className={`data-list__row${onRowClick ? ' data-list__row--open' : ''}`} onClick={onRowClick && (event => onRowClick(event, row))}>
                {columns.map(column => <div key={column.key} role={column.rowHeader ? 'rowheader' : 'cell'} className={cellClass(column)}>{column.cell(row)}</div>)}
              </div>; })}
          </div>
        </div>)}
      </div>
    </div>)}
  </div>;
}

/** Dos líneas de una celda: lo principal y un dato de apoyo. */
export function TwoLines({ main, sub, title }: { main: ReactNode; sub?: ReactNode; title?: string }) {
  return <span className="data-two" title={title}><span className="data-two__main">{main}</span>{sub && <span className="data-two__sub">{sub}</span>}</span>;
}

/** Estado de una fila. Todos miden lo mismo; lo que está en regla se muestra sólo con el visto. */
export function StatePill({ tone, label, ok = false }: { tone: 'ok' | 'warn' | 'late' | 'info' | 'muted'; label: string; ok?: boolean }) {
  return <span className={`data-pill data-pill--${tone}`} title={label}>{ok ? <><span aria-hidden="true">✓</span><span className="data-list__sr">{label}</span></> : <span className="data-pill__label">{label}</span>}</span>;
}
