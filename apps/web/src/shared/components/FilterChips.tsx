import { FunnelXIcon } from '@phosphor-icons/react/dist/csr/FunnelX';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';

export type FilterChip = { key: string; label: string; removeLabel?: string };

/** Filtros activos como chips que se quitan uno a uno, con «Limpiar filtros» al final cuando hay `onClear`. Compartido por Compras y Bienes. */
export function FilterChips({ filters, onRemove, onClear, className }: {
  filters: FilterChip[]; onRemove: (key: string) => void; onClear?: () => void; className?: string;
}) {
  if (!filters.length && !onClear) return null;
  return <div className={`cenit-filter-chips${className ? ` ${className}` : ''}`} role="group" aria-label="Filtros activos">
    {filters.map(filter => <button key={filter.key} type="button" className="cenit-button" aria-label={filter.removeLabel ?? `Quitar filtro: ${filter.label}`} onClick={() => onRemove(filter.key)}>
      {filter.label}<XIcon size={14} aria-hidden="true" /></button>)}
    {onClear && <button type="button" className="cenit-button cenit-button--quiet cenit-filter-chips__clear" onClick={onClear}><FunnelXIcon size={16} aria-hidden="true" />Limpiar filtros</button>}
  </div>;
}
