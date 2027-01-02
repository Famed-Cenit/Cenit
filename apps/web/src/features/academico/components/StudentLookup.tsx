import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent, type Ref } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CaretLeftIcon } from '@phosphor-icons/react/dist/csr/CaretLeft';
import { CaretRightIcon } from '@phosphor-icons/react/dist/csr/CaretRight';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/csr/MagnifyingGlass';
import { Value } from '@sinclair/typebox/value';
import { StudentSearchSchema, compactRut, formatRutInput, isValidRutSearch, type StudentSearch, type StudentsResponse } from '@cenit/contracts/academic';
import { getStudents, retryAcademicRead } from '../api/academic.js';
import { highlightName, highlightRut, initials, pageWindow, type Segment } from '../model/student-search.js';
import { Skeleton } from '../../../shared/components/Skeleton.js';

export type Student = StudentsResponse['data'][number];
const pageSize = 6;
const marked = (parts: Segment[]) => parts.map((part, index) => part.hit ? <mark key={index}>{part.text}</mark> : part.text);

/** La ficha del estudiante vive fuera del buscador y necesita poder quitar la selección. */
export type StudentLookupHandle = { drop: (focus?: boolean) => void };

export function StudentLookup({ accountId, selected, onSelect, ref }: { accountId: string; selected: Student | null; onSelect: (student: Student | null) => void; ref?: Ref<StudentLookupHandle> }) {
  const [term, setTerm] = useState(() => selected?.rut ?? '');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const isRut = /^[0-9]/.test(term.trim());
  const name = isRut ? '' : term, rut = isRut ? term : '';
  const hasSearch = Boolean(term.trim());
  const nameInput = useRef<HTMLInputElement>(null);
  const rutCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (rutCaret.current !== null) nameInput.current?.setSelectionRange(rutCaret.current, rutCaret.current);
    rutCaret.current = null;
  }, [term]);
  // Con un estudiante elegido, lo siguiente que se escriba reemplaza el texto del campo.
  useLayoutEffect(() => {
    if (selected && document.activeElement === nameInput.current) nameInput.current?.select();
  }, [open, selected]);
  // Restaurar la URL conserva el foco en el título; elegir un resultado vuelve al buscador.
  const firstFocus = useRef(true);
  useEffect(() => {
    if (firstFocus.current) { firstFocus.current = false; return; }
    if (selected) nameInput.current?.focus();
  }, [selected]);
  const [search, setSearch] = useState<StudentSearch>({ page: 1, pageSize });
  const input: StudentSearch = { page: 1, pageSize, ...(name.trim() ? { name: name.trim() } : {}), ...(rut.trim() ? { rut: rut.trim() } : {}) };
  const rutFormat = Boolean(rut && !isValidRutSearch(rut));
  const validation = rutFormat ? 'Revisa el RUT: los números o el dígito verificador no son correctos.' : !Value.Check(StudentSearchSchema, input) ? 'Revisa el nombre y el formato del RUT.' : '';
  const rutInvalid = Boolean(rut && validation), nameInvalid = Boolean(name.trim() && validation && !rutFormat);
  const waiting = search.name !== input.name || search.rut !== input.rut;
  useEffect(() => {
    if (!open || validation) return;
    const timer = setTimeout(() => setSearch(current => current.name === input.name && current.rut === input.rut ? current : input), 250);
    return () => clearTimeout(timer);
  }, [open, input.name, input.rut, validation]);
  const query = useQuery({
    queryKey: ['academic', accountId, 'students', search], queryFn: ({ signal }) => getStudents(search, signal),
    enabled: open && hasSearch && !validation && !waiting, retry: retryAcademicRead,
    // Sólo al cambiar de página se conserva la respuesta anterior; un texto nuevo no muestra coincidencias ajenas.
    placeholderData: (previous, previousQuery) => {
      const last = previousQuery?.queryKey[3] as StudentSearch | undefined;
      return last?.name === search.name && last?.rut === search.rut ? previous : undefined;
    },
  });
  const asking = open && hasSearch && !validation;
  const failed = asking && !waiting && Boolean(query.error);
  const loading = asking && !failed && (waiting || !query.data || query.isPlaceholderData);
  const total = asking && !failed && !waiting ? query.data?.totalItems : undefined;
  const pages = total === undefined ? 1 : Math.ceil(total / pageSize);
  const rows = asking && !failed && !loading ? query.data!.data : [];
  const current = Math.max(0, Math.min(active, rows.length - 1));

  const goTo = (page: number, row = 0) => { setSearch({ ...search, page }); setActive(row); };
  const pick = (student: Student) => {
    setOpen(false);
    if (student.id !== selected?.id) onSelect(student);
  };
  const dropStudent = (focus = true) => { setTerm(''); setSearch({ page: 1, pageSize }); setOpen(false); setActive(0); onSelect(null); if (focus) nameInput.current?.focus(); };
  useImperativeHandle(ref, () => ({ drop: dropStudent }));
  // Escribir sólo busca: el estudiante en pantalla cambia cuando se elige otro, o con «Ver sólo catálogo».
  const changeSearch = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setOpen(true); setActive(0);
    if (!/^[0-9.kK\s-]+$/.test(value) || !/[0-9]/.test(value)) { setTerm(value); return; }
    const position = compactRut(value.slice(0, event.target.selectionStart ?? value.length)).length;
    const formatted = formatRutInput(value);
    let count = 0;
    rutCaret.current = position === 0 ? 0 : formatted.length;
    for (const [index, character] of [...formatted].entries()) {
      if (/[0-9K]/.test(character) && ++count === position) { rutCaret.current = index + 1; break; }
    }
    setTerm(formatted);
  };
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      if (!rows.length) return;
      // Las flechas recorren todos los resultados: al pasar el borde cambian de página.
      if (event.key === 'ArrowDown') {
        if (current < rows.length - 1) setActive(current + 1); else if (search.page < pages) goTo(search.page + 1);
      } else if (current > 0) setActive(current - 1); else if (search.page > 1) goTo(search.page - 1, pageSize - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!open) setOpen(true);
      else if (rows[current]) pick(rows[current]);
      else if (hasSearch && !validation) setSearch(input);
    } else if (event.key === 'Escape') { event.preventDefault(); setOpen(false); }
  };
  const leave = (event: FocusEvent<HTMLDivElement>) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); };
  const status = loading ? 'Buscando estudiantes…'
    : total === 0 ? 'Sin coincidencias'
    : total === 1 ? '1 coincidencia' : `${total} coincidencias`;
  const showList = rows.length > 0;

  return <section className="academic-students" aria-label="Estudiantes de Nutrición">
    <div id="academic-students-search" className="academic-students__box" onBlur={leave}>
      <div className="academic-students__search">
        <label htmlFor="academic-student-field">Buscar estudiante</label>
        {/* type="search" y un nombre propio evitan que Safari y Chrome ofrezcan contactos del equipo. */}
        <div className="academic-students__field">
          <MagnifyingGlassIcon size={16} aria-hidden="true" />
          <input id="academic-student-field" className="cenit-input" type="search" name="cenit-student-search" ref={nameInput}
            value={selected && !open ? selected.rut : term} onChange={changeSearch} onClick={() => setOpen(true)} onKeyDown={keys}
            maxLength={200} autoComplete="off" spellCheck={false} data-1p-ignore data-lpignore="true" placeholder="Busca por nombre o RUT"
            role="combobox" aria-autocomplete="list" aria-expanded={showList} aria-controls={showList ? 'academic-student-options' : undefined}
            aria-activedescendant={showList ? `academic-student-option-${current}` : undefined}
            aria-invalid={rutInvalid || nameInvalid} aria-describedby={validation ? 'academic-students-error' : undefined} />
        </div>
        <button type="button" className={`cenit-button${selected ? ' cenit-button--quiet' : ''}`} disabled={!hasSearch && !selected} onClick={() => dropStudent()}>{selected ? 'Ver sólo catálogo' : 'Limpiar'}</button>
      </div>
      {validation && <p id="academic-students-error" className="academic-students__error" role="alert">{validation}</p>}
      {/* Pulsar dentro del panel no debe quitar el foco del campo. */}
      {open && hasSearch && !validation && <div className="academic-students__panel" onMouseDown={event => event.preventDefault()}>
        {failed ? <div className="academic-inline-error"><p role="alert">{query.error!.message}</p><button type="button" className="cenit-button" onClick={() => { void query.refetch(); }}>Reintentar búsqueda</button></div> : <>
          <div className="academic-students__count">
            <p role="status">{status}</p>
            {total !== undefined && total > pageSize && <span>{(search.page - 1) * pageSize + 1}–{Math.min(search.page * pageSize, total)} de {total}</span>}
          </div>
          {total === 0 && !loading && <p className="academic-students__tip">Prueba con un solo apellido o con los primeros números del RUT.</p>}
          {loading && <ul className="academic-students__results" aria-hidden="true">
            {Array.from({ length: query.data?.data.length ?? 3 }, (_, index) => <li key={index} className="academic-student-loading">
              <Skeleton width="32px" height="32px" /><span><Skeleton width="11rem" /><Skeleton width="6rem" /></span>
            </li>)}
          </ul>}
          {showList && <ul id="academic-student-options" className="academic-students__results" role="listbox" aria-label="Estudiantes">
            {rows.map((student, index) => <li key={student.id} id={`academic-student-option-${index}`} role="option" aria-selected={index === current}
              onClick={() => pick(student)} onMouseMove={() => setActive(index)}>
              <span className="academic-students__avatar" aria-hidden="true">{initials(student.name)}</span>
              <span className="academic-students__person">
                <strong>{marked(highlightName(student.name, name))}</strong>
                <small>RUT {rut ? marked(highlightRut(student.rut, rut)) : student.rut}</small>
              </span>
              {student.id === selected?.id && <span className="academic-students__current">Viendo ahora</span>}
              {index === current && <span className="academic-students__enter" aria-hidden="true">Enter ↵</span>}
            </li>)}
          </ul>}
          {pages > 1 && <nav className="academic-students__pagination" aria-label="Páginas de resultados">
            <div>
              <button type="button" aria-label="Página anterior" disabled={search.page === 1} onClick={() => goTo(search.page - 1)}><CaretLeftIcon size={14} aria-hidden="true" /></button>
              {pageWindow(search.page, pages).map(page => <button key={page} type="button" aria-label={`Página ${page}`} aria-current={page === search.page ? 'page' : undefined} onClick={() => goTo(page)}>{page}</button>)}
              <button type="button" aria-label="Página siguiente" disabled={search.page === pages} onClick={() => goTo(search.page + 1)}><CaretRightIcon size={14} aria-hidden="true" /></button>
            </div>
            <span>↑ ↓ recorre todas · Esc cierra</span>
          </nav>}
        </>}
      </div>}
    </div>
  </section>;
}
