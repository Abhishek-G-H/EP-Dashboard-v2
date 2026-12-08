import { pgTable, text, serial, timestamp, doublePrecision, primaryKey } from 'drizzle-orm/pg-core';

// Define the 'users' table for Firebase Auth user mapping
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// Define the 'admin_users' table for RBAC roles ('admin' | 'admin_user')
export const adminUsers = pgTable('admin_users', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(), // e.g. abhishekgh@petronetmhbl.com
  role: text('role').notNull().default('admin_user'), // 'admin' | 'admin_user'
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Primary Inspection Records table with composite primary key (year, location, season, earth_pit_no)
export const inspectionRecords = pgTable('inspection_records', {
  year: text('year').notNull(),
  location: text('location').notNull(),
  season: text('season').notNull(),
  earthPitNo: text('earth_pit_no').notNull().default(''),
  inspectionDate: text('inspection_date'),
  epValue: text('ep_value'),
  gridValue: text('grid_value'),
  description: text('description'),
  checkForExternalDamage: text('check_for_external_damage'),
  checkForAvailabilityOfPitMarkers: text('check_for_availability_of_pit_markers'),
  checkContinuityOfEarthingConductors: text('check_continuity_of_earthing_conductors'),
  remarks: text('remarks'),
  reviewByName: text('review_by_name'),
  reviewByDesignation: text('review_by_designation'),
  workDoneByName: text('work_done_by_name'),
  workDoneByDesignation: text('work_done_by_designation'),
  equipmentNo: text('equipment_no'),
  permitNo: text('permit_no'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
}, (table) => {
  return {
    pk: primaryKey({ columns: [table.year, table.location, table.season, table.earthPitNo] }),
  };
});

// Studer Portal Location-based Authentication Credentials Table
export const studerLocationCredentials = pgTable('studer_location_credentials', {
  id: serial('id').primaryKey(),
  station: text('station').notNull().unique(),
  email: text('email').notNull(),
  password: text('password').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Application User Accounts Table (stores hashed passwords and salts)
export const appUsersV2 = pgTable('app_users_v2', {
  id: serial('id').primaryKey(),
  userid: text('userid').notNull().unique(),
  role: text('role').notNull().default('viewer'),
  passwordHash: text('password_hash').notNull(),
  salt: text('salt').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// System Credentials Table for general system settings
export const systemCredentials = pgTable('system_credentials', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

