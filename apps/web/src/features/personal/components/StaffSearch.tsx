import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import type { StaffProfile } from '@cenit/contracts';
import { searchStaff } from '../api/history.js';
import { formatRut } from '../model/format.js';

// Nombre del funcionario con sugerencias de la dotación; también acepta texto libre.
export function StaffSearch({ id, label = 'Nombre completo', value, error, onChange, onPick }: {
  id: string; label?: string; value: string; error?: string; onChange: (value: string) => void; onPick: (person: StaffProfile) => void;
}) {
  const listId = useId(), errorId = useId(), hintId = useId();
  const [open, setOpen] = useState(false), [active, setActive] = useState(0);
  const picked = useRef('');
  const text = value.trim().slice(0, 255);
  const [query, setQuery] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text), 250);
    return () => window.clearTimeout(timer);
  }, [text]);
  const searching = open && value !== picked.current && query === text && query.length >= 2;
  const matches = useQuery({ queryKey: ['personnel', 'staff', query], queryFn: ({ signal }) => searchStaff(query, signal), enabled: searching, retry: false });
  const results = searching ? matches.data ?? [] : [];
  const shown = results.length > 0;
  const selected = Math.min(active, results.length - 1);
  function pick(person: StaffProfile) { picked.current = person.name; onPick(person); setOpen(false); }
  return <div className="personnel-field">
    <label htmlFor={id}>{label}</label>
    <div className="personnel-search">
      <MagnifyingGlassIcon size={16} aria-hidden="true" />
      {/* type="search" y un nombre propio evitan que Safari y Chrome ofrezcan contactos del equipo. */}
      <input id={id} className="cenit-input personnel-search__input" type="search" name="cenit-staff-search" value={value} autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" placeholder="Busca por nombre, RUT o cargo"
        role="combobox" aria-expanded={shown} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={shown ? `${listId}-${selected}` : undefined}
        aria-invalid={!!error} aria-describedby={error ? `${hintId} ${errorId}` : hintId}
        onChange={event => { picked.current = ''; onChange(event.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={event => {
          // Sin sugerencias, Escape borraría el nombre: es lo que hace el navegador en un campo de búsqueda.
          if (event.key === 'Escape') { event.preventDefault(); setOpen(false); return; }
          if (!shown) { if (event.key === 'ArrowDown') setOpen(true); return; }
          if (event.key === 'ArrowDown') { event.preventDefault(); setActive((selected + 1) % results.length); }
          else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((selected - 1 + results.length) % results.length); }
          else if (event.key === 'Enter') { event.preventDefault(); pick(results[selected]!); }
        }} />
      {shown && <ul id={listId} role="listbox" aria-label="Funcionarios" className="personnel-search__list">
        {results.map((person, index) => <li key={person.id} id={`${listId}-${index}`} role="option" aria-selected={index === selected}
          onMouseDown={event => { event.preventDefault(); pick(person); }} onMouseEnter={() => setActive(index)}>
          <span>{person.name}</span><small>{[person.rut && formatRut(person.rut), person.commission?.position, person.unit].filter(Boolean).join(' · ')}</small>
        </li>)}
      </ul>}
    </div>
    <p className="personnel-field__hint" id={hintId}>Busca un funcionario usado en otro documento o escribe el nombre. Cenit recuerda sus datos al generar el PDF.</p>
    {searching && matches.isError && <p role="status" className="personnel-field__hint">No se pudieron cargar las sugerencias. Puedes seguir escribiendo.</p>}
    {error && <p className="personnel-error" id={errorId}>{error}</p>}
  </div>;
}
