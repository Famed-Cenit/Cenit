import type { Icon } from '@phosphor-icons/react';
import type { AccountRole } from '@cenit/contracts/auth';
import { BriefcaseIcon } from '@phosphor-icons/react/dist/csr/Briefcase';
import { ChalkboardTeacherIcon } from '@phosphor-icons/react/dist/csr/ChalkboardTeacher';
import { GraduationCapIcon } from '@phosphor-icons/react/dist/csr/GraduationCap';
import { PackageIcon } from '@phosphor-icons/react/dist/csr/Package';
import { ShieldCheckIcon } from '@phosphor-icons/react/dist/csr/ShieldCheck';
import { ShoppingCartSimpleIcon } from '@phosphor-icons/react/dist/csr/ShoppingCartSimple';
import { StudentIcon } from '@phosphor-icons/react/dist/csr/Student';
import { UserPlusIcon } from '@phosphor-icons/react/dist/csr/UserPlus';
import { UsersIcon } from '@phosphor-icons/react/dist/csr/Users';

export type ModuleAccess = 'Ve y edita' | 'Consulta' | 'Sólo lo suyo';
export type AppModule = { key: string; name: string; menu: string; to: string; icon: Icon; data: string; access: Partial<Record<AccountRole, ModuleAccess>> & { administrador: ModuleAccess } };

// Lista única: un módulo nuevo se agrega aquí y aparece en el menú, en la ficha de cada cuenta y en Módulos.
// Describe los permisos para mostrarlos; quien los hace cumplir es siempre el servidor de cada módulo.
export const modules: AppModule[] = [
  { key: 'compras', name: 'Compras', menu: 'Registro de compras', to: '/administracion/compras', icon: ShoppingCartSimpleIcon, data: 'Registro de gastos', access: { administrador: 'Ve y edita', administrativo: 'Ve y edita' } },
  { key: 'personal', name: 'Personal', menu: 'Personal', to: '/administracion/personal', icon: UsersIcon, data: 'Comisiones y permisos', access: { administrador: 'Ve y edita', administrativo: 'Ve y edita' } },
  { key: 'bienes', name: 'Bienes', menu: 'Bienes', to: '/administracion/bienes', icon: PackageIcon, data: 'Inventario y préstamos', access: { administrador: 'Ve y edita', administrativo: 'Ve y edita' } },
  { key: 'academico', name: 'Académico', menu: 'Académico', to: '/academico', icon: GraduationCapIcon, data: 'Mallas e historiales', access: { administrador: 'Ve y edita', docente: 'Consulta', estudiante: 'Sólo lo suyo' } },
];
/** Pestañas de Administrar; `create` es el botón principal de la que permite agregar algo. */
export const adminTabs: { to: string; label: string; create?: { label: string; icon: Icon } }[] = [
  { to: '/administracion/usuarios', label: 'Cuentas', create: { label: 'Nueva cuenta', icon: UserPlusIcon } },
  { to: '/administracion/usuarios/ingreso', label: 'Ingreso UCN' },
  { to: '/administracion/usuarios/modulos', label: 'Módulos' },
  { to: '/administracion/usuarios/mallas', label: 'Mallas' },
];
export const modulesFor = (role: AccountRole) => modules.filter(module => module.access[role]);
/** Orden en que se muestran los roles: de más a menos acceso. */
export const roleOrder: AccountRole[] = ['administrador', 'administrativo', 'docente', 'estudiante'];
/** Nombre corto para tarjetas y listas; el completo es «Administrador del sistema». */
export const roleNames: Record<AccountRole, string> = { estudiante: 'Estudiante', docente: 'Docente', administrativo: 'Administrativo', administrador: 'Administrador' };
export const roleGroups: Record<AccountRole, string> = { estudiante: 'Estudiantes', docente: 'Docentes', administrativo: 'Administrativos', administrador: 'Administradores' };
export const roleIcons: Record<AccountRole, Icon> = { estudiante: StudentIcon, docente: ChalkboardTeacherIcon, administrativo: BriefcaseIcon, administrador: ShieldCheckIcon };
export const accountsLink = (role: AccountRole) => `/administracion/usuarios?role=${role}`;
