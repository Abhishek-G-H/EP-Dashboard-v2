import { db } from './index.ts';
import { inspectionRecords } from './schema.ts';
import { eq, and, sql, inArray, or, ilike } from 'drizzle-orm';

export interface InspectionRecordInput {
  year: string;
  location: string;
  season: string;
  earthPitNo?: string;
  inspectionDate?: string | null;
  epValue?: string | number | null;
  gridValue?: string | number | null;
  description?: string | null;
  checkForExternalDamage?: string | null;
  checkForAvailabilityOfPitMarkers?: string | null;
  checkContinuityOfEarthingConductors?: string | null;
  remarks?: string | null;
  reviewByName?: string | null;
  reviewByDesignation?: string | null;
  workDoneByName?: string | null;
  workDoneByDesignation?: string | null;
  equipmentNo?: string | null;
  permitNo?: string | null;
}

export async function upsertInspectionRecords(records: InspectionRecordInput[]) {
  if (!records || records.length === 0) {
    return { saved: [], totalReceived: 0, deduplicatedCount: 0 };
  }

  try {
    const formatted = records.map(r => ({
      year: (r.year || '').trim(),
      location: (r.location || '').trim(),
      season: (r.season || '').trim(),
      earthPitNo: (r.earthPitNo || '').trim(),
      inspectionDate: r.inspectionDate ? String(r.inspectionDate).trim() : null,
      epValue: r.epValue !== undefined && r.epValue !== null ? String(r.epValue).trim() || null : null,
      gridValue: r.gridValue !== undefined && r.gridValue !== null ? String(r.gridValue).trim() || null : null,
      description: r.description ? String(r.description).trim() : null,
      checkForExternalDamage: r.checkForExternalDamage ? String(r.checkForExternalDamage).trim() : null,
      checkForAvailabilityOfPitMarkers: r.checkForAvailabilityOfPitMarkers ? String(r.checkForAvailabilityOfPitMarkers).trim() : null,
      checkContinuityOfEarthingConductors: r.checkContinuityOfEarthingConductors ? String(r.checkContinuityOfEarthingConductors).trim() : null,
      remarks: r.remarks ? String(r.remarks).trim() : null,
      reviewByName: r.reviewByName ? String(r.reviewByName).trim() : null,
      reviewByDesignation: r.reviewByDesignation ? String(r.reviewByDesignation).trim() : null,
      workDoneByName: r.workDoneByName ? String(r.workDoneByName).trim() : null,
      workDoneByDesignation: r.workDoneByDesignation ? String(r.workDoneByDesignation).trim() : null,
      equipmentNo: r.equipmentNo ? String(r.equipmentNo).trim() : null,
      permitNo: r.permitNo ? String(r.permitNo).trim() : null,
      updatedAt: new Date(),
    }));

    // In-memory deduplication by composite primary key (year + location + season + earthPitNo)
    // to prevent PostgreSQL "ON CONFLICT DO UPDATE command cannot affect row a second time" error
    const uniqueMap = new Map<string, typeof formatted[0]>();

    const cleanStr = (s: string | null | undefined) => (s ? String(s).trim() : '');
    const pickBestVal = <T extends string | null>(newVal: T, oldVal: T): T => {
      if (newVal !== null && newVal !== undefined && String(newVal).trim() !== '' && String(newVal).trim() !== '-') {
        return String(newVal).trim() as T;
      }
      if (oldVal !== null && oldVal !== undefined && String(oldVal).trim() !== '' && String(oldVal).trim() !== '-') {
        return String(oldVal).trim() as T;
      }
      return (newVal ?? oldVal ?? null) as T;
    };

    for (const item of formatted) {
      const yearClean = cleanStr(item.year).toLowerCase();
      const locClean = cleanStr(item.location).toLowerCase();
      const seasonClean = cleanStr(item.season).toLowerCase();
      const pitClean = cleanStr(item.earthPitNo).toLowerCase().replace(/\s+/g, '');
      const compositeKey = `${yearClean}|${locClean}|${seasonClean}|${pitClean}`;

      if (uniqueMap.has(compositeKey)) {
        const existing = uniqueMap.get(compositeKey)!;
        // Merge records, preferring non-null/valid newer fields over old fields
        const merged: typeof item = {
          year: item.year || existing.year,
          location: item.location || existing.location,
          season: item.season || existing.season,
          earthPitNo: item.earthPitNo || existing.earthPitNo,
          inspectionDate: pickBestVal(item.inspectionDate, existing.inspectionDate),
          epValue: pickBestVal(item.epValue, existing.epValue),
          gridValue: pickBestVal(item.gridValue, existing.gridValue),
          description: pickBestVal(item.description, existing.description),
          checkForExternalDamage: pickBestVal(item.checkForExternalDamage, existing.checkForExternalDamage),
          checkForAvailabilityOfPitMarkers: pickBestVal(item.checkForAvailabilityOfPitMarkers, existing.checkForAvailabilityOfPitMarkers),
          checkContinuityOfEarthingConductors: pickBestVal(item.checkContinuityOfEarthingConductors, existing.checkContinuityOfEarthingConductors),
          remarks: pickBestVal(item.remarks, existing.remarks),
          reviewByName: pickBestVal(item.reviewByName, existing.reviewByName),
          reviewByDesignation: pickBestVal(item.reviewByDesignation, existing.reviewByDesignation),
          workDoneByName: pickBestVal(item.workDoneByName, existing.workDoneByName),
          workDoneByDesignation: pickBestVal(item.workDoneByDesignation, existing.workDoneByDesignation),
          equipmentNo: pickBestVal(item.equipmentNo, existing.equipmentNo),
          permitNo: pickBestVal(item.permitNo, existing.permitNo),
          updatedAt: new Date(),
        };
        uniqueMap.set(compositeKey, merged);
      } else {
        uniqueMap.set(compositeKey, item);
      }
    }

    const deduplicatedRows = Array.from(uniqueMap.values());

    const saved = await db.insert(inspectionRecords)
      .values(deduplicatedRows)
      .onConflictDoUpdate({
        target: [inspectionRecords.year, inspectionRecords.location, inspectionRecords.season, inspectionRecords.earthPitNo],
        set: {
          inspectionDate: sql`COALESCE(EXCLUDED.inspection_date, inspection_records.inspection_date)`,
          epValue: sql`COALESCE(EXCLUDED.ep_value, inspection_records.ep_value)`,
          gridValue: sql`COALESCE(EXCLUDED.grid_value, inspection_records.grid_value)`,
          description: sql`COALESCE(EXCLUDED.description, inspection_records.description)`,
          checkForExternalDamage: sql`COALESCE(EXCLUDED.check_for_external_damage, inspection_records.check_for_external_damage)`,
          checkForAvailabilityOfPitMarkers: sql`COALESCE(EXCLUDED.check_for_availability_of_pit_markers, inspection_records.check_for_availability_of_pit_markers)`,
          checkContinuityOfEarthingConductors: sql`COALESCE(EXCLUDED.check_continuity_of_earthing_conductors, inspection_records.check_continuity_of_earthing_conductors)`,
          remarks: sql`COALESCE(EXCLUDED.remarks, inspection_records.remarks)`,
          reviewByName: sql`COALESCE(EXCLUDED.review_by_name, inspection_records.review_by_name)`,
          reviewByDesignation: sql`COALESCE(EXCLUDED.review_by_designation, inspection_records.review_by_designation)`,
          workDoneByName: sql`COALESCE(EXCLUDED.work_done_by_name, inspection_records.work_done_by_name)`,
          workDoneByDesignation: sql`COALESCE(EXCLUDED.work_done_by_designation, inspection_records.work_done_by_designation)`,
          equipmentNo: sql`COALESCE(EXCLUDED.equipment_no, inspection_records.equipment_no)`,
          permitNo: sql`COALESCE(EXCLUDED.permit_no, inspection_records.permit_no)`,
          updatedAt: sql`now()`,
        },
      })
      .returning();

    return {
      saved,
      totalReceived: records.length,
      deduplicatedCount: deduplicatedRows.length,
    };
  } catch (error) {
    console.error('Failed to upsert inspection records:', error);
    throw new Error('Database operation failed to save inspection records.', { cause: error });
  }
}

