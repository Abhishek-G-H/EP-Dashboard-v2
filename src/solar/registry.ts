import type { PoolClient } from 'pg';
import type { NormalizedBatch } from './types.ts';

export interface RegistryIds { sites: Map<string, number>; systems: Map<string, number>; devices: Map<string, number> }
export const deviceKey = (systemCode: string, type: string, ref: string) => `${systemCode}|${type}|${ref}`;

/** Asset registry: Organization → Site → System → Equipment. Upserts never overwrite a known capacity with NULL. */
export async function syncRegistry(c: PoolClient, b: NormalizedBatch): Promise<RegistryIds> {
  const org = (await c.query(
    `INSERT INTO solar.organizations(code, name) VALUES ('PMHBL','Petronet MHB Limited')
     ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name RETURNING id`)).rows[0].id as number;
  const ids: RegistryIds = { sites: new Map(), systems: new Map(), devices: new Map() };
  for (const s of b.sites) {
    const r = await c.query(
      `INSERT INTO solar.sites(org_id, code, name, vendor, kind, vendor_site_ref, installed_capacity_wp, capacity_source, attributes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, attributes = solar.sites.attributes || EXCLUDED.attributes,
         installed_capacity_wp = COALESCE(EXCLUDED.installed_capacity_wp, solar.sites.installed_capacity_wp),
         capacity_source = COALESCE(EXCLUDED.capacity_source, solar.sites.capacity_source)
       RETURNING id`, [org, s.code, s.name, s.vendor, s.kind, s.vendorSiteRef, s.capacityWp, s.capacitySource, s.attributes]);
    ids.sites.set(s.code, r.rows[0].id);
  }
  for (const s of b.systems) {
    const r = await c.query(
      `INSERT INTO solar.systems(site_id, code, name, vendor_system_ref, installed_capacity_wp, capacity_source, commissioned_on, attributes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, attributes = solar.systems.attributes || EXCLUDED.attributes,
         installed_capacity_wp = COALESCE(EXCLUDED.installed_capacity_wp, solar.systems.installed_capacity_wp),
         capacity_source = COALESCE(EXCLUDED.capacity_source, solar.systems.capacity_source),
         commissioned_on = COALESCE(EXCLUDED.commissioned_on, solar.systems.commissioned_on)
       WHERE solar.systems.site_id = EXCLUDED.site_id
       RETURNING id`, [ids.sites.get(s.siteCode), s.code, s.name, s.vendorSystemRef, s.capacityWp, s.capacitySource, s.commissionedOn, s.attributes]);
    // Plant isolation: a system code that already belongs to another site must never be overwritten.
    if (!r.rows.length) throw new Error(`System code ${s.code} already belongs to a different site; refusing to merge plants`);
    ids.systems.set(s.code, r.rows[0].id);
  }
  // Devices in bulk (233 strings + 22 inverters): one statement per 500 rows.
  for (let i = 0; i < b.devices.length; i += 500) {
    const chunk = b.devices.slice(i, i + 500), params: unknown[] = [];
    const values = chunk.map((d, k) => { params.push(ids.systems.get(d.systemCode), d.type, d.ref, d.displayName, d.ratedW, d.attributes); const o = k * 6; return `($${o + 1},$${o + 2},$${o + 3},$${o + 4},$${o + 5},$${o + 6})`; });
    const r = await c.query(
      `INSERT INTO solar.devices(system_id, device_type, vendor_device_ref, display_name, rated_capacity_w, attributes) VALUES ${values.join(',')}
       ON CONFLICT (system_id, device_type, vendor_device_ref) DO UPDATE SET display_name = EXCLUDED.display_name,
         rated_capacity_w = COALESCE(EXCLUDED.rated_capacity_w, solar.devices.rated_capacity_w), attributes = solar.devices.attributes || EXCLUDED.attributes
       RETURNING id, system_id, device_type, vendor_device_ref`, params);
    const codeById = new Map([...ids.systems].map(([k, v]) => [v, k]));
    for (const row of r.rows) ids.devices.set(deviceKey(codeById.get(row.system_id)!, row.device_type, row.vendor_device_ref), row.id);
  }
  return ids;
}
