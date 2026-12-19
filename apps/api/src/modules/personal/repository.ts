import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import type { PersonnelFundingCode, StaffProfile } from '@cenit/contracts/personnel';

const rutKey = (rut: string | null) => rut?.replace(/[.-]/g, '').replace(/^0+(?=\d)/, '').toUpperCase() ?? null;
const profileFields = 'id,name,unit,rut,commission';
type StaffInput = Omit<StaffProfile, 'id'> & { staffId?: string };

export class PersonnelRepository {
  constructor(private readonly pool: Pool) {}

  async search(query: string) {
    const text = /^[0-9.\s-]+k?$/i.test(query) ? query.trim().replace(/[.-]/g, '') : query.trim();
    if (text.trim().length < 2) return [];
    const { rows } = await this.pool.query<StaffProfile>(`SELECT ${profileFields} FROM cenit.personnel_staff
      WHERE NOT EXISTS (
        SELECT 1 FROM unnest(regexp_split_to_array(cenit.normalize_purchase_search($1), '[[:space:]]+')) AS term
        WHERE strpos(search_text, term)=0
      ) ORDER BY name,unit,rut NULLS LAST,id LIMIT 6`, [text]);
    return rows;
  }

  async units() {
    const { rows } = await this.pool.query<{ unit: string }>('SELECT DISTINCT unit FROM cenit.personnel_staff ORDER BY unit');
    return rows.map(row => row.unit);
  }

  async fundingCodes() {
    const { rows } = await this.pool.query<PersonnelFundingCode>(`SELECT institution,organization,unit,project
      FROM cenit.personnel_funding_codes ORDER BY institution,organization,unit,project`);
    return rows;
  }

  /** El RUT identifica un perfil. Sin RUT se recuerda la ficha exacta, sin unir homónimos. */
  async remember(input: StaffInput, funding: PersonnelFundingCode[] = []) {
    const name = input.name.trim(), unit = input.unit.trim();
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      const { rows: [picked] } = input.staffId ? await db.query<StaffProfile>(`SELECT ${profileFields}
        FROM cenit.personnel_staff WHERE id=$1 AND name=$2 FOR UPDATE`, [input.staffId, name]) : { rows: [] };
      const samePerson = picked && (!input.rut || !picked.rut || rutKey(input.rut) === rutKey(picked.rut));
      const rut = input.rut?.trim() ?? (samePerson ? picked.rut : null);
      const commission = input.commission ?? (samePerson && !picked.rut ? picked.commission : null);
      const id = createHash('sha256').update(JSON.stringify(rut ? ['rut', rutKey(rut)] : [name, unit, commission])).digest('hex');
      await db.query(`INSERT INTO cenit.personnel_staff AS staff (id,name,unit,rut,commission) VALUES ($1,$2,$3,$4,$5)
        ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,unit=EXCLUDED.unit,rut=EXCLUDED.rut,
          commission=coalesce(EXCLUDED.commission,staff.commission)`, [id, name, unit, rut, commission]);
      if (samePerson && !picked.rut && picked.id !== id) await db.query('DELETE FROM cenit.personnel_staff WHERE id=$1', [picked.id]);
      // Orden fijo de bloqueo cuando dos comisiones usan las mismas fuentes en un orden distinto.
      const combinations = funding.map(row => [row.institution.trim(), row.organization.trim(), row.unit.trim(), row.project.trim()]).filter(row => row.every(Boolean));
      if (combinations.length) await db.query(`INSERT INTO cenit.personnel_funding_codes (institution,organization,unit,project)
        SELECT cols->>0,cols->>1,cols->>2,cols->>3 FROM jsonb_array_elements($1) cols ORDER BY cols
        ON CONFLICT DO NOTHING`, [JSON.stringify(combinations)]);
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  }
}
