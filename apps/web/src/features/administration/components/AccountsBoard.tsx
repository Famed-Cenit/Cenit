import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { XIcon } from '@phosphor-icons/react/dist/csr/X';
import { amountLabel } from '../../purchases/model/fields.js';
import { useDragScroll } from '../../../shared/lib/use-drag-scroll.js';
import { glide } from '../../../shared/lib/glide.js';
import { percent, share } from './charts.js';
import { accountTileId, accountTone, type PeriodAccount } from '../model/accounts.js';
import { boardLayout, boardZoom } from './board-layout.js';
import { noAutofill } from '../../../shared/lib/no-autofill.js';

const purchases = (count: number) => `${count} ${count === 1 ? 'compra' : 'compras'}`;
/** Para buscar sin distinguir tildes ni mayúsculas. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
const behavior = (): ScrollBehavior => window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

/**
 * «En qué se gasta»: un bloque por cada cuenta contable con gasto. Las mayores ocupan la primera parte, con el tamaño de
 * su parte del total; las demás siguen en columnas hacia la derecha, cada vez más chicas, y se arrastran como la malla.
 * El buscador no filtra: resalta la cuenta y la trae a la vista. Tocar un bloque abre la cuenta.
 */
export function AccountsBoard({ accounts, total, scope, month, onClearMonth, selected, onOpen }: {
  accounts: PeriodAccount[]; total: string;
  /** «del año» o «del mes», para la parte que representa cada bloque. */
  scope: string;
  /** Nombre del mes elegido, si hay uno. */
  month: string | null; onClearMonth: () => void;
  selected?: string; onOpen: (key: string) => void;
}) {
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const content = `${accounts.map(account => account.key).join()}:${size?.width}:${size?.height}`;
  // Cada flecha avanza un par de columnas: un salto de casi todo el ancho hace perder la referencia.
  const drag = useDragScroll<HTMLDivElement>(content, undefined, undefined, .3);
  const layout = size ? boardLayout(accounts.map(account => Number(account.amount)), size.width, size.height) : undefined;
  const needle = plain(query.trim());
  const found = needle ? accounts.flatMap((account, index) => plain(`${account.name} ${account.code ?? ''}`).includes(needle) ? [index] : []) : [];
  const target = found.length ? found[Math.min(active, found.length - 1)] : undefined;

  const hasTiles = accounts.length > 0;
  // Con una ficha abierta se puede desplazar además lo que ella tapa, así también las últimas columnas quedan a la vista.
  // Al cerrarla, el espacio se quita recién cuando el gráfico terminó de volver.
  const room = selected ? Math.min(720, window.innerWidth - 32) + 16 : 0;
  const [held, setHeld] = useState(0);
  if (room && held !== room) setHeld(room);
  const behind = room || held;
  useEffect(() => {
    const element = drag.ref.current;
    if (room || !held || !element || !layout) return;
    let active = true;
    void glide(element, { left: Math.min(element.scrollLeft, layout.width - element.clientWidth) }).then(() => { if (active) setHeld(0); });
    return () => { active = false; };
  }, [room]);
  useLayoutEffect(() => {
    const element = drag.ref.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (width > 0 && height > 0) setSize(previous => previous?.width === width && previous.height === height ? previous : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasTiles]);
  // Al cambiar de período el recorrido vuelve al comienzo, donde están las cuentas mayores.
  useEffect(() => { if (drag.ref.current) drag.ref.current.scrollLeft = 0; }, [month]);
  // La cuenta buscada se trae a la vista.
  const rect = target === undefined ? undefined : layout?.rects[target];
  useEffect(() => {
    const element = drag.ref.current;
    if (!element || !rect) return;
    if (rect.x >= element.scrollLeft && rect.x + rect.w <= element.scrollLeft + element.clientWidth) return;
    element.scrollTo({ left: rect.x + rect.w / 2 - element.clientWidth / 2, behavior: behavior() });
  }, [rect?.x, rect?.w, needle]);

  const search = (value: string) => { setQuery(value); setActive(0); };
  const step = (direction: 1 | -1) => { if (found.length) setActive(current => (Math.min(current, found.length - 1) + direction + found.length) % found.length); };

  return <section className="home-map" aria-labelledby="map-title">
    <div className="home-heading home-map__heading">
      <span className="home-heading__title"><h2 id="map-title" tabIndex={-1}>En qué se gasta</h2>
        {month && <button type="button" className="home-map__month" aria-label={`Quitar el filtro de ${month}`} onClick={onClearMonth}>{month}<XIcon size={13} weight="bold" aria-hidden="true" /></button>}
        <span>Por cuenta contable{hasTiles && ` · ${accounts.length} ${accounts.length === 1 ? 'cuenta' : 'cuentas'}`}{drag.scrollable && ' · arrastra hacia el lado'}</span></span>
      {hasTiles && <div className="home-map__tools">
        <div className="home-map__search">
          <label>
            <MagnifyingGlassIcon size={16} aria-hidden="true" />
            <span className="purchase-sr-only">Buscar cuenta por nombre o código</span>
            <input {...noAutofill('accounts')} type="text" value={query} placeholder="Buscar por nombre o código" spellCheck={false}
              onChange={event => search(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') { event.preventDefault(); step(event.shiftKey ? -1 : 1); }
                if (event.key === 'Escape' && query) { event.preventDefault(); search(''); }
              }} />
          </label>
          <span className="home-map__found" role="status">{needle ? found.length ? `${Math.min(active, found.length - 1) + 1} de ${found.length}` : 'Sin coincidencias' : ''}</span>
          {query && <button type="button" aria-label="Borrar la búsqueda" onClick={event => { search(''); event.currentTarget.parentElement!.querySelector('input')!.focus(); }}><XIcon size={14} aria-hidden="true" /></button>}
        </div>
        {drag.scrollable && <div className="home-map__arrows">
          <button type="button" className="cenit-button cenit-button--icon" aria-label="Ver las cuentas anteriores" aria-disabled={!drag.previous} onClick={() => drag.page(-1)}><CaretLeftIcon size={16} aria-hidden="true" /></button>
          <button type="button" className="cenit-button cenit-button--icon" aria-label="Ver más cuentas" aria-disabled={!drag.next} onClick={() => drag.page(1)}><CaretRightIcon size={16} aria-hidden="true" /></button>
        </div>}
      </div>}
    </div>
    {hasTiles ? <div ref={drag.ref} {...drag.handlers} className={`home-map__plot${drag.scrollable ? ' is-scrollable' : ''}${drag.dragging ? ' is-dragging' : ''}`}>
      {layout && <ul className="home-map__tiles" aria-label="Gasto por cuenta contable" style={{ width: layout.width + behind, height: size!.height, '--map-text': (1 + boardZoom(size!.width)) / 2 } as CSSProperties}>{accounts.map((account, index) => {
        const box = layout.rects[index]!, part = percent(share(account.amount, total));
        const description = `${account.name}${account.code ? ` (${account.code})` : ''}: ${amountLabel(account.amount)}, ${part} ${scope}, ${purchases(account.count)}`;
        const shade = account.code ? accountTone(accounts, index) : null;
        const tone = !shade ? 'home-shade-muted' : shade.dark ? 'home-shade-dark' : 'home-shade-light';
        const match = !needle ? '' : index === target ? ' is-match is-target' : found.includes(index) ? ' is-match' : ' is-dim';
        return <li key={account.key} className="home-map__cell" title={description} style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
          <button type="button" id={accountTileId(account.key)} className={`home-map__tile ${tone}${match}`} aria-label={`Abrir ${description}`}
            aria-current={account.key === selected || undefined} onClick={() => onOpen(account.key)}
            style={shade ? { '--tile': shade.color } as CSSProperties : undefined}>
            <span className="home-map__name">{account.name}</span>
            {account.code && <small className="home-map__code">{account.code}</small>}
            <span className="home-map__figures"><b className="home-map__amount">{amountLabel(account.amount)}</b>
              <small className="home-map__part">{part}<span className="home-map__count"> · {purchases(account.count)}</span></small></span>
          </button>
        </li>;
      })}</ul>}
    </div> : <p className="home-muted">Sin cuentas contables registradas {month ? `en ${month.toLocaleLowerCase('es')}` : 'en el año'}.</p>}
  </section>;
}