export async function getDistinctYearsAndLocations() {
  try {
    const allRecords = await db.select({
      year: inspectionRecords.year,
      location: inspectionRecords.location,
      season: inspectionRecords.season,
    }).from(inspectionRecords);

    const yearsSet = new Set<string>();
    const locationsSet = new Set<string>();

    for (const r of allRecords) {
      if (r.year && r.year.trim()) yearsSet.add(r.year.trim());
      if (r.location && r.location.trim()) locationsSet.add(r.location.trim());
    }

    return {
      years: Array.from(yearsSet).sort().reverse(),
      locations: Array.from(locationsSet).sort(),
    };
  } catch (error) {
    console.error('Failed to get distinct options:', error);
    return { years: [], locations: [] };
  }
}

export async function getComparisonRecords(year?: string, location?: string) {
  try {
    const conditions = [];

    if (year && year.trim()) {
      const cleanYear = year.trim();
      if (cleanYear.includes('-')) {
        const parts = cleanYear.split('-').map(p => p.trim()).filter(Boolean);
        if (parts.length > 0) {
          const yearConds = parts.map(p => eq(inspectionRecords.year, p));
          conditions.push(or(...yearConds, ilike(inspectionRecords.year, `%${cleanYear}%`)));
        }
      } else {
        conditions.push(or(eq(inspectionRecords.year, cleanYear), ilike(inspectionRecords.year, `%${cleanYear}%`)));
      }
    }

    if (location && location.trim()) {
      conditions.push(or(eq(inspectionRecords.location, location.trim()), ilike(inspectionRecords.location, `%${location.trim()}%`)));
    }

    if (conditions.length > 0) {
      return await db.select().from(inspectionRecords).where(and(...conditions));
    } else {
      return await db.select().from(inspectionRecords);
    }
  } catch (error) {
    console.error('Failed to query comparison records:', error);
    throw new Error('Database operation failed to retrieve comparison records.', { cause: error });
  }
}

