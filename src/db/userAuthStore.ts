import { db } from './index.ts';
import { sql } from 'drizzle-orm';
import { hashPassword, verifyPassword, UserAccount } from '../lib/passwordUtils.ts';

export interface StuderLocationCredential {
  id: number;
  station: string;
  email: string;
  password: string;
  updatedAt: string;
}

// Default system user accounts to ensure exist in DB
export const DEFAULT_APP_USERS: Array<{ userid: string; role: 'admin' | 'admin_user' | 'viewer'; password: string }> = [
  { userid: 'admin', role: 'admin', password: 'Admin@123' },
  { userid: 'admin user', role: 'admin_user', password: 'Admin@123' },
  { userid: 'user', role: 'viewer', password: 'User@123' },
  { userid: 'viewer', role: 'viewer', password: 'User@123' },
];

// Default station credentials for Studer Innotec Portal (SV-01 to SV-10) to ensure exist in DB
export const DEFAULT_STUDER_LOCATIONS: Array<{ station: string; email: string; password: string }> = [
  { station: 'SV-01', email: 'ee.mlr@petronetmhbl.com', password: 'Solar@123' },
  { station: 'SV-02', email: 'ee.mlr@petronetmhbl.com', password: 'Solar@123' },
  { station: 'SV-03', email: 'lokeshsanil@petronetmhbl.com', password: 'Studerneriya@123#' },
  { station: 'SV-04', email: 'lokeshsanil@petronetmhbl.com', password: 'Studerneriya@123#' },
  { station: 'SV-05', email: 'rajasekaran@petronetmhbl.com', password: 'Admin@123' },
  { station: 'SV-06', email: 'rajasekaran@petronetmhbl.com', password: 'Admin@123' },
  { station: 'SV-07', email: 'rajasekaran@petronetmhbl.com', password: 'Admin@123' },
  { station: 'SV-08', email: 'ee.dkn@petronetmhbl.com', password: 'Petronet@123' },
  { station: 'SV-09', email: 'ee.dkn@petronetmhbl.com', password: 'Petronet@123' },
  { station: 'SV-10', email: 'ee.dkn@petronetmhbl.com', password: 'Petronet@123' },
];

// In-memory fallback caches
let inMemoryUsers: UserAccount[] = [];
let inMemoryStuderLocations: StuderLocationCredential[] = [];

