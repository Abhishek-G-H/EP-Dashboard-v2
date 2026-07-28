import { PrismaClient } from '@prisma/client';

function getDatabaseUrl(): string {
  const envUrl = process.env.DATABASE_URL?.trim();
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.hostname && parsed.hostname.trim() !== '') {
        return envUrl;
      }
      // Fix empty hostname in DATABASE_URL
      const host = process.env.SQL_HOST?.trim() || 'localhost';
      parsed.hostname = host;
      if (!parsed.port) {
        parsed.port = process.env.SQL_PORT?.trim() || '5432';
      }
      return parsed.toString();
    } catch {
      // Ignore parse failure and construct below
    }
  }

  const host = process.env.SQL_HOST?.trim() || 'localhost';
  const user = process.env.SQL_USER?.trim() || 'postgres';
  const pass = process.env.SQL_PASSWORD || '';
  const db = process.env.SQL_DB_NAME?.trim() || 'postgres';
  const port = process.env.SQL_PORT?.trim() || '5432';

  return `postgresql://${user}:${encodeURIComponent(pass)}@${host}:${port}/${db}`;
}

// Ensure DATABASE_URL is set for Prisma
process.env.DATABASE_URL = getDatabaseUrl();

declare global {
  var _prismaClient: PrismaClient | undefined;
}

export const prisma =
  global._prismaClient ||
  new PrismaClient({
    datasources: {
      db: {
        url: getDatabaseUrl(),
      },
    },
    log: ['error', 'warn'],
  });

if (process.env.NODE_ENV !== 'production') {
  global._prismaClient = prisma;
}

/**
 * Delete inspection record(s) using Prisma ORM by targeting the
 * primary key `(year, location, season, earthPitNo)` on table `inspection_records`.
 */
export async function deleteInspectionRecordWithPrisma(
  year?: string,
  location?: string,
  earthPitNo?: string,
  season?: string
) {
  if (!earthPitNo || !earthPitNo.trim()) {
    throw new Error('earthPitNo is required to delete record with Prisma.');
  }

  const cleanPit = earthPitNo.trim();
  const cleanYear = year ? year.trim() : undefined;
  const cleanLoc = location ? location.trim() : undefined;
  const cleanSeason = season ? season.trim() : undefined;

  console.log(`[PRISMA DELETE] Deleting from table "inspection_records" with PK parameters:`, {
    tableName: 'inspection_records',
    primaryKeyColumns: ['year', 'location', 'season', 'earth_pit_no'],
    year: cleanYear,
    location: cleanLoc,
    season: cleanSeason,
    earthPitNo: cleanPit,
  });

  // If exact season is provided, attempt deletion via Prisma single composite primary key
  if (cleanYear && cleanLoc && cleanSeason && cleanYear !== 'ALL' && cleanLoc !== 'ALL') {
    try {
      const deleted = await prisma.inspectionRecord.delete({
        where: {
          primaryKey: {
            year: cleanYear,
            location: cleanLoc,
            season: cleanSeason,
            earthPitNo: cleanPit,
          },
        },
      });
      console.log(`[PRISMA DELETE SUCCESS] Single primary key record deleted:`, deleted);
      return { count: 1, records: [deleted] };
    } catch (err) {
      console.warn(`[PRISMA DELETE WARN] Exact PK match failed, trying deleteMany:`, err);
    }
  }

  // Flexible deletion using Prisma deleteMany across primary key fields
  const whereCondition: any = {
    earthPitNo: {
      equals: cleanPit,
      mode: 'insensitive',
    },
  };

  if (cleanYear && cleanYear.toUpperCase() !== 'ALL') {
    whereCondition.year = {
      equals: cleanYear,
      mode: 'insensitive',
    };
  }

  if (cleanLoc && cleanLoc.toUpperCase() !== 'ALL') {
    whereCondition.location = {
      equals: cleanLoc,
      mode: 'insensitive',
    };
  }

  if (cleanSeason && cleanSeason.toUpperCase() !== 'ALL') {
    whereCondition.season = {
      equals: cleanSeason,
      mode: 'insensitive',
    };
  }

  let result = await prisma.inspectionRecord.deleteMany({
    where: whereCondition,
  });

  // Fallback: If 0 records deleted, try stripping spaces/hyphens or deleting by pit alone
  if (result.count === 0) {
    console.log(`[PRISMA DELETE FALLBACK] 0 deleted with exact filter, attempting fallback search by earthPitNo...`);
    const allMatchingPits = await prisma.inspectionRecord.findMany({
      select: {
        year: true,
        location: true,
        season: true,
        earthPitNo: true,
      },
    });

    const targetClean = cleanPit.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    const pksToDelete = allMatchingPits.filter(
      (r) => r.earthPitNo.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() === targetClean
    );

    if (pksToDelete.length > 0) {
      let totalDeleted = 0;
      for (const pk of pksToDelete) {
        try {
          await prisma.inspectionRecord.delete({
            where: {
              primaryKey: {
                year: pk.year,
                location: pk.location,
                season: pk.season,
                earthPitNo: pk.earthPitNo,
              },
            },
          });
          totalDeleted++;
        } catch (e) {
          console.error('[PRISMA DELETE PK ERR]', e);
        }
      }
      result = { count: totalDeleted };
    }
  }

  console.log(`[PRISMA DELETE RESULT] Deleted count: ${result.count}`);
  return { count: result.count };
}
