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
  version: Type.Integer({ minimum: 1 }),
}, { additionalProperties: false });
export const ManagedUserResponseSchema = Type.Object({ data: ManagedUserSchema }, { additionalProperties: false });
export const UsersQuerySchema = Type.Object({
  q: Type.Optional(Type.String({ maxLength: 200 })), role: Type.Optional(AccountRoleSchema),
  status: Type.Optional(Type.Union([Type.Literal('active'), Type.Literal('inactive')])),
  page: Type.Optional(Type.Integer({ minimum: 1, maximum: 100000 })),
}, { additionalProperties: false });
export const UsersResponseSchema = Type.Object({ data: Type.Array(ManagedUserSchema), total: Type.Integer({ minimum: 0 }), page: Type.Integer({ minimum: 1 }), pageSize: Type.Literal(20) }, { additionalProperties: false });
export const UserCreateSchema = Type.Object({ name: AccountSchema.properties.name, email: AccountEmailSchema,
  role: Type.Union([Type.Literal('docente'), Type.Literal('administrativo'), Type.Literal('administrador')]),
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
