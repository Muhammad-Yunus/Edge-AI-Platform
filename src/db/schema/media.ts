import {
  pgSchema,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  real,
  jsonb,
} from 'drizzle-orm/pg-core';
import { organizations } from './auth.ts';
import { deviceProfiles, devices } from './fleet.ts';

export const mediaSchema = pgSchema('edge_media');

export interface DetectionBox {
  label: string;
  confidence: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const mediaFrames = mediaSchema.table('media_frames', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  profileId: integer('profile_id')
    .references(() => deviceProfiles.id, { onDelete: 'cascade' })
    .notNull(),
  deviceId: integer('device_id')
    .references(() => devices.id, { onDelete: 'cascade' })
    .notNull(),
  streamChannel: text('stream_channel').notNull().default('cam-0'),
  rustfsBucket: text('rustfs_bucket').notNull(),
  rustfsKey: text('rustfs_key').notNull(),
  contentType: text('content_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  width: integer('width').default(640),
  height: integer('height').default(360),
  fps: real('fps').default(24),
  detectionsJson: jsonb('detections_json').$type<DetectionBox[]>().default([]),
  capturedAt: timestamp('captured_at').defaultNow().notNull(),
});

export const storageObjects = mediaSchema.table('storage_objects', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  bucket: text('bucket').notNull(),
  objectKey: text('object_key').notNull(),
  filename: text('filename').notNull(),
  contentType: text('content_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  etagSha256: text('etag_sha256').notNull(),
  uploadedBy: text('uploaded_by').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = mediaSchema.table('notifications', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  deviceId: integer('device_id').references(() => devices.id, { onDelete: 'cascade' }),
  severity: text('severity').notNull().default('info'),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('telemetry'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
