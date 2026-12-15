import { useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { ArrowUpIcon } from '@phosphor-icons/react/dist/csr/ArrowUp';
import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { useExitPresence } from '../../../shared/lib/use-exit-presence.js';

export type PageControlProps = {
  title: string; page: number; pageSize: number; total: number; updating: boolean; sizes?: number[];
  setPage: (page: number) => void; setPageSize: (size: number) => void;
  /** Fechas que cubre una página, si la lista las conoce; `onOpen` avisa que se van a mostrar. */
  rangeOf?: (page: number) => string | undefined; onOpen?: () => void;
};

const rowsOf = (page: number, pageSize: number, total: number) => `${Math.min((page - 1) * pageSize + 1, total)}–${Math.min(page * pageSize, total)}`;

/** Anterior, «1–20 de 157» (abre la lista de páginas) y siguiente. El mismo control sirve arriba y abajo de la lista. */
export function PageControl({ title, page, pageSize, total, updating, setPage, setPageSize, sizes = [20, 50, 100], rangeOf, onOpen, menuSide = 'top' }: PageControlProps & { menuSide?: 'top' | 'bottom' }) {
  const [open, setOpen] = useState(false), content = useRef<HTMLDivElement>(null);
  const { mounted, closing } = useExitPresence(open);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const rows = `${rowsOf(page, pageSize, total)} de ${total}`;
  function toggle(next: boolean) { if (next) onOpen?.(); setOpen(next); }
  function focusCurrent() {
    const current = content.current?.querySelector<HTMLButtonElement>('[aria-current="page"]');
    current?.focus(); current?.scrollIntoView({ block: 'nearest' });
  }
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
    const index = buttons.findIndex(button => button === document.activeElement);
    const next = event.key === 'ArrowDown' ? buttons[(index + 1) % buttons.length] : event.key === 'ArrowUp' ? buttons[(index - 1 + buttons.length) % buttons.length]
      : event.key === 'Home' ? buttons[0] : event.key === 'End' ? buttons.at(-1) : undefined;
    if (next) { event.preventDefault(); next.focus(); next.scrollIntoView({ block: 'nearest' }); }
  }
  return <div className="purchase-pager">
    <button className="cenit-button purchase-pager__step" type="button" aria-label="Anterior" disabled={page === 1 || updating} onClick={() => setPage(page - 1)}><CaretLeftIcon size={16} aria-hidden="true" /></button>
    <Popover.Root open={mounted} onOpenChange={toggle}>
      <Popover.Trigger asChild><button type="button" className="cenit-button purchase-pager__where" aria-label={`${rows}. Elegir página: ${title}`} disabled={updating}
        onClick={event => { if (closing) { event.preventDefault(); toggle(true); } }}>
        <span>{rows}</span><CaretDownIcon size={13} aria-hidden="true" />
      </button></Popover.Trigger>
      <Popover.Portal><Popover.Content ref={content} aria-label={`Páginas: ${title}`} inert={closing} className={`cenit-popover purchase-pager-menu${closing ? ' cenit-closing' : ''}`}
        side={menuSide} align="end" sideOffset={6} collisionPadding={16} onOpenAutoFocus={event => { event.preventDefault(); focusCurrent(); }}>
        <div className="purchase-pager-menu__pages" role="group" aria-label="Ir a la página" onKeyDown={navigate}>
          {Array.from({ length: totalPages }, (_, index) => {
            const value = index + 1, range = rangeOf?.(value), span = rowsOf(value, pageSize, total);
            return <button key={value} type="button" aria-label={`Página ${value}: ${range ? `${range}, ` : ''}registros ${span}`} aria-current={value === page ? 'page' : undefined}
              onClick={() => { setOpen(false); if (value !== page) setPage(value); }}><span>{range ?? `Página ${value}`}</span><small>{span}</small></button>;
          })}
        </div>
        <div className="purchase-pager-menu__sizes" role="group" aria-label={`Registros por página: ${title}`}>
          <span aria-hidden="true">Por página</span>
          {sizes.map(size => <button key={size} type="button" aria-pressed={size === pageSize} onClick={() => { setOpen(false); if (size !== pageSize) setPageSize(size); }}>{size}</button>)}
        </div>
      </Popover.Content></Popover.Portal>
    </Popover.Root>
    <button className="cenit-button purchase-pager__step" type="button" aria-label="Siguiente" disabled={page >= totalPages || updating} onClick={() => setPage(page + 1)}><CaretRightIcon size={16} aria-hidden="true" /></button>
  </div>;
}

function scrollToTop(event: MouseEvent<HTMLButtonElement>) {
  const area = event.currentTarget.closest<HTMLElement>('.admin-content'), heading = area?.querySelector<HTMLElement>('h1');
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  area?.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/** Pie de la lista. `backToTop` es para las listas que se desplazan junto con la página. */
export function PurchasePagination({ backToTop = false, ...control }: PageControlProps & { backToTop?: boolean }) {
  const { title, page, pageSize, total } = control;
  return <nav className={`purchase-pagination${backToTop ? ' purchase-pagination--register' : ''}`} aria-label={`Paginación: ${title}`}>
    {backToTop && <button type="button" className="purchase-pagination__top" onClick={scrollToTop}><ArrowUpIcon size={14} aria-hidden="true" />Volver arriba</button>}
    <div className="purchase-pagination__end">
      {total > 0 && <span className="data-list__sr" role="status" aria-atomic="true">{rowsOf(page, pageSize, total)} de {total} registros</span>}
      <span>Página <strong>{page}</strong> de {Math.max(1, Math.ceil(total / pageSize))}</span>
      <PageControl {...control} />
    </div>
  </nav>;
}
