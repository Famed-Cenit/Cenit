import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';

export const rutaBaseBienes = '/administracion/bienes';

function rutaRelativaDeBienes(path: string): string | null {
  if (path === rutaBaseBienes) return '';
  return path.startsWith(`${rutaBaseBienes}/`) ? path.slice(rutaBaseBienes.length) : null;
}

const titulosDeBienes: Record<string, string> = {
  '': 'Bienes', '/nuevo': 'Registrar bien', '/entregas': 'Entregas', '/entregas/nueva': 'Nueva entrega',
  '/prestamos': 'Préstamos', '/prestamos/nuevo': 'Nuevo préstamo', '/responsables': 'Responsables',
};

export function tituloDeBienes(path: string): string | undefined {
  const relativa = rutaRelativaDeBienes(path);
  if (relativa === null) return undefined;
  const ruta = relativa.replace(/\/+$/, '');
  return titulosDeBienes[ruta] ?? (ruta.startsWith('/entregas/') ? 'Entrega' : ruta.startsWith('/prestamos/') ? 'Préstamo'
    : ruta.endsWith('/editar') ? 'Editar bien' : 'Ficha del bien');
}

/**
 * Listado de Bienes al que pertenece una ruta: la ficha de una entrega, un préstamo o un bien se abre sobre su listado.
 * Devuelve null en las pantallas propias (formularios de alta, entrega y préstamo, edición).
 */
export function rutaListadoBienes(path: string): string | null {
  const relativa = rutaRelativaDeBienes(path);
  if (relativa === null) return null;
  const [, section, second] = relativa.replace(/\/+$/, '').split('/');
  if (section === undefined || section === '') return rutaBaseBienes;
  if (section === 'responsables') return `${rutaBaseBienes}/${section}`;
  if (section === 'entregas' || section === 'prestamos') return second === undefined || second === '' ? `${rutaBaseBienes}/${section}` : second === 'nueva' || second === 'nuevo' ? null : `${rutaBaseBienes}/${section}`;
  // /bienes/nuevo y /bienes/:id/editar son pantallas propias; /bienes/:id es la ficha sobre el inventario.
  return section === 'nuevo' || second !== undefined ? null : rutaBaseBienes;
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
