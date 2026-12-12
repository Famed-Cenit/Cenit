import type { CSSProperties } from 'react';
import { amountLabel } from '../../purchases/model/fields.js';
import { compactAmount } from './charts.js';

const shortMonth = new Intl.DateTimeFormat('es-CL', { month: 'short', timeZone: 'UTC' });
const longMonth = new Intl.DateTimeFormat('es-CL', { month: 'long', timeZone: 'UTC' });
const label = (month: string, format: Intl.DateTimeFormat) => format.format(new Date(`${month}-01T12:00:00Z`)).replace('.', '');

// Escala «redonda» (1, 2 o 5 por potencia de diez) para dos o tres líneas de referencia bajo el máximo.
function ticks(max: number) {
  if (max <= 0) return [];
  const raw = max / 3, power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 5, 10].find(factor => factor * power >= raw) ?? 10) * power;
  return Array.from({ length: Math.floor(max / step) }, (_, index) => (index + 1) * step);
}

/**
 * Columnas por mes con su cifra encima. El área de dibujo tiene alto fijo, así que cada barra mide exactamente
 * su proporción del mayor mes; la tabla oculta repite las cifras para lectores de pantalla. Con `onSelect`, cada mes
 * con compras es un botón que lo elige (y vuelve a tocarlo lo quita).
 */
export function MonthlyChart({ months, current, selected = null, onSelect }: {
  months: { month: string; count: number; amount: string }[]; current: string | null; selected?: string | null; onSelect?: (month: string | null) => void;
}) {
  const max = months.reduce((top, month) => Math.max(top, Number(month.amount)), 0);
  const state = (month: string) => month === selected ? ' is-selected' : month === current && !selected ? ' is-current' : current !== null && month > current ? ' is-future' : '';
  return <figure className={`home-chart${selected ? ' home-chart--picked' : ''}`}>
    <div className="home-chart__plot" aria-hidden={onSelect ? undefined : true}>
      {ticks(max).map(tick => <span key={tick} className="home-chart__grid" style={{ '--t': tick / max } as CSSProperties} aria-hidden="true"><small>{compactAmount(tick)}</small></span>)}
      <div className="home-chart__columns">{months.map(month => {
        const amount = Number(month.amount), className = `home-chart__column${state(month.month)}`, style = { '--r': max ? amount / max : 0 } as CSSProperties;
        const bar = <><span className="home-chart__value" aria-hidden="true">{amount ? compactAmount(amount) : ''}</span><span className="home-chart__bar" /></>;
        return onSelect && amount ? <button key={month.month} type="button" className={className} style={style} aria-pressed={month.month === selected}
          aria-label={`Ver ${label(month.month, longMonth)}: ${amountLabel(month.amount)}, ${month.count} ${month.count === 1 ? 'compra' : 'compras'}`}
          onClick={() => onSelect(month.month === selected ? null : month.month)}>{bar}</button>
          : <div key={month.month} className={className} style={style}>{bar}</div>;
      })}</div>
    </div>
    <div className="home-chart__months" aria-hidden="true">{months.map(month => <span key={month.month} className={state(month.month).trim() || undefined}>{label(month.month, shortMonth)}</span>)}</div>
    <table className="purchase-sr-only"><caption>Monto por mes</caption><thead><tr><th scope="col">Mes</th><th scope="col">Compras</th><th scope="col">Monto</th></tr></thead>
      <tbody>{months.filter(month => current === null || month.month <= current).map(month => <tr key={month.month}><th scope="row">{label(month.month, longMonth)}</th><td>{month.count}</td><td>{amountLabel(month.amount)}</td></tr>)}</tbody></table>
  </figure>;
}
