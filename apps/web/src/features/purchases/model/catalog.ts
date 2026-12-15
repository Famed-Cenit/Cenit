import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getPurchaseCatalog } from '../api/purchases.js';
import type { ComboOption } from '../../../shared/components/Combobox.js';
import { catalogName } from '../../../shared/lib/text-case.js';

const recordedOptions = (codes: string[]): ComboOption[] => codes.map(value => ({ value, group: 'De compras guardadas' }));

/**
 * Los catálogos oficiales dan nombre a los códigos. Los códigos ingresados en compras también se pueden volver a elegir.
 */
export function useCatalogOptions(unitCode?: string | null) {
  const catalog = useQuery({ queryKey: ['purchases', 'catalog'], queryFn: ({ signal }) => getPurchaseCatalog(signal), staleTime: 60_000 });
  const data = useMemo(() => catalog.data && { ...catalog.data.data,
    units: catalog.data.data.units.map(unit => ({ ...unit, name: catalogName(unit.name) })),
    projects: catalog.data.data.projects.map(project => ({ ...project, name: catalogName(project.name) })),
    accounts: catalog.data.data.accounts.map(account => ({ ...account, name: catalogName(account.name) })) }, [catalog.data]);
  const unitOptions = useMemo<ComboOption[]>(() => [
    ...recordedOptions(data?.recordedCodes?.units ?? []),
    ...(data?.units ?? []).map(unit => ({ value: unit.code, label: unit.name, group: unit.famed ? 'Facultad de Medicina' : 'Otras unidades' })),
  ], [data]);
  const projectOptions = useMemo<ComboOption[]>(() => {
    const projects = data?.projects ?? [];
    const own = projects.filter(project => project.unitCode === unitCode);
    const group = own.length ? `Proyectos de la unidad ${unitCode}` : 'Todos los proyectos de la Facultad';
    const official = new Map((own.length ? own : projects).map(project => [project.code, { value: project.code, label: project.name, group }]));
    const history = (data?.recordedCodes?.projects ?? [])
      .filter(project => (!unitCode || !project.unitCode || project.unitCode === unitCode) && !official.has(project.code));
    return [...recordedOptions([...new Set(history.map(project => project.code))]), ...official.values()];
  }, [data, unitCode]);
  const accountOptions = useMemo<ComboOption[]>(() => [
    ...recordedOptions(data?.recordedCodes?.accounts ?? []),
    ...[...(data?.accounts ?? [])].sort((a, b) => Number(b.famed) - Number(a.famed))
      .map(item => ({ value: item.code, label: item.name, group: item.famed ? 'Cuentas que usa la Facultad' : 'Plan de cuentas UCN' })),
  ], [data]);
  const unitName = (code: string | null) => data?.units.find(unit => unit.code === code)?.name ?? null;
  const projectName = (code: string | null, unit: string | null = unitCode ?? null) => data?.projects.find(project => project.code === code && (!unit || project.unitCode === unit))?.name
    ?? data?.projects.find(project => project.code === code)?.name ?? null;
  /** «Nombre de unidad» es el nombre que el catálogo liga al código de unidad. */
  const areaOfUnit = (code: string | null) => data?.units.find(item => item.code === code)?.name ?? null;
  const unitOfArea = (name: string | null) => name ? data?.units.find(item => item.name === name)?.code ?? null : null;
  const areaOptions = useMemo<ComboOption[]>(() => {
    const seen = new Set<string>();
    return (data?.units ?? []).filter(unit => !seen.has(unit.name) && seen.add(unit.name))
      .map(unit => ({ value: unit.name, label: unit.code, group: unit.famed ? 'Facultad de Medicina' : 'Otras unidades' }));
  }, [data]);
  const accountName = (code: string | null) => data?.accounts.find(item => item.code === code)?.name ?? null;
  return { catalog, unitOptions, projectOptions, accountOptions, unitName, areaOfUnit, unitOfArea, areaOptions, projectName, accountName };
}
