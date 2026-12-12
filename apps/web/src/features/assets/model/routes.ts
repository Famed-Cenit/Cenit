import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';

export const assetsBase = '/administracion/bienes';

/**
 * Listado de Bienes al que pertenece una ruta: la ficha de una entrega, un préstamo o un bien se abre sobre su listado.
 * Devuelve null en las pantallas propias (formularios de alta, entrega y préstamo, edición).
 */
export function assetsListPath(path: string): string | null {
  const [, section, second] = path.slice(assetsBase.length).split('/');
  if (section === undefined || section === '') return assetsBase;
  if (section === 'responsables') return `${assetsBase}/${section}`;
  if (section === 'entregas' || section === 'prestamos') return second === undefined || second === '' ? `${assetsBase}/${section}` : second === 'nueva' || second === 'nuevo' ? null : `${assetsBase}/${section}`;
  // /bienes/nuevo y /bienes/:id/editar son pantallas propias; /bienes/:id es la ficha sobre el inventario.
  return section === 'nuevo' || second !== undefined ? null : assetsBase;
}

/**
 * La ficha abierta vive en la URL (`/entregas/:id`), con los filtros del listado en la consulta: «atrás» cierra la ficha.
 * Al cerrarla el foco vuelve a la fila que la abrió, o al título del listado.
 */
export function useAssetSheet(list: string, rowId: (id: string) => string, headingId: string) {
  const { id: selectedId } = useParams(), { search, state } = useLocation(), navigate = useNavigate();
  // Quien llegó desde otra ficha («Abrir ficha completa») vuelve a ella al cerrar.
  const from = (state as { from?: { to: string; label: string } } | null)?.from ?? null;
  const lastSelected = useRef<string | null>(null);
  useEffect(() => {
    if (selectedId) { lastSelected.current = selectedId; return; }
    if (lastSelected.current === null) return;
    const target = document.getElementById(rowId(lastSelected.current)) ?? document.getElementById(headingId);
    lastSelected.current = null;
    target?.focus({ preventScroll: true });
  }, [selectedId, rowId, headingId]);
  const detail = (id: string) => `${list}/${id}${search}`;
  return {
    selectedId, detail,
    open: (id: string) => { void navigate(detail(id)); },
    show: (id: string) => { void navigate(detail(id), { replace: true, state }); },
    close: () => { if (from) void navigate(-1); else void navigate(`${list}${search}`, { replace: true }); },
  };
}
