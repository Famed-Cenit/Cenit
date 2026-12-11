import { useState } from 'react';

/**
 * Animación de entrada para una vista que cambia sin cambiar de ruta (de Inicio a un proyecto, entre pestañas). Queda
 * vacía hasta el primer cambio: al llegar, la entrada ya la pone el marco y repetirla dentro apagaría la pantalla.
 * Quien la use debe dar además un `key` distinto a lo que entra.
 */
export function useEnterOnChange(view: string) {
  const [first] = useState(view);
  const [changed, setChanged] = useState(false);
  if (!changed && view !== first) setChanged(true);
  return changed ? ' cenit-page-enter' : '';
}

/** Para lo que reemplaza a un esqueleto: entra suave cuando llegan los datos, no si ya estaban guardados. */
export const useArrival = (pending: boolean) => useEnterOnChange(pending ? 'cargando' : 'listo');
