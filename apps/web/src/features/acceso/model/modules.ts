import type { Icon } from '@phosphor-icons/react';
import type { AccountRole } from '@cenit/contracts/auth';
import { GraduationCapIcon } from '@phosphor-icons/react/dist/csr/GraduationCap';
import { PackageIcon } from '@phosphor-icons/react/dist/csr/Package';
import { ShoppingCartSimpleIcon } from '@phosphor-icons/react/dist/csr/ShoppingCartSimple';
import { UsersIcon } from '@phosphor-icons/react/dist/csr/Users';

export type ModuleAccess = 'Ver y editar' | 'Consultar' | 'Sólo lo suyo';
export type AppModule = { key: string; name: string; menu: string; to: string; icon: Icon; data: string; access: Partial<Record<AccountRole, ModuleAccess>> & { administrador: ModuleAccess } };

// Lista única: un módulo nuevo se agrega aquí y aparece en el menú, en la ficha de cada cuenta y en Módulos.
// Describe los permisos para mostrarlos; quien los hace cumplir es siempre el servidor de cada módulo.
export const modules: AppModule[] = [
  { key: 'compras', name: 'Compras', menu: 'Registro de compras', to: '/administracion/compras', icon: ShoppingCartSimpleIcon, data: 'Registro de gastos', access: { administrador: 'Ver y editar', administrativo: 'Ver y editar' } },
  { key: 'personal', name: 'Personal', menu: 'Personal', to: '/administracion/personal', icon: UsersIcon, data: 'Comisiones y permisos', access: { administrador: 'Ver y editar', administrativo: 'Ver y editar' } },
  { key: 'bienes', name: 'Bienes', menu: 'Bienes', to: '/administracion/bienes', icon: PackageIcon, data: 'Inventario y préstamos', access: { administrador: 'Ver y editar', administrativo: 'Ver y editar' } },
  { key: 'academico', name: 'Académico', menu: 'Académico', to: '/academico', icon: GraduationCapIcon, data: 'Mallas e historiales', access: { administrador: 'Consultar', docente: 'Consultar', estudiante: 'Sólo lo suyo' } },
];
export const modulesFor = (role: AccountRole) => modules.filter(module => module.access[role]);
export const roleSummary: Record<AccountRole, string> = {
  estudiante: 'Su avance académico', docente: 'Consulta académica', administrativo: 'Compras, Personal y Bienes', administrador: 'Todo, más las cuentas',
};
export const roleOrder: AccountRole[] = ['estudiante', 'docente', 'administrativo', 'administrador'];
/** Nombre corto para tarjetas y listas; el completo es «Administrador del sistema». */
export const roleNames: Record<AccountRole, string> = { estudiante: 'Estudiante', docente: 'Docente', administrativo: 'Administrativo', administrador: 'Administrador' };
