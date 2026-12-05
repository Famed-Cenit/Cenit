import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';

const header = ['record_date', 'document', 'request_number', 'provider', 'description', 'total_amount',
  'document_type', 'bi', 'unit_code', 'project_code', 'accounting_code', 'rut', 'area', 'item',
  'payment_situation', 'oracle_id', 'sender', 'recipient', 'sent_date', 'sent_time', 'tax_amount', 'attachment_reference'];
const purchases = ['id', 'operation_id', 'payload_hash', ...header, 'source', 'example_id',
  'extraction_id', 'processor_version', 'processed_at', 'version', 'created_at'];
const line = ['description', 'provider', 'cost_center', 'line_unit', 'quantity', 'price', 'amount', 'charge_account',
  'university_code', 'campus_code', 'unit_code', 'project_code', 'accounting_code'];
const lines = ['id', 'request_id', 'position', ...line];
const qualified = (columns, prefix) => columns.map(column => `${prefix}.${column}`).join(',');
const different = columns => `ROW(${qualified(columns, 'live')}) IS DISTINCT FROM ROW(${qualified(columns, 'incoming')})`;
const digest = value => createHash('sha256').update(value).digest('hex');
const records = (table, columns) => `(SELECT coalesce(jsonb_agg(r ORDER BY r.id),'[]'::jsonb) FROM
  (SELECT ${columns.join(',')} FROM cenit.${table}) r)`;
const currentPurchases = records('purchase_requests', purchases);
const currentLines = records('purchase_request_lines', lines);
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

class TransferError extends Error {}

async function reconcile(db, bundle, actor, approval) {
  if (approval) await db.query('LOCK TABLE cenit.purchase_requests, cenit.purchase_request_lines IN SHARE ROW EXCLUSIVE MODE');
  const account = await db.query("SELECT id FROM cenit.accounts WHERE id=$1 AND active AND role='administrativo' FOR SHARE", [actor]);
  if (!account.rowCount) throw new TransferError('Se requiere el ID de una cuenta administrativa activa del destino.');
  await db.query(`CREATE TEMP TABLE incoming_purchases ON COMMIT DROP AS
    SELECT ${purchases.join(',')} FROM jsonb_populate_recordset(null::cenit.purchase_requests, $1::jsonb->'purchases')`, [bundle]);
  await db.query(`CREATE TEMP TABLE incoming_lines ON COMMIT DROP AS
    SELECT ${lines.join(',')} FROM jsonb_populate_recordset(null::cenit.purchase_request_lines, $1::jsonb->'lines')`, [bundle]);

  const { rows: [plan] } = await db.query(`SELECT
    (SELECT count(*)::int FROM incoming_purchases) AS purchases,
    (SELECT count(*)::int FROM incoming_lines) AS lines,
    (SELECT count(*)::int FROM incoming_purchases i WHERE NOT EXISTS (SELECT 1 FROM cenit.purchase_requests p WHERE p.id=i.id)) AS added,
    (SELECT count(*)::int FROM cenit.purchase_requests live JOIN incoming_purchases incoming USING(id) WHERE ${different(header)}) AS updated,
    (SELECT count(*)::int FROM cenit.purchase_requests p WHERE NOT EXISTS (SELECT 1 FROM incoming_purchases i WHERE i.id=p.id)) AS unrelated,
    (SELECT count(DISTINCT coalesce(live.request_id,incoming.request_id))::int FROM cenit.purchase_request_lines live
      FULL JOIN incoming_lines incoming USING(request_id,position)
      JOIN cenit.purchase_requests p ON p.id=coalesce(live.request_id,incoming.request_id)
      WHERE live.id IS NULL OR incoming.id IS NULL OR ${different(line)}) AS different_lines,
    (SELECT count(*)::int FROM incoming_purchases i
      LEFT JOIN cenit.purchase_requests p ON p.id=i.id
      JOIN cenit.deleted_purchase_operations d ON d.operation_hash=encode(sha256(convert_to($1 || ':' || i.operation_id::text,'UTF8')),'hex')
      WHERE p.id IS NULL) AS deleted_operations,
    encode(sha256(convert_to(jsonb_build_array(current_database(),inet_server_addr(),inet_server_port(),pg_postmaster_start_time(),
      ${records('purchase_requests', [...purchases, 'created_by'])},${currentLines})::text,'UTF8')),'hex') AS state
  `, [actor]);
  const fingerprint = digest(JSON.stringify([actor, digest(bundle), plan.state]));
  delete plan.state;
  if (!plan.purchases || plan.unrelated || plan.different_lines || plan.deleted_operations) {
    throw new TransferError(`Transferencia detenida. Revisa los totales: ${JSON.stringify(plan)}`);
  }
  if (!approval) return { ...plan, fingerprint };
  if (approval !== fingerprint) throw new TransferError('Cambió la vista previa. Revísala de nuevo antes de aplicar.');

  await db.query(`CREATE TEMP TABLE new_purchase_ids ON COMMIT DROP AS
    SELECT i.id FROM incoming_purchases i WHERE NOT EXISTS (SELECT 1 FROM cenit.purchase_requests p WHERE p.id=i.id)`);
  const inserted = await db.query(`INSERT INTO cenit.purchase_requests(${purchases.join(',')},created_by)
    SELECT ${qualified(purchases, 'i')},$1::uuid FROM incoming_purchases i JOIN new_purchase_ids n USING(id)`, [actor]);
  await db.query(`INSERT INTO cenit.purchase_request_lines(${lines.join(',')})
    SELECT ${qualified(lines, 'l')} FROM incoming_lines l JOIN new_purchase_ids n ON n.id=l.request_id`);
  const updated = await db.query(`UPDATE cenit.purchase_requests live
    SET (${header.join(',')},version) = (${qualified(header, 'incoming')},live.version+1)
    FROM incoming_purchases incoming WHERE live.id=incoming.id AND ${different(header)}
    RETURNING live.id`);
  await db.query(`INSERT INTO cenit.purchase_sheets_outbox(purchase_id)
    SELECT id FROM new_purchase_ids UNION SELECT unnest($1::uuid[])
    ON CONFLICT(purchase_id) DO UPDATE SET generation=cenit.purchase_sheets_outbox.generation+1`,
  [updated.rows.map(row => row.id)]);
  const { rows: [totals] } = await db.query(`SELECT (SELECT count(*)::int FROM cenit.purchase_requests) AS purchases,
    (SELECT count(*)::int FROM cenit.purchase_request_lines) AS lines`);
  if (inserted.rowCount !== plan.added || updated.rowCount !== plan.updated ||
      totals.purchases !== plan.purchases || totals.lines !== plan.lines) {
    throw new TransferError('Los totales de la transferencia difieren de la vista previa.');
  }
  return { ...plan, fingerprint };
}

