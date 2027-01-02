import type { PlansResponse } from '@cenit/contracts/academic';

export const NUTRITION = 'nutricion-dietetica';
/** Nombre de una malla: el que le puso la administración o, en las cargadas desde los catálogos del equipo, el de siempre. */
export const catalogLabel = (version: string, label?: string | null) => label ?? (version === 'argos-201810' ? 'Malla antigua · 201810'
  : /^argos-202610(?:-r2)?$/.test(version) ? 'Malla nueva · 202610'
  : version === 'diagrama-r2' ? 'Malla nueva · referencia' : `Malla · ${version}`);
const currentVersions = ['argos-202610-r2', 'argos-202610', 'diagrama-r2'];
export type OfferedCatalog = { planId: string; planName: string; version: string; label: string };

/**
 * Mallas publicadas que se ofrecen para consultar: en Nutrición la antigua y la vigente (las que reemplazó se omiten) y,
 * en cualquier carrera, las que la administración creó o nombró.
 */
export function offeredCatalogs(plans: PlansResponse['data']) {
  const nutrition = plans.find(plan => plan.planId === NUTRITION);
  const current = currentVersions.find(version => nutrition?.versions.some(item => item.version === version));
  const offered = plans.flatMap(plan => plan.versions.filter(item => item.label || (plan === nutrition && [current, 'argos-201810'].includes(item.version)))
    .map((item): OfferedCatalog => ({ planId: plan.planId, planName: plan.name, version: item.version, label: catalogLabel(item.version, item.label) })));
  return { current, offered };
}
