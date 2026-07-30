import { db } from './index.ts';
import { adminUsers } from './schema.ts';
import { eq, sql, ilike } from 'drizzle-orm';

export interface AdminUserRecord {
  id: number;
  username: string;
  role: 'admin' | 'admin_user';
  createdAt: Date | null;
  updatedAt: Date | null;
}

const ROOT_ADMIN = 'abhishekgh@petronetmhbl.com';
const SAMPLE_ADMIN_USER = 'admin_user@petronetmhbl.com';

// In-memory store fallback if DB is unreachable
let inMemoryStore: AdminUserRecord[] = [
  {
    id: 1,
    username: ROOT_ADMIN,
    role: 'admin',
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 2,
    username: SAMPLE_ADMIN_USER,
    role: 'admin_user',
    createdAt: new Date(),
    updatedAt: new Date(),
  },
];

let tableInitialized = false;
let dbAvailable = true;

export async function ensureDefaultAdminUsers(): Promise<void> {
  if (tableInitialized) return;
  tableInitialized = true;

  try {
    // 1. Ensure admin_users table exists in DB
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS admin_users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(255) NOT NULL UNIQUE,
        role VARCHAR(50) NOT NULL DEFAULT 'admin_user',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);

    // Clean up ghabhishek2003@gmail.com from admin_users if present from previous sessions
    await db.execute(sql`
      DELETE FROM admin_users WHERE LOWER(username) = 'ghabhishek2003@gmail.com';
    `).catch(() => {});

    // 2. Ensure root admin exists
    const rootExisting = await db
      .select()
      .from(adminUsers)
      .where(ilike(adminUsers.username, ROOT_ADMIN))
      .limit(1);

    if (rootExisting.length === 0) {
      await db.insert(adminUsers).values({
        username: ROOT_ADMIN,
        role: 'admin',
      });
    }

    // 3. Ensure sample admin user exists
    const sampleExisting = await db
      .select()
      .from(adminUsers)
      .where(ilike(adminUsers.username, SAMPLE_ADMIN_USER))
      .limit(1);

    if (sampleExisting.length === 0) {
      await db.insert(adminUsers).values({
        username: SAMPLE_ADMIN_USER,
        role: 'admin_user',
      });
    }
  } catch (err) {
    dbAvailable = false;
  }
}

export async function getAllAdminUsers(): Promise<AdminUserRecord[]> {
  await ensureDefaultAdminUsers();

  if (dbAvailable) {
    try {
      const records = await db
        .select()
        .from(adminUsers)
        .orderBy(adminUsers.id);

      if (records.length > 0) {
        const mapped = records.map((r) => ({
          ...r,
          role: (r.role === 'admin' ? 'admin' : 'admin_user') as 'admin' | 'admin_user',
        }));
        inMemoryStore = mapped;
        return mapped;
      }
    } catch (err) {
      dbAvailable = false;
    }
  }

  return inMemoryStore;
}

export async function getUserRole(emailOrUsername: string | null | undefined): Promise<'admin' | 'admin_user' | 'viewer'> {
  if (!emailOrUsername) return 'viewer';

  const clean = emailOrUsername.trim().toLowerCase();

  // Root admin fallback guard
  if (clean === ROOT_ADMIN.toLowerCase()) {
    return 'admin';
  }

  await ensureDefaultAdminUsers();

  try {
    const existing = await db
      .select()
      .from(adminUsers)
      .where(ilike(adminUsers.username, clean))
      .limit(1);

    if (existing.length > 0) {
      const r = existing[0].role;
      if (r === 'admin') return 'admin';
      if (r === 'admin_user') return 'admin_user';
    }
  } catch (err) {
    console.error(`Error fetching role for ${clean}:`, err);
  }

  // Fallback to in-memory store match
  const match = inMemoryStore.find((u) => u.username.toLowerCase() === clean);
  if (match) {
    return match.role;
  }

  return 'viewer';
}

export async function addOrUpdateAdminUser(username: string, role: 'admin' | 'admin_user') {
  const cleanUsername = username.trim().toLowerCase();
  if (!cleanUsername) {
    throw new Error('Username / Email cannot be empty');
  }

  await ensureDefaultAdminUsers();

  try {
    const existing = await db
      .select()
      .from(adminUsers)
      .where(ilike(adminUsers.username, cleanUsername))
      .limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(adminUsers)
        .set({
          role,
          updatedAt: new Date(),
        })
        .where(eq(adminUsers.id, existing[0].id))
        .returning();

      if (updated.length > 0) {
        const idx = inMemoryStore.findIndex(
          (u) => u.id === existing[0].id || u.username.toLowerCase() === cleanUsername
        );
        if (idx !== -1) {
          inMemoryStore[idx] = { ...inMemoryStore[idx], role, updatedAt: new Date() };
        }
        return updated[0];
      }
    } else {
      const inserted = await db
        .insert(adminUsers)
        .values({
          username: cleanUsername,
          role,
        })
        .returning();

      if (inserted.length > 0) {
        inMemoryStore.push({
          ...inserted[0],
          role: inserted[0].role as 'admin' | 'admin_user',
        });
        return inserted[0];
      }
    }
  } catch (err) {
    console.error('Failed DB add/update, falling back to in-memory store:', err);
  }

  // Fallback in-memory logic
  const memExisting = inMemoryStore.find((u) => u.username.toLowerCase() === cleanUsername);
  if (memExisting) {
    memExisting.role = role;
    memExisting.updatedAt = new Date();
    return memExisting;
  } else {
    const newRecord: AdminUserRecord = {
      id: Date.now(),
      username: cleanUsername,
      role,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    inMemoryStore.push(newRecord);
    return newRecord;
  }
}

export async function deleteAdminUser(id: number) {
  await ensureDefaultAdminUsers();

  let userToDelete = inMemoryStore.find((u) => u.id === id);

  try {
    const existing = await db
      .select()
      .from(adminUsers)
      .where(eq(adminUsers.id, id))
      .limit(1);

    if (existing.length > 0) {
      userToDelete = {
        ...existing[0],
        role: existing[0].role as 'admin' | 'admin_user',
      };
    }
  } catch (err) {
    console.warn('Could not select user before deletion from DB:', err);
  }

  if (userToDelete && userToDelete.username.toLowerCase() === ROOT_ADMIN.toLowerCase()) {
    throw new Error(`Cannot delete primary root admin (${ROOT_ADMIN})`);
  }

  try {
    await db
      .delete(adminUsers)
      .where(eq(adminUsers.id, id))
      .returning();
  } catch (err) {
    console.error('Failed DB delete, removing from in-memory store:', err);
  }

  // Sync inMemoryStore
  inMemoryStore = inMemoryStore.filter((u) => u.id !== id);

  return [{ id, deleted: true }];
}

