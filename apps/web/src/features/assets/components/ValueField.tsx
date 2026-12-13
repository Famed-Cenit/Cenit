import type { ChangeEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getUf } from '../api/assets.js';
import { groupThousands } from '../../purchases/model/fields.js';
import { ConditionChip, conditionOf } from './ValueCondition.js';

// Sólo quedan los dígitos del peso: se ignoran «$», puntos y lo que venga tras una coma decimal.
const pesos = (text: string) => text.split(',')[0]!.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12);

/** Valor de una unidad en pesos, con «$» y puntos de miles; muestra al escribir si el bien es inventariable. */
export function ValueField({ id, value, onChange, date }: { id: string; value: string; onChange: (value: string) => void; date: string }) {
  const uf = useQuery({ queryKey: ['assets', 'uf', date], queryFn: ({ signal }) => getUf(date, signal), enabled: !!value && /^\d{4}-\d{2}-\d{2}$/.test(date), staleTime: 3_600_000 });
  function type({ target }: ChangeEvent<HTMLInputElement>) {
    const next = pesos(target.value), text = groupThousands(next);
    // El cursor queda tras la misma cantidad de dígitos, aunque cambien los puntos.
    let digits = target.value.slice(0, target.selectionStart ?? target.value.length).replace(/\D/g, '').length, caret = 0;
    while (digits > 0 && caret < text.length) if (text[caret++] !== '.') digits--;
    target.value = text;
    target.setSelectionRange(caret, caret);
    onChange(next);
  }
  return <div className="assets-field">
    <label htmlFor={id}>Valor unitario<small> (opcional)</small></label>
    <div className="assets-money"><span aria-hidden="true">$</span>
      <input id={id} className="cenit-input" value={groupThousands(value)} onChange={type} inputMode="numeric" autoComplete="off" placeholder="450.000" aria-describedby={`${id}-hint`} /></div>
    <p id={`${id}-hint`} aria-live="polite">{!value ? 'En pesos, por una unidad.' : uf.isFetching ? 'Consultando la UF…'
      : <ConditionChip condition={conditionOf(value, uf.data?.value ? { value: uf.data.value } : null)} />}</p>
  </div>;
}
