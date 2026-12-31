import { Type, type Static } from '@sinclair/typebox';
export * from './google.js';

export const AccountRoleSchema = Type.Union([Type.Literal('docente'), Type.Literal('estudiante'), Type.Literal('administrativo'), Type.Literal('administrador')]);
export type AccountRole = Static<typeof AccountRoleSchema>;
// Same expression in the DB; deliberately no institutional domain/verification policy.
export const AccountEmailSchema = Type.String({ minLength: 3, maxLength: 254, pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$' });
export const LoginRequestSchema = Type.Object({
  email: AccountEmailSchema, password: Type.String({ minLength: 1, maxLength: 128 }),
}, { additionalProperties: false });
export const AccountSchema = Type.Object({
  id: Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' }),
  email: AccountEmailSchema, name: Type.String({ minLength: 1, maxLength: 200 }), role: AccountRoleSchema,
}, { additionalProperties: false });
export const SessionResponseSchema = Type.Object({ data: Type.Object({
  account: AccountSchema,
  expiresAt: Type.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' }),
}, { additionalProperties: false }) }, { additionalProperties: false });
export const LogoutRequestSchema = Type.Object({}, { additionalProperties: false });
export type LoginRequest = Static<typeof LoginRequestSchema>;
export type Account = Static<typeof AccountSchema>;
export const accountRoleLabels: Record<AccountRole, string> = { docente: 'Docente', estudiante: 'Estudiante', administrativo: 'Administrativo', administrador: 'Administrador del sistema' };
export type SessionResponse = Static<typeof SessionResponseSchema>;
export const GooglePictureUrlSchema = Type.String({ maxLength: 2048, pattern: '^https://([a-z0-9-]+\\.)*googleusercontent\\.com/[^\\s]*$' });
export const ProfileResponseSchema = Type.Object({ data: Type.Object({
  account: AccountSchema,
  google: Type.Object({
    enabled: Type.Boolean(), linked: Type.Boolean(),
    email: Type.Union([AccountEmailSchema, Type.Null()]),
    pictureUrl: Type.Union([GooglePictureUrlSchema, Type.Null()]),
  }, { additionalProperties: false }),
}, { additionalProperties: false }) }, { additionalProperties: false });
export type ProfileResponse = Static<typeof ProfileResponseSchema>;

export const ManagedUserSchema = Type.Object({ ...AccountSchema.properties,
  active: Type.Boolean(), googleEmail: AccountEmailSchema, googleEnabled: Type.Boolean(), googleLinked: Type.Boolean(),
  /** Tiene perfil y matrícula académica; mientras exista, su rol de estudiante no cambia. */
  hasHistory: Type.Boolean(),
  version: Type.Integer({ minimum: 1 }),
}, { additionalProperties: false });
export const ManagedUserResponseSchema = Type.Object({ data: ManagedUserSchema }, { additionalProperties: false });
export const UsersQuerySchema = Type.Object({
  q: Type.Optional(Type.String({ maxLength: 200 })), role: Type.Optional(AccountRoleSchema),
  // `pending`: habilitada que aún no ingresa con Google. `withoutHistory`: estudiante sin historial cargado.
  status: Type.Optional(Type.Union([Type.Literal('active'), Type.Literal('inactive'), Type.Literal('pending'), Type.Literal('withoutHistory')])),
  page: Type.Optional(Type.Integer({ minimum: 1, maximum: 100000 })),
}, { additionalProperties: false });
export const UsersResponseSchema = Type.Object({ data: Type.Array(ManagedUserSchema), total: Type.Integer({ minimum: 0 }), page: Type.Integer({ minimum: 1 }), pageSize: Type.Literal(24) }, { additionalProperties: false });
export const UserCreateSchema = Type.Object({ name: AccountSchema.properties.name, email: AccountEmailSchema,
  role: AccountRoleSchema,
}, { additionalProperties: false });
export const UserUpdateSchema = Type.Object({ name: AccountSchema.properties.name, role: AccountRoleSchema,
  active: Type.Boolean(), googleEnabled: Type.Boolean(), expectedVersion: Type.Integer({ minimum: 1 }),
}, { additionalProperties: false });
export const UserParamsSchema = Type.Object({ id: AccountSchema.properties.id }, { additionalProperties: false });
export type ManagedUser = Static<typeof ManagedUserSchema>;
export type UsersQuery = Static<typeof UsersQuerySchema>;
export type UsersResponse = Static<typeof UsersResponseSchema>;
export type UserCreate = Static<typeof UserCreateSchema>;
export type UserUpdate = Static<typeof UserUpdateSchema>;

// Un mismo cambio para varias cuentas: se aplica a todas o a ninguna.
export const UsersBulkUpdateSchema = Type.Object({
  users: Type.Array(Type.Object({ id: AccountSchema.properties.id, expectedVersion: Type.Integer({ minimum: 1 }) }, { additionalProperties: false }), { minItems: 1, maxItems: 100 }),
  role: Type.Optional(AccountRoleSchema), active: Type.Optional(Type.Boolean()),
}, { additionalProperties: false, minProperties: 2 });
export const ManagedUsersResponseSchema = Type.Object({ data: Type.Array(ManagedUserSchema) }, { additionalProperties: false });
export type UsersBulkUpdate = Static<typeof UsersBulkUpdateSchema>;

const Count = Type.Integer({ minimum: 0 });
/** Personas por rol y últimos ingresos para el Inicio del administrador e Ingreso UCN. Un ingreso es una sesión iniciada. */
export const UsersSummaryResponseSchema = Type.Object({ data: Type.Object({
  total: Count,
  roles: Type.Object({ estudiante: Count, docente: Count, administrativo: Count, administrador: Count }, { additionalProperties: false }),
  /** Cuentas por dominio del correo Google autorizado y cuántas de ellas han ingresado alguna vez. */
  domains: Type.Array(Type.Object({ domain: Type.String(), accounts: Count, entered: Count }, { additionalProperties: false })),
  /** Hasta cuatro personas de cada rol, para las carpetas de Inicio. */
  people: Type.Array(Type.Object({ id: AccountSchema.properties.id, name: AccountSchema.properties.name, role: AccountRoleSchema, active: Type.Boolean() }, { additionalProperties: false }), { maxItems: 16 }),
  recent: Type.Array(Type.Object({ ...AccountSchema.properties, at: Type.String() }, { additionalProperties: false }), { maxItems: 20 }),
}, { additionalProperties: false }) }, { additionalProperties: false });
export type UsersSummary = Static<typeof UsersSummaryResponseSchema>['data'];

export const studentDomain = 'alumnos.ucn.cl';
export const AccessDomainSchema = Type.Object({
  domain: Type.Union([Type.Literal('alumnos.ucn.cl'), Type.Literal('ucn.cl'), Type.Literal('ce.ucn.cl')]),
  allowed: Type.Boolean(),
  /** Crea la cuenta de estudiante al ingresar; sólo existe para el dominio de estudiantes. */
  autoCreate: Type.Boolean(),
}, { additionalProperties: false });
export const AccessEmailSchema = Type.Object({ email: AccountEmailSchema, hasAccount: Type.Boolean(), own: Type.Boolean() }, { additionalProperties: false });
export const AccessPolicyResponseSchema = Type.Object({ data: Type.Object({
  domains: Type.Array(AccessDomainSchema), emails: Type.Array(AccessEmailSchema),
}, { additionalProperties: false }) }, { additionalProperties: false });
export const AccessDomainParamsSchema = Type.Object({ domain: AccessDomainSchema.properties.domain }, { additionalProperties: false });
export const AccessDomainUpdateSchema = Type.Object({ allowed: Type.Boolean(), autoCreate: Type.Boolean() }, { additionalProperties: false });
export const AccessEmailInputSchema = Type.Object({ email: AccountEmailSchema }, { additionalProperties: false });
export type AccessDomain = Static<typeof AccessDomainSchema>;
export type AccessPolicy = Static<typeof AccessPolicyResponseSchema>['data'];
export type AccessDomainUpdate = Static<typeof AccessDomainUpdateSchema>;
