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

// In-memory fallback user account store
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
