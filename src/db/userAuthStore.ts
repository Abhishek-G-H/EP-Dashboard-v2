import { db } from './index.ts';
import { sql } from 'drizzle-orm';
import { hashPassword, verifyPassword, UserAccount } from '../lib/passwordUtils.ts';

// Seeded credentials and salts
const SEEDED_ACCOUNTS: Array<{ userid: string; pass: string; role: 'admin' | 'admin_user' | 'viewer' }> = [
  {
    userid: 'user',
    pass: 'pmhbluser573201',
    role: 'viewer',
  },
  {
    userid: 'admin user',
    pass: 'pmhbladminuser573201',
    role: 'admin_user',
  },
  {
    userid: 'admin',
    pass: 'pmhbladmin573201',
    role: 'admin',
  },
];

// In-memory fallback stores
let inMemoryUsers: UserAccount[] = SEEDED_ACCOUNTS.map((acc, index) => {
  const { hash, salt } = hashPassword(acc.pass);
  return {
    id: index + 1,
    userid: acc.userid,
    role: acc.role,
    passwordHash: hash,
    salt,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
});

export interface StuderLocationCredential {
  id: number;
  station: string;
  email: string;
  password: string;
  updatedAt: string;
}

let inMemoryStuderLocations: StuderLocationCredential[] = [
  { id: 1, station: 'SV-01', email: 'ee.mlr@petronetmhbl.com', password: 'Solar@123', updatedAt: new Date().toISOString() },
  { id: 2, station: 'SV-02', email: 'ee.mlr@petronetmhbl.com', password: 'Solar@123', updatedAt: new Date().toISOString() },
  { id: 3, station: 'SV-03', email: 'lokeshsanil@petronetmhbl.com', password: 'Studerneriya@123#', updatedAt: new Date().toISOString() },
  { id: 4, station: 'SV-04', email: 'lokeshsanil@petronetmhbl.com', password: 'Studerneriya@123#', updatedAt: new Date().toISOString() },
  { id: 5, station: 'SV-05', email: 'rajasekaran@petronetmhbl.com', password: 'Admin@123', updatedAt: new Date().toISOString() },
  { id: 6, station: 'SV-06', email: 'rajasekaran@petronetmhbl.com', password: 'Admin@123', updatedAt: new Date().toISOString() },
  { id: 7, station: 'SV-07', email: 'rajasekaran@petronetmhbl.com', password: 'Admin@123', updatedAt: new Date().toISOString() },
  { id: 8, station: 'SV-08', email: 'ee.dkn@petronetmhbl.com', password: 'Petronet@123', updatedAt: new Date().toISOString() },
  { id: 9, station: 'SV-09', email: 'ee.dkn@petronetmhbl.com', password: 'Petronet@123', updatedAt: new Date().toISOString() },
  { id: 10, station: 'SV-10', email: 'ee.dkn@petronetmhbl.com', password: 'Petronet@123', updatedAt: new Date().toISOString() },
];

let inMemoryStuderCreds = {
  email: 'rajasekaran@petronetmhbl.com',
  password: 'Admin@123',
  updatedAt: new Date().toISOString(),
};

let isInitialized = false;
let dbAvailable = true;

export async function initUserAuthStore(): Promise<void> {
  if (isInitialized) return;
  isInitialized = true;

  try {
    // Attempt table creation in Postgres
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS app_users_v2 (
        id SERIAL PRIMARY KEY,
        userid VARCHAR(255) NOT NULL UNIQUE,
        role VARCHAR(50) NOT NULL DEFAULT 'viewer',
        password_hash TEXT NOT NULL,
        salt TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);

    // Create system_credentials table for general system settings
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS system_credentials (
        key VARCHAR(255) PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);

    // Create studer_location_credentials table for per-location/station authentication
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS studer_location_credentials (
        id SERIAL PRIMARY KEY,
        station VARCHAR(100) NOT NULL UNIQUE,
        email VARCHAR(255) NOT NULL,
        password TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);

    // Ensure default station credentials exist in PostgreSQL
    const defaultStations = [
      { station: 'SV-01', email: 'ee.mlr@petronetmhbl.com', pass: 'Solar@123' },
      { station: 'SV-02', email: 'ee.mlr@petronetmhbl.com', pass: 'Solar@123' },
      { station: 'SV-03', email: 'lokeshsanil@petronetmhbl.com', pass: 'Studerneriya@123#' },
      { station: 'SV-04', email: 'lokeshsanil@petronetmhbl.com', pass: 'Studerneriya@123#' },
      { station: 'SV-05', email: 'rajasekaran@petronetmhbl.com', pass: 'Admin@123' },
      { station: 'SV-06', email: 'rajasekaran@petronetmhbl.com', pass: 'Admin@123' },
      { station: 'SV-07', email: 'rajasekaran@petronetmhbl.com', pass: 'Admin@123' },
      { station: 'SV-08', email: 'ee.dkn@petronetmhbl.com', pass: 'Petronet@123' },
      { station: 'SV-09', email: 'ee.dkn@petronetmhbl.com', pass: 'Petronet@123' },
      { station: 'SV-10', email: 'ee.dkn@petronetmhbl.com', pass: 'Petronet@123' },
    ];

    for (const st of defaultStations) {
      await db.execute(sql`
        INSERT INTO studer_location_credentials (station, email, password, updated_at)
        VALUES (${st.station}, ${st.email}, ${st.pass}, NOW())
        ON CONFLICT (station) DO UPDATE SET email = EXCLUDED.email, password = EXCLUDED.password, updated_at = NOW();
      `);
    }

    // Ensure the 3 required seeded accounts exist in PostgreSQL
    for (const acc of SEEDED_ACCOUNTS) {
      const existing = await db.execute(sql`
        SELECT id, userid, role, password_hash, salt FROM app_users_v2 WHERE LOWER(userid) = LOWER(${acc.userid}) LIMIT 1;
      `);

      const rows = existing.rows || [];
      if (rows.length === 0) {
        const { hash, salt } = hashPassword(acc.pass);
        await db.execute(sql`
          INSERT INTO app_users_v2 (userid, role, password_hash, salt)
          VALUES (${acc.userid}, ${acc.role}, ${hash}, ${salt});
        `);
      } else {
        const { hash, salt } = hashPassword(acc.pass);
        await db.execute(sql`
          UPDATE app_users_v2 
          SET password_hash = ${hash}, salt = ${salt}, role = ${acc.role} 
          WHERE LOWER(userid) = LOWER(${acc.userid});
        `);
      }
    }
  } catch (err: any) {
    dbAvailable = false;
  }
}

export function normalizeUserid(input: string): string {
  const clean = (input || '').trim().toLowerCase().replace(/^@/, '');
  if (clean === 'user' || clean === 'user@petronetmhbl.com') return 'user';
  if (clean === 'admin user' || clean === 'admin_user' || clean === 'adminuser' || clean === 'admin_user@petronetmhbl.com') return 'admin user';
  if (clean === 'admin' || clean === 'admin@petronetmhbl.com' || clean === 'abhishekgh@petronetmhbl.com') return 'admin';
  return clean;
}

export async function validateLoginCredentials(
  rawUserid: string,
  pass: string
): Promise<{ success: boolean; user?: UserAccount; error?: string }> {
  await initUserAuthStore();

  const useridKey = normalizeUserid(rawUserid);

  if (!useridKey || !pass) {
    return { success: false, error: 'User ID and Password are required.' };
  }

  // 1. Try DB lookup if DB is available
  if (dbAvailable) {
    try {
      const result = await db.execute(sql`
        SELECT id, userid, role, password_hash, salt, created_at, updated_at
        FROM app_users_v2
        WHERE LOWER(userid) = LOWER(${useridKey}) OR LOWER(userid) = LOWER(${rawUserid.trim()})
        LIMIT 1;
      `);

      const rows = (result.rows || []) as any[];
      if (rows.length > 0) {
        const row = rows[0];
        const valid = verifyPassword(pass, row.password_hash || row.passwordHash, row.salt);
        if (valid) {
          const userObj: UserAccount = {
            id: Number(row.id),
            userid: String(row.userid),
            role: row.role as any,
            passwordHash: String(row.password_hash || row.passwordHash),
            salt: String(row.salt),
            createdAt: row.created_at ? new Date(row.created_at) : new Date(),
            updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
          };
          return { success: true, user: userObj };
        }
      }
    } catch (err) {
      dbAvailable = false;
    }
  }

  // 2. Try in-memory store lookup
  const memMatch = inMemoryUsers.find(
    (u) =>
      u.userid.toLowerCase() === useridKey.toLowerCase() ||
      u.userid.toLowerCase() === rawUserid.trim().toLowerCase()
  );

  if (memMatch) {
    const valid = verifyPassword(pass, memMatch.passwordHash, memMatch.salt);
    if (valid) {
      return { success: true, user: memMatch };
    }
  }

  return { success: false, error: 'Invalid User ID or Password. Please verify your credentials.' };
}

export async function getAllUserAccounts(): Promise<Array<{ id: number; username: string; role: string; createdAt: string | null }>> {
  await initUserAuthStore();

  if (dbAvailable) {
    try {
      const res = await db.execute(sql`
        SELECT id, userid, role, created_at FROM app_users_v2 ORDER BY id ASC;
      `);
      const rows = (res.rows || []) as any[];
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: Number(r.id),
          username: String(r.userid),
          role: String(r.role),
          createdAt: r.created_at ? new Date(r.created_at).toISOString() : null,
        }));
      }
    } catch (err) {
      dbAvailable = false;
    }
  }

  return inMemoryUsers.map((u) => ({
    id: u.id,
    username: u.userid,
    role: u.role,
    createdAt: u.createdAt ? u.createdAt.toISOString() : null,
  }));
}