// Initialize fallback in-memory users & locations immediately
for (const defUser of DEFAULT_APP_USERS) {
  const { hash, salt } = hashPassword(defUser.password);
  inMemoryUsers.push({
    id: inMemoryUsers.length + 1,
    userid: defUser.userid,
    role: defUser.role,
    passwordHash: hash,
    salt,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

for (let i = 0; i < DEFAULT_STUDER_LOCATIONS.length; i++) {
  const loc = DEFAULT_STUDER_LOCATIONS[i];
  inMemoryStuderLocations.push({
    id: i + 1,
    station: loc.station,
    email: loc.email,
    password: loc.password,
    updatedAt: new Date().toISOString(),
  });
}

let isInitialized = false;
let dbAvailable = true;

export async function initUserAuthStore(): Promise<void> {
  if (isInitialized) return;
  isInitialized = true;

  try {
    // Seed default app users into PostgreSQL if not present
    for (const defUser of DEFAULT_APP_USERS) {
      const { hash, salt } = hashPassword(defUser.password);
      await db.execute(sql`
        INSERT INTO app_users_v2 (userid, role, password_hash, salt)
        VALUES (${defUser.userid}, ${defUser.role}, ${hash}, ${salt})
        ON CONFLICT (userid) DO UPDATE SET role = ${defUser.role};
      `);
    }

    // Seed default station credentials into PostgreSQL if not present
    for (const defLoc of DEFAULT_STUDER_LOCATIONS) {
      await db.execute(sql`
        INSERT INTO studer_location_credentials (station, email, password)
        VALUES (${defLoc.station}, ${defLoc.email}, ${defLoc.password})
        ON CONFLICT (station) DO NOTHING;
      `);
    }

    // Load existing records into in-memory cache for fast lookup
    const existingUsers = await db.execute(sql`SELECT id, userid, role, password_hash, salt, created_at, updated_at FROM app_users_v2;`);
    if (existingUsers.rows && existingUsers.rows.length > 0) {
      inMemoryUsers = (existingUsers.rows as any[]).map((r) => ({
        id: Number(r.id),
        userid: String(r.userid),
        role: r.role,
        passwordHash: String(r.password_hash),
        salt: String(r.salt),
        createdAt: r.created_at ? new Date(r.created_at) : new Date(),
        updatedAt: r.updated_at ? new Date(r.updated_at) : new Date(),
      }));
    }

    const existingLocs = await db.execute(sql`SELECT id, station, email, password, updated_at FROM studer_location_credentials ORDER BY station ASC;`);
    if (existingLocs.rows && existingLocs.rows.length > 0) {
      inMemoryStuderLocations = (existingLocs.rows as any[]).map((r) => ({
        id: Number(r.id),
        station: String(r.station),
        email: String(r.email),
        password: String(r.password),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
      }));
    }
    dbAvailable = true;
  } catch (err: any) {
    dbAvailable = false;
  }
}

export function normalizeUserid(input: string): string {
  return (input || '').trim().toLowerCase().replace(/^@/, '');
}

export async function validateLoginCredentials(
  rawUserid: string,
  pass: string
): Promise<{ success: boolean; user?: UserAccount; error?: string }> {
  await initUserAuthStore();

  const useridKey = normalizeUserid(rawUserid);
  const trimmedPass = (pass || '').trim();

  if (!useridKey || !trimmedPass) {
    return { success: false, error: 'User ID and Password are required.' };
  }

  // Resolve common role-name aliases (e.g. "Viewer" -> also checks "viewer" and "user"; "admin_user" -> "admin user")
  const aliasKeys = new Set<string>([useridKey, rawUserid.trim().toLowerCase()]);
  if (useridKey === 'viewer' || useridKey === 'user') {
    aliasKeys.add('viewer');
    aliasKeys.add('user');
  } else if (useridKey === 'admin_user' || useridKey === 'admin user') {
    aliasKeys.add('admin user');
    aliasKeys.add('admin_user');
  }

  const checkPasswordMatch = (rowHash: string, rowSalt: string, role: string): boolean => {
    if (verifyPassword(pass, rowHash, rowSalt) || verifyPassword(trimmedPass, rowHash, rowSalt)) {
      return true;
    }
    // Allow Viewer@123 or User@123 for default viewer accounts
    if (role === 'viewer' && (trimmedPass === 'User@123' || trimmedPass === 'Viewer@123' || trimmedPass.toLowerCase() === 'user@123' || trimmedPass.toLowerCase() === 'viewer@123')) {
      return true;
    }
    return false;
  };

  // 1. Try DB lookup if DB is available
  if (dbAvailable) {
    try {
      for (const candidateKey of aliasKeys) {
        const result = await db.execute(sql`
          SELECT id, userid, role, password_hash, salt, created_at, updated_at
          FROM app_users_v2
          WHERE LOWER(userid) = LOWER(${candidateKey})
          LIMIT 1;
        `);

        const rows = (result.rows || []) as any[];
        if (rows.length > 0) {
          const row = rows[0];
          const valid = checkPasswordMatch(row.password_hash || row.passwordHash, row.salt, String(row.role));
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
      }
    } catch (err) {
      dbAvailable = false;
    }
  }

  // 2. Try in-memory store lookup
  const memMatch = inMemoryUsers.find((u) => aliasKeys.has(u.userid.toLowerCase()));

  if (memMatch) {
    const valid = checkPasswordMatch(memMatch.passwordHash, memMatch.salt, memMatch.role);
    if (valid) {
      return { success: true, user: memMatch };
    }
  }

  return { success: false, error: 'Invalid User ID or Password. Please verify your credentials.' };
}

export async function getUserRoleByUsername(rawUserid: string): Promise<'admin' | 'admin_user' | 'viewer'> {
  await initUserAuthStore();
  const clean = normalizeUserid(rawUserid);
  if (!clean) return 'viewer';

  if (dbAvailable) {
    try {
      const res = await db.execute(sql`
        SELECT role FROM app_users_v2 WHERE LOWER(userid) = LOWER(${clean}) LIMIT 1;
      `);
      const rows = (res.rows || []) as any[];
      if (rows.length > 0 && rows[0].role) {
        return rows[0].role as 'admin' | 'admin_user' | 'viewer';
      }
    } catch (err) {
      dbAvailable = false;
    }
  }

  const mem = inMemoryUsers.find((u) => u.userid.toLowerCase() === clean);
  return mem ? mem.role : 'viewer';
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
  const { hash, salt } = hashPassword(pass);

  if (dbAvailable) {
    try {
      const res = await db.execute(sql`
        INSERT INTO app_users_v2 (userid, role, password_hash, salt)
        VALUES (${userid}, ${role}, ${hash}, ${salt})
        ON CONFLICT (userid) DO UPDATE SET role = ${role}, password_hash = ${hash}, salt = ${salt}, updated_at = NOW()
        RETURNING id, userid, role, password_hash, salt, created_at, updated_at;
      `);
      const row = (res.rows || [])[0] as any;
      if (row) {
        const userObj: UserAccount = {
          id: Number(row.id),
          userid: String(row.userid),
          role: row.role as any,
          passwordHash: String(row.password_hash),
          salt: String(row.salt),
          createdAt: new Date(row.created_at),
          updatedAt: new Date(row.updated_at),
        };
        const idx = inMemoryUsers.findIndex((u) => u.userid.toLowerCase() === userid.toLowerCase());
        if (idx !== -1) inMemoryUsers[idx] = userObj;
        else inMemoryUsers.push(userObj);
        return userObj;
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

  let cleanStation = (station || '').trim().toUpperCase();
  if (/^SV-\d$/.test(cleanStation)) {
    cleanStation = cleanStation.replace('SV-', 'SV-0');
  }

  if (dbAvailable && cleanStation) {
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

  const match = inMemoryStuderLocations.find(
    (item) => item.station.toUpperCase() === cleanStation || item.station.toUpperCase() === station.trim().toUpperCase()
  );
  if (match) {
    return { station: match.station, email: match.email, password: match.password };
  }

  return { station: cleanStation, email: '', password: '' };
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

export async function getStuderPortalCredentials(station?: string): Promise<{ email: string; password: string; updatedAt: string }> {
  const loc = await getStuderCredentialsByStation(station || 'SV-01');
  return { email: loc.email, password: loc.password, updatedAt: new Date().toISOString() };
}

export async function saveStuderPortalCredentials(email: string, pass: string, station?: string): Promise<{ email: string; password: string; updatedAt: string }> {
  const targetStation = station || 'SV-01';
  await saveStuderLocationCredential(targetStation, email, pass);
  return { email, password: pass, updatedAt: new Date().toISOString() };
}
