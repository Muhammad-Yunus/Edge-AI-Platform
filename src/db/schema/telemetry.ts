import {
  pgSchema,
  serial,
  text,
  integer,
  timestamp,
  doublePrecision,
  real,
  jsonb,
} from 'drizzle-orm/pg-core';
import { users, organizations } from './auth.ts';
import { deviceProfiles, devices } from './fleet.ts';

export const telemetrySchema = pgSchema('edge_telemetry');

export const telemetryRecords = telemetrySchema.table('telemetry_records', {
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
  protocol: text('protocol').notNull().default('http'),
  cpuPercent: real('cpu_percent').notNull(),
  memoryUsedMb: integer('memory_used_mb').notNull(),
  temperatureC: real('temperature_c').notNull(),
  gpuPercent: real('gpu_percent').notNull(),
  inferenceFps: real('inference_fps').notNull(),
  networkLatencyMs: real('network_latency_ms').notNull(),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>(),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const deviceLogs = telemetrySchema.table('device_logs', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  deviceId: integer('device_id')
    .references(() => devices.id, { onDelete: 'cascade' })
    .notNull(),
  serviceName: text('service_name').notNull(),
  level: text('level').notNull().default('INFO'),
  message: text('message').notNull(),
  timestamp: timestamp('timestamp').defaultNow().notNull(),
});

export const deviceCommands = telemetrySchema.table('device_commands', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  deviceId: integer('device_id')
    .references(() => devices.id, { onDelete: 'cascade' })
    .notNull(),
  commandType: text('command_type').notNull(),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().default({}),
  status: text('status').notNull().default('queued'),
  resultMessage: text('result_message'),
  issuedBy: integer('issued_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  ackedAt: timestamp('acked_at'),
});
