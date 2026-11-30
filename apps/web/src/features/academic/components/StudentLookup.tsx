import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { UserIcon } from '@phosphor-icons/react/dist/csr/User';
import { Value } from '@sinclair/typebox/value';
import { StudentSearchSchema, compactRut, formatRutInput, isValidRutSearch, type StudentSearch, type StudentsResponse } from '@cenit/contracts/academic';
import { getStudents, retryAcademicRead } from '../api/academic.js';
import { Skeleton } from '../../../shared/components/Skeleton.js';

export type Student = StudentsResponse['data'][number];
export function StudentLookup({ accountId, selected, onSelect }: { accountId: string; selected: Student | null; onSelect: (student: Student | null) => void }) {
  const [term, setTerm] = useState(() => selected?.rut ?? '');
  const isRut = /^[0-9]/.test(term.trim());
  const name = isRut ? '' : term, rut = isRut ? term : '';
  const hasSearch = Boolean(term.trim());
  const nameInput = useRef<HTMLInputElement>(null);
  const rutCaret = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (rutCaret.current !== null) nameInput.current?.setSelectionRange(rutCaret.current, rutCaret.current);
    rutCaret.current = null;
  }, [term]);
  // Restaurar la URL conserva el foco en el título; elegir un resultado vuelve al buscador.
  const firstFocus = useRef(true);
  useEffect(() => {
    if (firstFocus.current) { firstFocus.current = false; return; }
    if (selected) nameInput.current?.focus();
  }, [selected]);
  const [search, setSearch] = useState<StudentSearch>({ page: 1, pageSize: 6 });
  const input: StudentSearch = { page: 1, pageSize: 6, ...(name.trim() ? { name: name.trim() } : {}), ...(rut.trim() ? { rut: rut.trim() } : {}) };
  const rutFormat = Boolean(rut && !isValidRutSearch(rut));
  const validation = rutFormat ? 'Revisa el formato del RUT y su dígito verificador (módulo 11).' : !Value.Check(StudentSearchSchema, input) ? 'Revisa el nombre y el formato del RUT.' : '';
  const rutInvalid = Boolean(rut && validation), nameInvalid = Boolean(name.trim() && validation && !rutFormat);
  const waiting = search.name !== input.name || search.rut !== input.rut;
  useEffect(() => {
    if (selected || validation) return;
    const timer = setTimeout(() => setSearch(current => current.name === input.name && current.rut === input.rut ? current : input), 250);
    return () => clearTimeout(timer);
  }, [selected, input.name, input.rut, validation]);
  const query = useQuery({ queryKey: ['academic', accountId, 'students', search], queryFn: ({ signal }) => getStudents(search, signal), enabled: !selected && hasSearch && !validation && !waiting, placeholderData: keepPreviousData, retry: retryAcademicRead });
  const updating = !selected && hasSearch && (waiting || query.isFetching || query.isPlaceholderData);
  const dropStudent = () => { setTerm(''); setSearch({page:1,pageSize:6}); onSelect(null); nameInput.current?.focus(); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!selected && hasSearch && !validation) setSearch(input);
  };
  const changeSearch = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    if (!/^[0-9.kK\s-]+$/.test(value) || !/[0-9]/.test(value)) { setTerm(value); onSelect(null); return; }
    const position = compactRut(value.slice(0, event.target.selectionStart ?? value.length)).length;
    const formatted = formatRutInput(value);
    let count = 0;
    rutCaret.current = position === 0 ? 0 : formatted.length;
    for (const [index, character] of [...formatted].entries()) {
      if (/[0-9K]/.test(character) && ++count === position) { rutCaret.current = index + 1; break; }
    }
    setTerm(formatted); onSelect(null);
  };
  return <section className="academic-students" aria-label="Estudiantes de Nutrición">
    <div id="academic-students-search">
    <form className="academic-students__search" onSubmit={submit}>
      <label>Buscar estudiante<input className="cenit-input" ref={nameInput} value={term} onChange={changeSearch} maxLength={200} aria-invalid={rutInvalid || nameInvalid} aria-describedby={validation ? 'academic-students-error' : undefined} placeholder="Nombre o RUT" spellCheck={false} /></label>
      <button type="button" className={`cenit-button${selected ? ' cenit-button--quiet' : ''}`} disabled={!hasSearch} onClick={dropStudent}>{selected ? 'Ver sólo catálogo' : 'Limpiar'}</button>
    </form>
    {validation && <p id="academic-students-error" className="academic-students__error" role="alert">{validation}</p>}
    {!validation && updating && <>
      <p className="academic-students__count" role="status">Buscando estudiantes…</p>
      <ul className="academic-students__results" aria-hidden="true">
        {Array.from({ length: query.data?.data.length ?? search.pageSize }, (_, index) => <li key={index} className="academic-student-loading">
          <Skeleton width="17px" height="17px" /><span><Skeleton width="6rem" /><Skeleton width="4rem" /></span>
        </li>)}
      </ul>
    </>}
    {!selected && hasSearch && !validation && !waiting && query.error && <div className="academic-inline-error"><p role="alert">{query.error.message}</p><button className="cenit-button" onClick={() => { void query.refetch(); }}>Reintentar búsqueda</button></div>}
    {!selected && hasSearch && !validation && !updating && !query.error && query.data && <>
      <p className="academic-students__count" role="status">{query.data.totalItems === 0 ? 'No hay estudiantes que coincidan con la búsqueda.' : `${query.data.totalItems} ${query.data.totalItems === 1 ? 'estudiante encontrado' : 'estudiantes encontrados'}${query.data.totalItems > search.pageSize ? ` · Mostrando ${(search.page - 1) * search.pageSize + 1}–${Math.min(search.page * search.pageSize, query.data.totalItems)}` : ''}. Elige uno para ver su avance.`}</p>
      <ul className="academic-students__results">{query.data.data.map(student => <li key={student.id}><button type="button" onClick={() => { setTerm(student.rut); onSelect(student); }}><UserIcon size={17} weight="regular" aria-hidden="true" /><span><strong>{student.name}</strong><small>{student.rut}</small></span></button></li>)}</ul>
      {query.data.totalItems > search.pageSize && <div className="academic-students__pagination"><button className="cenit-button" disabled={search.page === 1} onClick={() => setSearch({ ...search, page: search.page - 1 })}>Anterior</button><span>Página {search.page} de {Math.ceil(query.data.totalItems / search.pageSize)}</span><button className="cenit-button" disabled={search.page * search.pageSize >= query.data.totalItems} onClick={() => setSearch({ ...search, page: search.page + 1 })}>Siguiente</button></div>}
    </>}
    </div>
  </section>;
}