async function main() {
  const [mode, path, actor, approval] = process.argv.slice(2);
  if (!['export', 'preview', 'apply'].includes(mode) || !path || (mode !== 'export' && !uuid.test(actor)) ||
      (mode === 'apply' && !/^[a-f0-9]{64}$/.test(approval))) {
    throw new TransferError('Usa export ARCHIVO, preview ARCHIVO CUENTA o apply ARCHIVO CUENTA HUELLA.');
  }
  const connectionString = (await readFile(process.env.DATABASE_URL_FILE, 'utf8')).trim();
  const db = new pg.Client({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 30000 });
  try {
    await db.connect();
    await db.query(mode === 'export' ? 'BEGIN READ ONLY' : mode === 'preview' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ' : 'BEGIN');
    await db.query("SET LOCAL TIME ZONE 'UTC'; SET LOCAL lock_timeout = '5s'");
    if (mode === 'export') {
      const { rows: [result] } = await db.query(`SELECT jsonb_build_object('purchases', ${currentPurchases}, 'lines', ${currentLines})::text AS bundle`);
      await writeFile(path, result.bundle, { flag: 'wx', mode: 0o600 });
      await db.query('COMMIT');
    } else {
      const report = await reconcile(db, await readFile(path, 'utf8'), actor, mode === 'apply' ? approval : undefined);
      await db.query(mode === 'apply' ? 'COMMIT' : 'ROLLBACK');
      console.log(JSON.stringify(report));
    }
  } finally { await db.end(); }
}

main().catch(error => {
  console.error(error instanceof TransferError ? error.message : 'Falló la transferencia de compras. Revisa el archivo, el esquema y los permisos de la conexión.');
  process.exitCode = 1;
});
