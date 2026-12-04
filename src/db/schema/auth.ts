import {
  pgSchema,
  serial,
  text,
  integer,
  timestamp,
} from 'drizzle-orm/pg-core';

export const authSchema = pgSchema('edge_auth');

export const users = authSchema.table('users', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: text('role').notNull().default('operator'),
  avatarColor: text('avatar_color').notNull().default('#00AEEF'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const organizations = authSchema.table('organizations', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull().default(''),
  ownerId: integer('owner_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const organizationMembers = authSchema.table('organization_members', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  role: text('role').notNull().default('developer'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