export async function getInspectionRecords(year?: string, location?: string, season?: string) {
  try {
    const conditions = [];

    if (year && year.trim()) {
      const cleanYear = year.trim();
      conditions.push(
        or(
          eq(inspectionRecords.year, cleanYear),
          ilike(inspectionRecords.year, `%${cleanYear}%`)
        )
      );
    }

    if (location && location.trim()) {
      const cleanLoc = location.trim();
      conditions.push(
        or(
          eq(inspectionRecords.location, cleanLoc),
          ilike(inspectionRecords.location, `%${cleanLoc}%`)
        )
      );
    }

    if (season && season.trim()) {
      const cleanSeason = season.trim();
      conditions.push(
        or(
          eq(inspectionRecords.season, cleanSeason),
          ilike(inspectionRecords.season, `%${cleanSeason}%`)
        )
      );
    }

    if (conditions.length > 0) {
      return await db
        .select()
        .from(inspectionRecords)
        .where(and(...conditions));
    } else {
      return await db.select().from(inspectionRecords);
    }
  } catch (error) {
    console.error('Failed to query inspection records:', error);
    throw new Error('Database operation failed to retrieve inspection records.', { cause: error });
  }
}

export async function deleteInspectionRecord(year?: string, location?: string, earthPitNo?: string, season?: string) {
  try {
    if (!earthPitNo || !earthPitNo.trim()) {
      throw new Error('earthPitNo is required for deletion.');
    }

    const cleanPit = earthPitNo.trim();
    const cleanYear = year ? year.trim() : '';
    const cleanLoc = location ? location.trim() : '';
    const cleanSeason = season ? season.trim() : '';

    // Primary pit matching condition ignoring case, whitespace, and hyphens/dashes
    const pitCondition = or(
      eq(inspectionRecords.earthPitNo, cleanPit),
      sql`LOWER(TRIM(${inspectionRecords.earthPitNo})) = LOWER(TRIM(${cleanPit}))`,
      sql`LOWER(REGEXP_REPLACE(${inspectionRecords.earthPitNo}, '[^a-zA-Z0-9]', '', 'g')) = LOWER(REGEXP_REPLACE(${cleanPit}, '[^a-zA-Z0-9]', '', 'g'))`
    );

    const conditions = [pitCondition];

    if (cleanYear && cleanYear.toUpperCase() !== 'ALL') {
      conditions.push(
        or(
          eq(inspectionRecords.year, cleanYear),
          ilike(inspectionRecords.year, `%${cleanYear}%`),
          sql`LOWER(TRIM(${inspectionRecords.year})) = LOWER(TRIM(${cleanYear}))`
        )
      );
    }

    if (cleanLoc && cleanLoc.toUpperCase() !== 'ALL') {
      conditions.push(
        or(
          eq(inspectionRecords.location, cleanLoc),
          ilike(inspectionRecords.location, `%${cleanLoc}%`),
          sql`LOWER(TRIM(${inspectionRecords.location})) = LOWER(TRIM(${cleanLoc}))`
        )
      );
    }

    if (cleanSeason && cleanSeason.toUpperCase() !== 'ALL') {
      conditions.push(
        or(
          eq(inspectionRecords.season, cleanSeason),
          ilike(inspectionRecords.season, `%${cleanSeason}%`)
        )
      );
    }

    // Attempt 1: Full condition match
    let deletedRecords = await db.delete(inspectionRecords).where(and(...conditions)).returning();

    // Fallback 1: If 0 rows deleted, remove year constraint in case year format varies
    if (deletedRecords.length === 0 && cleanYear && cleanYear.toUpperCase() !== 'ALL') {
      const fallbackConditions = [pitCondition];
      if (cleanLoc && cleanLoc.toUpperCase() !== 'ALL') {
        fallbackConditions.push(
          or(
            eq(inspectionRecords.location, cleanLoc),
            ilike(inspectionRecords.location, `%${cleanLoc}%`),
            sql`LOWER(TRIM(${inspectionRecords.location})) = LOWER(TRIM(${cleanLoc}))`
          )
        );
      }
      if (cleanSeason && cleanSeason.toUpperCase() !== 'ALL') {
        fallbackConditions.push(
          or(
            eq(inspectionRecords.season, cleanSeason),
            ilike(inspectionRecords.season, `%${cleanSeason}%`)
          )
        );
      }
      deletedRecords = await db.delete(inspectionRecords).where(and(...fallbackConditions)).returning();
    }

    // Fallback 2: If still 0 rows deleted, delete strictly by pitCondition
    if (deletedRecords.length === 0) {
      deletedRecords = await db.delete(inspectionRecords).where(pitCondition).returning();
    }

    return deletedRecords;
  } catch (error) {
    console.error('Failed to delete inspection record:', error);
    throw new Error('Database operation failed to delete inspection record.', { cause: error });
  }
}


