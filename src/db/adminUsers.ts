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

// In-memory store fallback if DB is unreachable
let inMemoryStore: AdminUserRecord[] = [
  {
    id: 1,
    username: 'admin',
    role: 'admin',
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  {
    id: 2,
    username: 'admin user',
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
    // Insert default admin users if not present
    await db.execute(sql`
      INSERT INTO admin_users (username, role)
      VALUES ('admin', 'admin')
      ON CONFLICT (username) DO UPDATE SET role = 'admin', updated_at = NOW();
    `);

    await db.execute(sql`
      INSERT INTO admin_users (username, role)
      VALUES ('admin user', 'admin_user')
      ON CONFLICT (username) DO UPDATE SET role = 'admin_user', updated_at = NOW();
    `);

    // Load existing admin users into inMemoryStore
    const records = await db
      .select()
      .from(adminUsers)
      .orderBy(adminUsers.id);

    if (records.length > 0) {
      inMemoryStore = records.map((r) => ({
        ...r,
        role: (r.role === 'admin' ? 'admin' : 'admin_user') as 'admin' | 'admin_user',
      }));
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
