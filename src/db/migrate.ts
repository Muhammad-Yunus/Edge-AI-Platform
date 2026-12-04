import { execRawDdl } from './index.ts';

export async function runSchemaMigrations(): Promise<void> {
  // 0. Create isolated PostgreSQL schemas per domain
  await execRawDdl(`
    CREATE SCHEMA IF NOT EXISTS edge_auth;
    CREATE SCHEMA IF NOT EXISTS edge_fleet;
    CREATE SCHEMA IF NOT EXISTS edge_telemetry;
    CREATE SCHEMA IF NOT EXISTS edge_media;
  `);

  // 1. Auth & Organizations Schema (edge_auth)
  await execRawDdl(`
    CREATE TABLE IF NOT EXISTS edge_auth.users (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'operator',
      avatar_color TEXT NOT NULL DEFAULT '#00AEEF',
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS edge_auth.organizations (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      owner_id INTEGER NOT NULL REFERENCES edge_auth.users(id),
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS edge_auth.organization_members (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES edge_auth.users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'developer',
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );
  `);

  // 2. Fleet, Device Profiles, Releases, Devices, Services, Env Vars Schema (edge_fleet)
  await execRawDdl(`
    CREATE TABLE IF NOT EXISTS edge_fleet.device_profiles (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      default_device_type TEXT NOT NULL,
      architecture TEXT NOT NULL,
      profile_type TEXT NOT NULL DEFAULT 'Production',
      release_policy TEXT NOT NULL DEFAULT 'track_latest',
      target_release_version TEXT DEFAULT 'v2.4.0-edge',
      mqtt_topic_prefix TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS edge_fleet.releases (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      profile_id INTEGER NOT NULL REFERENCES edge_fleet.device_profiles(id) ON DELETE CASCADE,
      version TEXT NOT NULL,
      commit_hash TEXT NOT NULL,
      release_type TEXT NOT NULL DEFAULT 'app_container',
      status TEXT NOT NULL DEFAULT 'ready',
      services_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      artifact_key TEXT,
      artifact_sha256 TEXT,
      artifact_size_bytes INTEGER DEFAULT 0,
      release_notes TEXT DEFAULT '',
      created_by INTEGER REFERENCES edge_auth.users(id),
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS edge_fleet.devices (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      profile_id INTEGER NOT NULL REFERENCES edge_fleet.device_profiles(id) ON DELETE CASCADE,
      uuid TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      device_type TEXT NOT NULL,
      os_version TEXT NOT NULL DEFAULT 'EdgeOS 4.08.0+rev1',
      os_variant TEXT NOT NULL DEFAULT 'Production',
      supervisor_version TEXT NOT NULL DEFAULT '14.8.2',
      status TEXT NOT NULL DEFAULT 'offline',
      heartbeat_ok BOOLEAN NOT NULL DEFAULT FALSE,
      cloudlink_ok BOOLEAN NOT NULL DEFAULT FALSE,
      local_ip TEXT DEFAULT '192.168.1.100',
      public_ip TEXT DEFAULT '112.134.171.77',
      mac_address TEXT DEFAULT '34:1A:4C:00:00:F0',
      current_release TEXT DEFAULT 'v2.4.0-edge',
      target_release TEXT DEFAULT 'v2.4.0-edge',
      release_policy TEXT NOT NULL DEFAULT 'DEFAULT',
      public_device_url_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      local_mode_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      api_token_hash TEXT NOT NULL,
      api_token_prefix TEXT NOT NULL,
      tags_json JSONB NOT NULL DEFAULT '[]'::jsonb,
      notes TEXT NOT NULL DEFAULT '',
      latitude DOUBLE PRECISION DEFAULT -6.2088,
      longitude DOUBLE PRECISION DEFAULT 106.8456,
      altitude_m DOUBLE PRECISION DEFAULT 18,
      speed_kmh DOUBLE PRECISION DEFAULT 0,
      heading_deg DOUBLE PRECISION DEFAULT 0,
      location_label TEXT DEFAULT 'Jakarta Edge Hub',
      cpu_percent REAL NOT NULL DEFAULT 0,
      memory_used_mb INTEGER NOT NULL DEFAULT 0,
      memory_total_mb INTEGER NOT NULL DEFAULT 8192,
      storage_used_mb INTEGER NOT NULL DEFAULT 0,
      storage_total_mb INTEGER NOT NULL DEFAULT 32768,
      temperature_c REAL NOT NULL DEFAULT 36,
      gpu_percent REAL NOT NULL DEFAULT 0,
      inference_fps REAL NOT NULL DEFAULT 0,
      network_latency_ms REAL NOT NULL DEFAULT 0,
      uptime_seconds INTEGER NOT NULL DEFAULT 0,
      last_seen_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS edge_fleet.device_services (
      id SERIAL PRIMARY KEY,
      device_id INTEGER NOT NULL REFERENCES edge_fleet.devices(id) ON DELETE CASCADE,
      service_name TEXT NOT NULL,
      image TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Running',
      release_version TEXT NOT NULL,
      cpu_percent REAL NOT NULL DEFAULT 0,
      memory_mb INTEGER NOT NULL DEFAULT 128,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS edge_fleet.env_variables (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      profile_id INTEGER NOT NULL REFERENCES edge_fleet.device_profiles(id) ON DELETE CASCADE,
      device_id INTEGER REFERENCES edge_fleet.devices(id) ON DELETE CASCADE,
      service_name TEXT,
      key TEXT NOT NULL,
      value_encrypted TEXT NOT NULL,
      is_secret BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMP DEFAULT NOW() NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );
  `);

  // 3. Telemetry, Logs, Commands Schema (edge_telemetry)
  await execRawDdl(`
    CREATE TABLE IF NOT EXISTS edge_telemetry.telemetry_records (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      profile_id INTEGER NOT NULL REFERENCES edge_fleet.device_profiles(id) ON DELETE CASCADE,
      device_id INTEGER NOT NULL REFERENCES edge_fleet.devices(id) ON DELETE CASCADE,
      protocol TEXT NOT NULL DEFAULT 'http',
      cpu_percent REAL NOT NULL,
      memory_used_mb INTEGER NOT NULL,
      temperature_c REAL NOT NULL,
      gpu_percent REAL NOT NULL,
      inference_fps REAL NOT NULL,
      network_latency_ms REAL NOT NULL,
      latitude DOUBLE PRECISION,
      longitude DOUBLE PRECISION,
      payload_json JSONB,
      recorded_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_telemetry_device_time
      ON edge_telemetry.telemetry_records (device_id, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS edge_telemetry.device_logs (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      device_id INTEGER NOT NULL REFERENCES edge_fleet.devices(id) ON DELETE CASCADE,
      service_name TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'INFO',
      message TEXT NOT NULL,
      timestamp TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_device_logs_device_time
      ON edge_telemetry.device_logs (device_id, timestamp DESC);

    CREATE TABLE IF NOT EXISTS edge_telemetry.device_commands (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      device_id INTEGER NOT NULL REFERENCES edge_fleet.devices(id) ON DELETE CASCADE,
      command_type TEXT NOT NULL,
      payload_json JSONB DEFAULT '{}'::jsonb,
      status TEXT NOT NULL DEFAULT 'queued',
      result_message TEXT,
      issued_by INTEGER REFERENCES edge_auth.users(id),
      created_at TIMESTAMP DEFAULT NOW() NOT NULL,
      acked_at TIMESTAMP
    );
  `);

  // 4. Multimedia, RustFS Storage Objects, Notifications Schema (edge_media)
  await execRawDdl(`
    CREATE TABLE IF NOT EXISTS edge_media.media_frames (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      profile_id INTEGER NOT NULL REFERENCES edge_fleet.device_profiles(id) ON DELETE CASCADE,
      device_id INTEGER NOT NULL REFERENCES edge_fleet.devices(id) ON DELETE CASCADE,
      stream_channel TEXT NOT NULL DEFAULT 'cam-0',
      rustfs_bucket TEXT NOT NULL,
      rustfs_key TEXT NOT NULL,
      content_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      width INTEGER DEFAULT 640,
      height INTEGER DEFAULT 360,
      fps REAL DEFAULT 24,
      detections_json JSONB DEFAULT '[]'::jsonb,
      captured_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_media_frames_device_time
      ON edge_media.media_frames (device_id, captured_at DESC);

    CREATE TABLE IF NOT EXISTS edge_media.storage_objects (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      bucket TEXT NOT NULL,
      object_key TEXT NOT NULL,
      filename TEXT NOT NULL,
      content_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      etag_sha256 TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );

    CREATE TABLE IF NOT EXISTS edge_media.notifications (
      id SERIAL PRIMARY KEY,
      org_id INTEGER NOT NULL REFERENCES edge_auth.organizations(id) ON DELETE CASCADE,
      device_id INTEGER REFERENCES edge_fleet.devices(id) ON DELETE CASCADE,
      severity TEXT NOT NULL DEFAULT 'info',
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'telemetry',
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT NOW() NOT NULL
    );
  `);
}