export async function addUserAccount(
  rawUserid: string,
  pass: string,
  role: 'admin' | 'admin_user' | 'viewer'
): Promise<UserAccount> {
  await initUserAuthStore();

  const userid = rawUserid.trim();
  const { hash, salt } = hashPassword(pass || 'pmhbl12345');

  if (dbAvailable) {
    try {
      const res = await db.execute(sql`
        INSERT INTO app_users_v2 (userid, role, password_hash, salt)
        VALUES (${userid}, ${role}, ${hash}, ${salt})
        ON CONFLICT (userid) DO UPDATE SET role = ${role}, password_hash = ${hash}, salt = ${salt}
        RETURNING id, userid, role, password_hash, salt, created_at, updated_at;
      `);
      const row = (res.rows || [])[0] as any;
      if (row) {
        return {
          id: Number(row.id),
          userid: String(row.userid),
          role: row.role as any,
          passwordHash: String(row.password_hash),
          salt: String(row.salt),
          createdAt: new Date(row.created_at),
          updatedAt: new Date(row.updated_at),
        };
      }
    } catch (err) {
      dbAvailable = false;
    }
  }

  // Fallback memory insertion
  const existingIndex = inMemoryUsers.findIndex((u) => u.userid.toLowerCase() === userid.toLowerCase());
  if (existingIndex !== -1) {
    inMemoryUsers[existingIndex] = {
      ...inMemoryUsers[existingIndex],
      role,
      passwordHash: hash,
      salt,
      updatedAt: new Date(),
    };
    return inMemoryUsers[existingIndex];
  }

  const newAcc: UserAccount = {
    id: Date.now(),
    userid,
    role,
    passwordHash: hash,
    salt,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  inMemoryUsers.push(newAcc);
  return newAcc;
}

export async function deleteUserAccount(id: number): Promise<boolean> {
  await initUserAuthStore();

  if (dbAvailable) {
    try {
      await db.execute(sql`
        DELETE FROM app_users_v2 WHERE id = ${id};
      `);
    } catch (err) {
      dbAvailable = false;
    }
  }

  inMemoryUsers = inMemoryUsers.filter((u) => u.id !== id);
  return true;
}

export async function getAllStuderLocationCredentials(): Promise<StuderLocationCredential[]> {
  await initUserAuthStore();

  if (dbAvailable) {
    try {
      const res = await db.execute(sql`
        SELECT id, station, email, password, updated_at FROM studer_location_credentials ORDER BY station ASC;
      `);
      const rows = (res.rows || []) as any[];
      if (rows.length > 0) {
        const list = rows.map((r) => ({
          id: Number(r.id),
          station: String(r.station),
          email: String(r.email),
          password: String(r.password),
          updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
        }));
        inMemoryStuderLocations = list;
        return list;
      }
    } catch (err) {
      dbAvailable = false;
    }
  }

  return inMemoryStuderLocations;
}

export async function getStuderCredentialsByStation(station: string): Promise<{ station: string; email: string; password: string }> {
  await initUserAuthStore();

  let cleanStation = (station || 'SV-03').trim().toUpperCase();
  if (/^SV-\d$/.test(cleanStation)) {
    cleanStation = cleanStation.replace('SV-', 'SV-0');
  }

  if (dbAvailable) {
    try {
      const res = await db.execute(sql`
        SELECT station, email, password FROM studer_location_credentials
        WHERE UPPER(station) = ${cleanStation} OR UPPER(station) = ${station.trim().toUpperCase()}
        LIMIT 1;
      `);
      const rows = (res.rows || []) as any[];
      if (rows.length > 0) {
        return {
          station: String(rows[0].station),
          email: String(rows[0].email),
          password: String(rows[0].password),
        };
      }
    } catch (err) {
      dbAvailable = false;
    }
  }

  const match = inMemoryStuderLocations.find((item) => item.station.toUpperCase() === cleanStation || item.station.toUpperCase() === station.trim().toUpperCase());
  if (match) {
    return { station: match.station, email: match.email, password: match.password };
  }

  // Fallback to default
  return { station: cleanStation, email: 'rajasekaran@petronetmhbl.com', password: 'Admin@123' };
}

export async function saveStuderLocationCredential(
  station: string,
  email: string,
  pass: string
): Promise<StuderLocationCredential> {
  await initUserAuthStore();

  const cleanStation = (station || '').trim().toUpperCase();
  const cleanEmail = (email || '').trim();
  const cleanPass = (pass || '').trim();

  if (!cleanStation || !cleanEmail || !cleanPass) {
    throw new Error('Station/Location, Email, and Password are required.');
  }

  const nowIso = new Date().toISOString();

  if (dbAvailable) {
    try {
      const res = await db.execute(sql`
        INSERT INTO studer_location_credentials (station, email, password, updated_at)
        VALUES (${cleanStation}, ${cleanEmail}, ${cleanPass}, NOW())
        ON CONFLICT (station) DO UPDATE SET email = ${cleanEmail}, password = ${cleanPass}, updated_at = NOW()
        RETURNING id, station, email, password, updated_at;
      `);
      const row = (res.rows || [])[0] as any;
      if (row) {
        const item = {
          id: Number(row.id),
          station: String(row.station),
          email: String(row.email),
          password: String(row.password),
          updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : nowIso,
        };
        // sync memory
        const idx = inMemoryStuderLocations.findIndex((x) => x.station === cleanStation);
        if (idx >= 0) inMemoryStuderLocations[idx] = item;
        else inMemoryStuderLocations.push(item);
        return item;
      }
    } catch (err) {
      dbAvailable = false;
    }
  }

  const idx = inMemoryStuderLocations.findIndex((x) => x.station === cleanStation);
  const item: StuderLocationCredential = {
    id: idx >= 0 ? inMemoryStuderLocations[idx].id : Date.now(),
    station: cleanStation,
    email: cleanEmail,
    password: cleanPass,
    updatedAt: nowIso,
  };

  if (idx >= 0) inMemoryStuderLocations[idx] = item;
  else inMemoryStuderLocations.push(item);

  return item;
}

export async function deleteStuderLocationCredential(id: number): Promise<boolean> {
  await initUserAuthStore();

  if (dbAvailable) {
    try {
      await db.execute(sql`
        DELETE FROM studer_location_credentials WHERE id = ${id};
      `);
    } catch (err) {
      dbAvailable = false;
    }
  }

  inMemoryStuderLocations = inMemoryStuderLocations.filter((item) => item.id !== id);
  return true;
}

export async function getStuderPortalCredentials(): Promise<{ email: string; password: string; updatedAt: string }> {
  const defaultLoc = await getStuderCredentialsByStation('SV-05');
  return { email: defaultLoc.email, password: defaultLoc.password, updatedAt: new Date().toISOString() };
}

export async function saveStuderPortalCredentials(email: string, pass: string): Promise<{ email: string; password: string; updatedAt: string }> {
  await saveStuderLocationCredential('SV-05', email, pass);
  return { email, password: pass, updatedAt: new Date().toISOString() };
}
