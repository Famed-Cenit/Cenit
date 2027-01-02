/** Deja un fallo inesperado en la salida del proceso. No incluye el mensaje del error, el cuerpo ni la búsqueda: pueden traer datos personales. */
export function logFailure(event: string, error: unknown, context: Record<string, string | number> = {}) {
  const { name, code, table, constraint, stack } = (error ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => typeof value === 'string' ? value : undefined;
  // La pila empieza con el mensaje: sólo se conservan las líneas de archivo y número.
  const at = text(stack)?.split('\n').filter(line => /^\s+at .+:\d+:\d+\)?$/.test(line)).slice(0, 8).map(line => line.trim());
  console.error(JSON.stringify({ event, ...context, error: text(name), code: text(code), table: text(table), constraint: text(constraint), at }));
}
