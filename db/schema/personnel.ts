import { sql } from 'drizzle-orm';
import { jsonb, primaryKey, text } from 'drizzle-orm/pg-core';
import type { StaffCommissionDetails } from '../../packages/contracts/src/personnel/index.js';
import { cenit } from './academic.js';

export const personnelStaff = cenit.table('personnel_staff', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  unit: text('unit').notNull(),
  rut: text('rut'),
  commission: jsonb('commission').$type<StaffCommissionDetails>(),
  searchText: text('search_text').generatedAlwaysAs(sql`cenit.normalize_purchase_search(name || ' ' || unit || ' ' || coalesce(commission->>'position', '') || ' ' || coalesce(translate(rut, '.-', ''), ''))`),
});

// Combinaciones de financiamiento reutilizables de las comisiones, sin vínculo con el funcionario.
export const personnelFundingCodes = cenit.table('personnel_funding_codes', {
  institution: text('institution').notNull(),
  organization: text('organization').notNull(),
  unit: text('unit').notNull(),
  project: text('project').notNull(),
}, t => [primaryKey({ columns: [t.institution, t.organization, t.unit, t.project] })]);
