import {
  pgSchema,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  doublePrecision,
  real,
  jsonb,
} from 'drizzle-orm/pg-core';
import { users, organizations } from './auth.ts';

export const fleetSchema = pgSchema('edge_fleet');

export interface ServiceDef {
  name: string;
  image: string;
  ports?: string;
  memoryLimitMb?: number;
}

export const deviceProfiles = fleetSchema.table('device_profiles', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  defaultDeviceType: text('default_device_type').notNull(),
  architecture: text('architecture').notNull(),
  profileType: text('profile_type').notNull().default('Production'),
  releasePolicy: text('release_policy').notNull().default('track_latest'),
  targetReleaseVersion: text('target_release_version').default('v2.4.0-edge'),
  mqttTopicPrefix: text('mqtt_topic_prefix').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const releases = fleetSchema.table('releases', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  profileId: integer('profile_id')
    .references(() => deviceProfiles.id, { onDelete: 'cascade' })
    .notNull(),
  version: text('version').notNull(),
  commitHash: text('commit_hash').notNull(),
  releaseType: text('release_type').notNull().default('app_container'),
  status: text('status').notNull().default('ready'),
  servicesJson: jsonb('services_json').$type<ServiceDef[]>().notNull().default([]),
  artifactKey: text('artifact_key'),
  artifactSha256: text('artifact_sha256'),
  artifactSizeBytes: integer('artifact_size_bytes').default(0),
  releaseNotes: text('release_notes').default(''),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const devices = fleetSchema.table('devices', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  profileId: integer('profile_id')
    .references(() => deviceProfiles.id, { onDelete: 'cascade' })
    .notNull(),
  uuid: text('uuid').notNull().unique(),
  name: text('name').notNull(),
  deviceType: text('device_type').notNull(),
  osVersion: text('os_version').notNull().default('EdgeOS 4.08.0+rev1'),
  osVariant: text('os_variant').notNull().default('Production'),
  supervisorVersion: text('supervisor_version').notNull().default('14.8.2'),
  status: text('status').notNull().default('offline'),
  heartbeatOk: boolean('heartbeat_ok').notNull().default(false),
  cloudlinkOk: boolean('cloudlink_ok').notNull().default(false),
  localIp: text('local_ip').default('192.168.1.100'),
  publicIp: text('public_ip').default('112.134.171.77'),
  macAddress: text('mac_address').default('34:1A:4C:00:00:F0'),
  currentRelease: text('current_release').default('v2.4.0-edge'),
  targetRelease: text('target_release').default('v2.4.0-edge'),
  releasePolicy: text('release_policy').notNull().default('DEFAULT'),
  publicDeviceUrlEnabled: boolean('public_device_url_enabled').notNull().default(false),
  localModeEnabled: boolean('local_mode_enabled').notNull().default(false),
  apiTokenHash: text('api_token_hash').notNull(),
  apiTokenPrefix: text('api_token_prefix').notNull(),
  tagsJson: jsonb('tags_json').$type<string[]>().notNull().default([]),
  notes: text('notes').notNull().default(''),
  latitude: doublePrecision('latitude').default(-6.2088),
  longitude: doublePrecision('longitude').default(106.8456),
  altitudeM: doublePrecision('altitude_m').default(18),
  speedKmh: doublePrecision('speed_kmh').default(0),
  headingDeg: doublePrecision('heading_deg').default(0),
  locationLabel: text('location_label').default('Jakarta Edge Hub'),
  cpuPercent: real('cpu_percent').notNull().default(0),
  memoryUsedMb: integer('memory_used_mb').notNull().default(0),
  memoryTotalMb: integer('memory_total_mb').notNull().default(8192),
  storageUsedMb: integer('storage_used_mb').notNull().default(0),
  storageTotalMb: integer('storage_total_mb').notNull().default(32768),
  temperatureC: real('temperature_c').notNull().default(36),
  gpuPercent: real('gpu_percent').notNull().default(0),
  inferenceFps: real('inference_fps').notNull().default(0),
  networkLatencyMs: real('network_latency_ms').notNull().default(0),
  uptimeSeconds: integer('uptime_seconds').notNull().default(0),
  lastSeenAt: timestamp('last_seen_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const deviceServices = fleetSchema.table('device_services', {
  id: serial('id').primaryKey(),
  deviceId: integer('device_id')
    .references(() => devices.id, { onDelete: 'cascade' })
    .notNull(),
  serviceName: text('service_name').notNull(),
  image: text('image').notNull(),
  status: text('status').notNull().default('Running'),
  releaseVersion: text('release_version').notNull(),
  cpuPercent: real('cpu_percent').notNull().default(0),
  memoryMb: integer('memory_mb').notNull().default(128),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const envVariables = fleetSchema.table('env_variables', {
  id: serial('id').primaryKey(),
  orgId: integer('org_id')
    .references(() => organizations.id, { onDelete: 'cascade' })
    .notNull(),
  profileId: integer('profile_id')
    .references(() => deviceProfiles.id, { onDelete: 'cascade' })
    .notNull(),
  deviceId: integer('device_id').references(() => devices.id, { onDelete: 'cascade' }),
  serviceName: text('service_name'),
  key: text('key').notNull(),
  valueEncrypted: text('value_encrypted').notNull(),
  isSecret: boolean('is_secret').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
