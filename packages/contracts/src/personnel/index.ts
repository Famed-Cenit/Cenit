import { Type, type Static } from '@sinclair/typebox';

// Contrato provisional: conserva las entradas del formulario sin guardar ni calcular viáticos.
const text = (maxLength = 500) => Type.String({ maxLength });
const staffId = Type.String({ pattern: '^[0-9a-f]{64}$' });
const fundingCode = Type.Object({
  institution: text(32), organization: text(32), unit: text(32), project: text(32),
}, { additionalProperties: false });
const fundingRow = Type.Object({ ...fundingCode.properties, percent: text(16) }, { additionalProperties: false });
export type PersonnelFundingCode = Static<typeof fundingCode>;
export const PersonnelFundingResponseSchema = Type.Object({ data: Type.Array(fundingCode) }, { additionalProperties: false });

export const ServiceCommissionSchema = Type.Object({
  staffId: Type.Optional(staffId),
  name: text(500), position: text(500), unit: text(500),
  group: Type.Union([Type.Literal(''), Type.Literal('I'), Type.Literal('II'), Type.Literal('III')]), category: Type.Union([Type.Literal(''), Type.Literal('academico'), Type.Literal('no_academico'), Type.Literal('directivo'), Type.Literal('otro')]), categoryOther: text(500),
  plant: Type.Union([Type.Literal(''), Type.Literal('oficial'), Type.Literal('especial'), Type.Literal('temporal')]), territory: Type.Union([Type.Literal(''), Type.Literal('nacional'), Type.Literal('extranjero')]), place: text(500),
  from: text(10), to: text(10), daysWithStay: text(16), daysWithoutStay: text(16), totalDays: text(16),
  allowance: text(32), currency: Type.Union([Type.Literal(''), Type.Literal('CLP'), Type.Literal('USD')]), funding: Type.Tuple([fundingRow, fundingRow]),
  activity: Type.Union([Type.Literal('evento'), Type.Literal('descripcion')]), eventName: text(500), eventOrganizer: text(500), eventWork: text(2000),
  eventProject: text(500), eventNotes: text(500), description: text(2000),
}, { additionalProperties: false });
export type ServiceCommission = Static<typeof ServiceCommissionSchema>;

export const ServiceCommissionErrorsSchema = Type.Object({ error: Type.Object({
  code: Type.Literal('VALIDATION_ERROR'), message: Type.String(), requestId: Type.String(),
  fields: Type.Record(Type.String(), Type.String()),
}, { additionalProperties: false }) }, { additionalProperties: false });
// Mismo formato de errores por campo para todos los documentos de Personal.
export const PersonnelPdfErrorsSchema = ServiceCommissionErrorsSchema;

// Solicitud de permiso (hoja SOL. PERMISO). Contrato provisional: no calcula días ni registra la solicitud.
export const leaveTypes = [
  'dia_administrativo', 'administrativo_todo_evento', 'por_hora', 'vacaciones_pendientes', 'matrimonio', 'comision_servicio', 'teletrabajo',
  'permiso_especial_sindicatos', 'cumpleanos', 'logro_sindical', 'nacimiento_hijo', 'defuncion_familiar', 'sin_goce_sueldo', 'vacaciones_progresivas',
] as const;
export type LeaveType = typeof leaveTypes[number];

export const LeaveRequestSchema = Type.Object({
  staffId: Type.Optional(staffId),
  requestDate: text(10), name: text(500), rut: text(12), unit: text(500),
  type: Type.Union([Type.Literal(''), ...leaveTypes.map(type => Type.Literal(type))]),
  from: text(10), to: text(10), totalDays: text(16),
  hours: text(2), minutes: text(2), startTime: text(5), endTime: text(5), recoveryDate: text(10),
  notes: text(500),
}, { additionalProperties: false });
export type LeaveRequest = Omit<Static<typeof LeaveRequestSchema>, 'type'> & { type: LeaveType | '' };

const { position, group, category, categoryOther, plant } = ServiceCommissionSchema.properties;
const commissionDetails = Type.Object({ position, group, category, categoryOther, plant }, { additionalProperties: false });
export type StaffCommissionDetails = Static<typeof commissionDetails>;
const staffProfile = Type.Object({
  id: staffId, name: text(), unit: text(), rut: Type.Union([text(12), Type.Null()]),
  commission: Type.Union([commissionDetails, Type.Null()]),
}, { additionalProperties: false });
export const StaffSearchQuerySchema = Type.Object({ q: Type.String({ minLength: 2, maxLength: 255, pattern: '\\S' }) }, { additionalProperties: false });
export const StaffSearchResponseSchema = Type.Object({ data: Type.Array(staffProfile, { maxItems: 6 }) }, { additionalProperties: false });
export const StaffUnitsResponseSchema = Type.Object({ data: Type.Array(text()) }, { additionalProperties: false });
export type StaffProfile = Static<typeof staffProfile>;
export * from './forms.js';
export * from './leave-validation.js';
