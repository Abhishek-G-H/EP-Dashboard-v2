import { db } from './index';
import { inspectionRecords } from './schema';
import { sql } from 'drizzle-orm';
import { SAMPLE_EARTHING_REPORT } from '../lib/sampleData';
import { upsertInspectionRecords } from './inspectionRecords';

export async function seedDatabaseIfEmptyOrNull() {
  try {
    // Check if database already has any records
    const countRes = await db.select({ count: sql<number>`count(*)` }).from(inspectionRecords);
    const existingCount = Number(countRes[0]?.count || 0);

    if (existingCount > 0) {
      console.log(`[Seed] Database already contains ${existingCount} records. Skipping automatic sample data seed.`);
      return;
    }

    const recordsToSeed: any[] = [];

    // Helper to extract numeric value
    function parseNum(val: any): number | null {
      if (val === null || val === undefined || val === '' || val === '-') return null;
      const str = String(val).replace(/[^0-9.-]/g, '');
      const num = parseFloat(str);
      return isNaN(num) ? null : num;
    }

    // Generate Pre-Monsoon and Post-Monsoon records for 2024 and 2025
    const yearsSeasons = [
      { year: '2024', season: 'Pre Monsoon', epMultiplier: 0.92, gridMultiplier: 0.95 },
      { year: '2024', season: 'Post Monsoon', epMultiplier: 1.0, gridMultiplier: 1.0 },
      { year: '2025', season: 'Pre Monsoon', epMultiplier: 0.95, gridMultiplier: 0.96 },
      { year: '2025', season: 'Post Monsoon', epMultiplier: 1.08, gridMultiplier: 1.04 },
    ];

    for (const ys of yearsSeasons) {
      const tableData = SAMPLE_EARTHING_REPORT.table;
      for (let idx = 0; idx < tableData.length; idx++) {
        const row = tableData[idx];
        const pitNo = row['Earth Pit No.'] || `EP-${String(idx + 1).padStart(2, '0')}`;
        
        const rawEp = parseNum(row['EP. Value in ohm'] ?? row['epValue']);
        const rawGrid = parseNum(row['Grid. Value in ohm'] ?? row['gridValue']);

        const epVal = rawEp !== null ? Number((rawEp * ys.epMultiplier).toFixed(2)) : null;
        const gridVal = rawGrid !== null ? Number((rawGrid * ys.gridMultiplier).toFixed(2)) : null;

        recordsToSeed.push({
          year: ys.year,
          location: 'Mangalore',
          season: ys.season,
          earthPitNo: pitNo,
          inspectionDate: ys.season.includes('Pre') ? `15.05.${ys.year}` : `20.10.${ys.year}`,
          epValue: epVal !== null ? String(epVal) : null,
          gridValue: gridVal !== null ? String(gridVal) : null,
          description: row['Description'] || null,
          checkForExternalDamage: row['Check for External Damages'] || 'Good',
          checkForAvailabilityOfPitMarkers: row['Check for availability of Pit Markers'] || 'Available',
          checkContinuityOfEarthingConductors: row['Check continuity of Earthing conductors'] || 'OK',
          remarks: row['Remarks'] || null,
          reviewByName: 'John Doe',
          reviewByDesignation: 'Lead Electrical Engineer',
          workDoneByName: 'A. Sharma',
          workDoneByDesignation: 'Technician',
          equipmentNo: null,
          permitNo: null,
        });
      }
    }

    console.log(`[Seed] Seeding ${recordsToSeed.length} earthing inspection records into PostgreSQL...`);
    const res = await upsertInspectionRecords(recordsToSeed);
    console.log(`[Seed] Successfully seeded ${res.saved.length} records!`);
    return res;
  } catch (err) {
    console.error('[Seed] Failed to seed database:', err);
  }
}
