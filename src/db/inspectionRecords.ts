import { db } from './index.ts';
import { inspectionRecords } from './schema.ts';
import { eq, and, sql } from 'drizzle-orm';

export interface InspectionRecordInput {
  year: string;
  location: string;
  season: string;
  earthPitNo?: string;
  inspectionDate?: string | null;
  epValue?: number | null;
  gridValue?: number | null;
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
      epValue: r.epValue !== undefined && r.epValue !== null && !isNaN(Number(r.epValue)) ? Number(r.epValue) : null,
      gridValue: r.gridValue !== undefined && r.gridValue !== null && !isNaN(Number(r.gridValue)) ? Number(r.gridValue) : null,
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

    for (const item of formatted) {
      const compositeKey = `${item.year.toLowerCase()}|${item.location.toLowerCase()}|${item.season.toLowerCase()}|${item.earthPitNo.toLowerCase()}`;
      if (uniqueMap.has(compositeKey)) {
        const existing = uniqueMap.get(compositeKey)!;
        // Merge records, preferring non-null/newer fields
        uniqueMap.set(compositeKey, {
          ...existing,
          ...item,
          inspectionDate: item.inspectionDate ?? existing.inspectionDate,
          epValue: item.epValue ?? existing.epValue,
          gridValue: item.gridValue ?? existing.gridValue,
          description: item.description ?? existing.description,
          checkForExternalDamage: item.checkForExternalDamage ?? existing.checkForExternalDamage,
          checkForAvailabilityOfPitMarkers: item.checkForAvailabilityOfPitMarkers ?? existing.checkForAvailabilityOfPitMarkers,
          checkContinuityOfEarthingConductors: item.checkContinuityOfEarthingConductors ?? existing.checkContinuityOfEarthingConductors,
          remarks: item.remarks ?? existing.remarks,
          reviewByName: item.reviewByName ?? existing.reviewByName,
          reviewByDesignation: item.reviewByDesignation ?? existing.reviewByDesignation,
          workDoneByName: item.workDoneByName ?? existing.workDoneByName,
          workDoneByDesignation: item.workDoneByDesignation ?? existing.workDoneByDesignation,
          equipmentNo: item.equipmentNo ?? existing.equipmentNo,
          permitNo: item.permitNo ?? existing.permitNo,
        });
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
          inspectionDate: sql`EXCLUDED.inspection_date`,
          epValue: sql`EXCLUDED.ep_value`,
          gridValue: sql`EXCLUDED.grid_value`,
          description: sql`EXCLUDED.description`,
          checkForExternalDamage: sql`EXCLUDED.check_for_external_damage`,
          checkForAvailabilityOfPitMarkers: sql`EXCLUDED.check_for_availability_of_pit_markers`,
          checkContinuityOfEarthingConductors: sql`EXCLUDED.check_continuity_of_earthing_conductors`,
          remarks: sql`EXCLUDED.remarks`,
          reviewByName: sql`EXCLUDED.review_by_name`,
          reviewByDesignation: sql`EXCLUDED.review_by_designation`,
          workDoneByName: sql`EXCLUDED.work_done_by_name`,
          workDoneByDesignation: sql`EXCLUDED.work_done_by_designation`,
          equipmentNo: sql`EXCLUDED.equipment_no`,
          permitNo: sql`EXCLUDED.permit_no`,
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

export async function getInspectionRecords(year?: string, location?: string, season?: string) {
  try {
    const conditions = [];
    if (year) conditions.push(eq(inspectionRecords.year, year.trim()));
    if (location) conditions.push(eq(inspectionRecords.location, location.trim()));
    if (season) conditions.push(eq(inspectionRecords.season, season.trim()));

    if (conditions.length > 0) {
      return await db.select().from(inspectionRecords).where(and(...conditions));
    } else {
      return await db.select().from(inspectionRecords);
    }
  } catch (error) {
    console.error('Failed to query inspection records:', error);
    throw new Error('Database operation failed to retrieve inspection records.', { cause: error });
  }
}

