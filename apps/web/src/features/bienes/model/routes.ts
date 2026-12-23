import { useEffect, useRef } from 'react';
import { generatePath, matchPath, useLocation, useNavigate, useParams } from 'react-router';

export const rutaBaseBienes = '/administracion/bienes';

const entregas = `${rutaBaseBienes}/entregas`;
const prestamos = `${rutaBaseBienes}/prestamos`;

export const rutasBienes = {
  inventario: { path: rutaBaseBienes, titulo: 'Bienes', listado: rutaBaseBienes },
  entregas: { path: entregas, titulo: 'Entregas', listado: entregas },
  prestamos: { path: prestamos, titulo: 'Préstamos', listado: prestamos },
  responsables: { path: `${rutaBaseBienes}/responsables`, titulo: 'Responsables', listado: `${rutaBaseBienes}/responsables` },
  nuevoBien: { path: `${rutaBaseBienes}/nuevo`, titulo: 'Registrar bien', listado: null },
  nuevaEntrega: { path: `${entregas}/nueva`, titulo: 'Nueva entrega', listado: null },
  nuevoPrestamo: { path: `${prestamos}/nuevo`, titulo: 'Nuevo préstamo', listado: null },
  editarBien: { path: `${rutaBaseBienes}/:id/editar`, titulo: 'Editar bien', listado: null },
  fichaEntrega: { path: `${entregas}/:id`, titulo: 'Entrega', listado: entregas },
  fichaPrestamo: { path: `${prestamos}/:id`, titulo: 'Préstamo', listado: prestamos },
  fichaBien: { path: `${rutaBaseBienes}/:id`, titulo: 'Ficha del bien', listado: rutaBaseBienes },
} as const;

const rutaDeBienes = (path: string) => Object.values(rutasBienes).find(route => matchPath(route.path, path));
export const tituloDeBienes = (path: string) => rutaDeBienes(path)?.titulo;
export const rutaListadoBienes = (path: string) => rutaDeBienes(path)?.listado ?? null;

export function enlaceBienes(ruta: 'fichaBien' | 'fichaEntrega' | 'fichaPrestamo' | 'editarBien', id: string) {
  return generatePath(rutasBienes[ruta].path, { id });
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
