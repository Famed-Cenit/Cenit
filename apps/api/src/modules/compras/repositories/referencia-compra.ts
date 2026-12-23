import type { PoolClient } from 'pg';

type ReferenciaCompra = {
  id: string;
  requestNumber: string;
  description: string;
  recordDate: string;
};

// La conexión la aporta el consumidor para que la lectura use su misma transacción.
export async function buscarReferenciaCompra(db: Pick<PoolClient, 'query'>, id: string): Promise<ReferenciaCompra | null> {
  const { rows: [referencia] } = await db.query<ReferenciaCompra>(`
    SELECT id, request_number AS "requestNumber", description, record_date::text AS "recordDate"
    FROM cenit.purchase_requests WHERE id = $1`, [id]);
  return referencia ?? null;
}
