import { Type, type TProperties, type TSchema } from '@sinclair/typebox';

// Piezas que repiten los contratos. Son internas: no se exportan desde el paquete.
export const object = <T extends TProperties>(fields: T) => Type.Object(fields, { additionalProperties: false });
export const nullable = <T extends TSchema>(schema: T) => Type.Union([schema, Type.Null()]);
export const uuid = Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
export const amount = Type.String({ pattern: '^(0|[1-9][0-9]*)$' });
