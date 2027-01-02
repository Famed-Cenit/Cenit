import { Type, type Static } from '@sinclair/typebox';
import { amount, nullable, object, uuid } from '../schema.js';

const count = Type.Integer({ minimum: 0 });
const date = Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' });

/** Una planilla admite las mismas compras que una descarga, para que lo exportado siempre se pueda volver a importar. */
export const IMPORT_LIMITS = { maxBytes: 5 * 1024 * 1024, maxRows: 10_000 } as const;
/**
 * `new` se importa; `registered` ya está en Cenit con los mismos datos; `repeated` coincide con otra compra y sólo se importa
 * si la persona la marca; `invalid` tiene un dato que corregir en la planilla.
 */
export const ImportStatusSchema = Type.Union([Type.Literal('new'), Type.Literal('registered'), Type.Literal('repeated'), Type.Literal('invalid')]);
export type ImportStatus = Static<typeof ImportStatusSchema>;
export const ImportRowSchema = object({
  id: Type.Integer({ minimum: 1 }), sheet: Type.String(), row: Type.Integer({ minimum: 1 }), status: ImportStatusSchema,
  recordDate: nullable(Type.String()), requestNumber: nullable(Type.String()), provider: nullable(Type.String()),
  description: nullable(Type.String()), totalAmount: nullable(Type.String()), notes: Type.Array(Type.String()),
});
export type ImportRow = Static<typeof ImportRowSchema>;
export const ImportPreviewResponseSchema = object({ data: object({
  rows: Type.Array(ImportRowSchema), counts: object({ new: count, registered: count, repeated: count, invalid: count }), newTotal: amount,
  // Filas nuevas o repetidas sin estos datos, que Cenit exige: se completan con el valor habitual y se avisa antes de importar.
  defaults: object({ document: count, paymentSituation: count }), missingColumns: Type.Array(Type.String()),
}) });
export type ImportPreview = Static<typeof ImportPreviewResponseSchema>['data'];
/** Acompaña al mismo archivo revisado: `accepted` son las filas repetidas que la persona decidió importar. */
export const ImportRequestSchema = object({
  operationId: uuid,
  expectedNew: count, accepted: Type.Array(Type.Integer({ minimum: 1 }), { uniqueItems: true, maxItems: IMPORT_LIMITS.maxRows }),
});
export type ImportRequest = Static<typeof ImportRequestSchema>;
export const ImportResponseSchema = object({ data: object({ created: Type.Integer({ minimum: 1 }), dateFrom: date, dateTo: date }) });
export type ImportResult = Static<typeof ImportResponseSchema>['data'];
