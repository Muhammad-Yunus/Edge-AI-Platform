import type { Express } from 'express';
import crypto from 'crypto';
import multer from 'multer';
import { z } from 'zod';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { db, isDbConfigured, getDbTargetLabel } from '../db/index.ts';
import { getDbState, initializeDatabase } from '../db/init.ts';
import {
  users,
  organizations,
  organizationMembers,
  deviceProfiles,
  releases,
  devices,
  deviceServices,
  envVariables,
  telemetryRecords,
  deviceLogs,
  deviceCommands,
  mediaFrames,
  storageObjects,
  notifications,
} from '../db/schema/index.ts';
import {
  hashPassword,
  verifyPassword,
  signUserToken,
  generateDeviceApiToken,
  encryptSecretValue,
  decryptSecretValue,
} from '../lib/crypto.ts';
import {
  requireUserAuth,
  requireDeviceAuth,
  verifyOrgMembership,
  type UserAuthRequest,
  type DeviceAuthRequest,
} from './middleware.ts';
import { rustfs } from '../storage/rustfs.ts';
import { broadcastToOrg, publishMqttCommand, getRealtimeStats } from './realtime.ts';
import {
  processTelemetryIngest,
  processMediaIngest,
  processLogIngest,
  processCommandAck,
} from './telemetryService.ts';
import { simulatorManager } from './simulatorRunner.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const DEVICE_ARCH_MAP: Record<string, string> = {
  'nvidia-agx-orin': 'aarch64',
  'jetson-orin-nano': 'aarch64',
  'raspberry-pi-5': 'aarch64',
  'raspberry-pi-4': 'aarch64',
  'seeed-odyssey-x86': 'amd64',
  'industrial-x86-64': 'amd64',
  'industrial-arm64': 'aarch64',
};

export function registerApiRoutes(app: Express, serverPort: number) {
  // ---------------- SYSTEM HEALTH ----------------
  app.get('/api/health', async (_req, res) => {
    const realtime = getRealtimeStats();
    const storageLabel = rustfs.isRemote()
      ? `rustfs-remote-s3 (${rustfs.getPrimaryBucket()})`
      : `rustfs-local-fs (${rustfs.getPrimaryBucket()})`;

    const mapsConfigured = Boolean(
      process.env.GMAPS_API_KEY?.trim() || process.env.GOOGLE_MAPS_API_KEY?.trim()
    );

    if (!isDbConfigured) {
      return res.json({
        status: 'awaiting_db_config',
        database: getDbTargetLabel(),
        databaseConfigured: false,
        databaseConnected: false,
        storage: storageLabel,
        mapsConfigured,
        organizationsCount: 0,
        ...realtime,
        timestamp: new Date().toISOString(),
      });
    }

    try {
      const state = getDbState();
      if (!state.initialized) {
        const refreshed = await initializeDatabase();
        if (!refreshed.initialized) {
          return res.status(503).json({
            status: 'degraded',
            database: getDbTargetLabel(),
            databaseConfigured: true,
            databaseConnected: false,
            error: refreshed.error || 'Remote PostgreSQL connection failed',
            storage: storageLabel,
            mapsConfigured,
            ...realtime,
            timestamp: new Date().toISOString(),
          });
        }
      }

      const orgRows = await db.select().from(organizations);
      res.json({
        status: 'operational',
        database: getDbTargetLabel(),
        databaseConfigured: true,
        databaseConnected: true,
        storage: storageLabel,
        mapsConfigured,
        organizationsCount: orgRows.length,
        ...realtime,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      res.status(503).json({
        status: 'degraded',
        database: getDbTargetLabel(),
        databaseConfigured: true,
        databaseConnected: false,
        error: (err as Error).message,
        storage: storageLabel,
        mapsConfigured,
        ...realtime,
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Guard all remaining API routes until remote PostgreSQL is configured & connected
  app.use('/api', async (req, res, next) => {
    if (req.path === '/health') return next();
    if (!isDbConfigured) {
      return res.status(503).json({
        error:
          'Remote PostgreSQL is not configured. Set DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD.',
      });
    }
    const state = getDbState();
    if (!state.initialized) {
      const updated = await initializeDatabase();
      if (!updated.initialized) {
        return res.status(503).json({
          error: `Remote PostgreSQL unavailable: ${updated.error || 'Connection failed'}`,
        });
      }
    }
    next();
  });

  // ---------------- USER AUTHENTICATION (SEPARATE FROM DEVICE TELEMETRY AUTH) ----------------
  app.post('/api/auth/register', async (req, res) => {
    const schema = z.object({
      email: z.string().email(),
      name: z.string().min(2).max(80),
      password: z.string().min(6).max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid registration fields' });
    }
    const { email, name, password } = parsed.data;
    const existing = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    const [createdUser] = await db
      .insert(users)
      .values({
        email: email.toLowerCase(),
        name,
        passwordHash: hashPassword(password),
        role: 'operator',
      })
      .returning();

    // Create a default personal workspace organization for newly registered operators
    const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'edge-org';
    const orgSlug = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;
    const [newOrg] = await db
      .insert(organizations)
      .values({
        name: `${name}'s Organization`,
        slug: orgSlug,
        description: 'Managed Edge AI Fleet Organization',
        ownerId: createdUser.id,
      })
      .returning();

    await db.insert(organizationMembers).values({
      orgId: newOrg.id,
      userId: createdUser.id,
      role: 'owner',
    });

    const token = signUserToken({
      userId: createdUser.id,
      email: createdUser.email,
      role: createdUser.role,
    });

    res.status(201).json({
      token,
      user: {
        id: createdUser.id,
        email: createdUser.email,
        name: createdUser.name,
        role: createdUser.role,
        avatarColor: createdUser.avatarColor,
      },
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Email and password required' });
    }
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, parsed.data.email.toLowerCase()));
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signUserToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        avatarColor: user.avatarColor,
      },
    });
  });

  app.get('/api/auth/me', requireUserAuth, async (req: UserAuthRequest, res) => {
    const [user] = await db.select().from(users).where(eq(users.id, req.authUser!.userId));
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatarColor: user.avatarColor,
    });
  });

  app.get('/api/config/maps', requireUserAuth, (_req: UserAuthRequest, res) => {
    const apiKey =
      process.env.GMAPS_API_KEY?.trim() || process.env.GOOGLE_MAPS_API_KEY?.trim() || '';
    res.json({
      configured: Boolean(apiKey),
      apiKey: apiKey || null,
      envVar: 'GMAPS_API_KEY',
    });
  });

  // ---------------- ORGANIZATIONS ----------------
  app.get('/api/orgs', requireUserAuth, async (req: UserAuthRequest, res) => {
    const memberships = await db
      .select()
      .from(organizationMembers)
      .where(eq(organizationMembers.userId, req.authUser!.userId));

    if (memberships.length === 0) return res.json([]);
    const orgIds = memberships.map((m) => m.orgId);
    const orgRows = await db.select().from(organizations).where(inArray(organizations.id, orgIds));
    const roleMap = new Map(memberships.map((m) => [m.orgId, m.role]));

    res.json(
      orgRows.map((o) => ({
        ...o,
        memberRole: roleMap.get(o.id) || 'developer',
      }))
    );
  });

  app.post('/api/orgs', requireUserAuth, async (req: UserAuthRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).max(80),
      slug: z
        .string()
        .min(2)
        .max(48)
        .regex(/^[a-z0-9-]+$/),
      description: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid organization data (slug must be lowercase alphanumeric/hyphens)' });
    }

    const existing = await db.select().from(organizations).where(eq(organizations.slug, parsed.data.slug));
    if (existing.length > 0) {
      return res.status(409).json({ error: 'Organization slug already taken' });
    }

    const [org] = await db
      .insert(organizations)
      .values({
        name: parsed.data.name,
        slug: parsed.data.slug,
        description: parsed.data.description || '',
        ownerId: req.authUser!.userId,
      })
      .returning();

    await db.insert(organizationMembers).values({
      orgId: org.id,
      userId: req.authUser!.userId,
      role: 'owner',
    });

    res.status(201).json({ ...org, memberRole: 'owner' });
  });

  app.get('/api/orgs/:orgId/members', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const members = await db
      .select({
        id: organizationMembers.id,
        role: organizationMembers.role,
        createdAt: organizationMembers.createdAt,
        userId: users.id,
        name: users.name,
        email: users.email,
        avatarColor: users.avatarColor,
      })
      .from(organizationMembers)
      .innerJoin(users, eq(organizationMembers.userId, users.id))
      .where(eq(organizationMembers.orgId, orgId));

    res.json(members);
  });

  app.post('/api/orgs/:orgId/members', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || (role !== 'owner' && role !== 'admin')) {
      return res.status(403).json({ error: 'Only organization owners or admins can invite members' });
    }

    const schema = z.object({
      email: z.string().email(),
      role: z.enum(['admin', 'developer', 'viewer']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid member invite payload' });

    const [targetUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, parsed.data.email.toLowerCase()));
    if (!targetUser) {
      return res.status(404).json({ error: 'No registered user found with that email' });
    }

    const existing = await db
      .select()
      .from(organizationMembers)
      .where(
        and(
          eq(organizationMembers.orgId, orgId),
          eq(organizationMembers.userId, targetUser.id)
        )
      );
    if (existing.length > 0) {
      const [updated] = await db
        .update(organizationMembers)
        .set({ role: parsed.data.role })
        .where(eq(organizationMembers.id, existing[0].id))
        .returning();
      return res.json(updated);
    }

    const [created] = await db
      .insert(organizationMembers)
      .values({
        orgId,
        userId: targetUser.id,
        role: parsed.data.role,
      })
      .returning();

    res.status(201).json(created);
  });

  // ---------------- DEVICE PROFILES (FLEETS) ----------------
  app.get('/api/orgs/:orgId/profiles', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const profiles = await db
      .select()
      .from(deviceProfiles)
      .where(eq(deviceProfiles.orgId, orgId))
      .orderBy(deviceProfiles.createdAt);

    res.json(profiles);
  });

  app.post('/api/orgs/:orgId/profiles', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    const schema = z.object({
      name: z.string().min(2).max(64),
      defaultDeviceType: z.string().min(2).max(64),
      profileType: z.enum(['Starter', 'Production', 'Microservices']).default('Production'),
      releasePolicy: z.enum(['track_latest', 'pinned']).default('track_latest'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid device profile data' });

    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
    if (!org) return res.status(404).json({ error: 'Organization not found' });

    const profileSlugPart = parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-|-$/g, '');
    const architecture = DEVICE_ARCH_MAP[parsed.data.defaultDeviceType] || 'aarch64';

    const [profile] = await db
      .insert(deviceProfiles)
      .values({
        orgId,
        name: parsed.data.name,
        slug: `${org.slug}/${profileSlugPart}`,
        defaultDeviceType: parsed.data.defaultDeviceType,
        architecture,
        profileType: parsed.data.profileType,
        releasePolicy: parsed.data.releasePolicy,
        targetReleaseVersion: 'v1.0.0-edge',
        mqttTopicPrefix: `org/${org.slug}/profile/${profileSlugPart}`,
      })
      .returning();

    // Seed initial baseline release for profile
    await db.insert(releases).values({
      orgId,
      profileId: profile.id,
      version: 'v1.0.0-edge',
      commitHash: crypto.randomBytes(4).toString('hex').slice(0, 7),
      releaseType: 'app_container',
      status: 'ready',
      servicesJson: [
        { name: 'edge-inference', image: `registry.edgeai.io/core/inference-${architecture}:1.0.0`, memoryLimitMb: 1024 },
        { name: 'mqtt-telemetry-agent', image: 'registry.edgeai.io/core/mqtt-agent:2.9.1', memoryLimitMb: 256 },
      ],
      releaseNotes: 'Initial device profile release',
      createdBy: req.authUser!.userId,
    });

    res.status(201).json(profile);
  });

  app.patch('/api/orgs/:orgId/profiles/:profileId', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const profileId = Number(req.params.profileId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    const schema = z.object({
      name: z.string().min(2).max(64).optional(),
      defaultDeviceType: z.string().min(2).max(64).optional(),
      releasePolicy: z.enum(['track_latest', 'pinned']).optional(),
      targetReleaseVersion: z.string().max(64).optional(),
      profileType: z.enum(['Starter', 'Production', 'Microservices']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid profile update' });

    const updatePayload: Partial<typeof deviceProfiles.$inferInsert> = {
      ...parsed.data,
    };
    if (parsed.data.defaultDeviceType) {
      updatePayload.architecture =
        DEVICE_ARCH_MAP[parsed.data.defaultDeviceType] || 'aarch64';
    }

    const [updated] = await db
      .update(deviceProfiles)
      .set(updatePayload)
      .where(and(eq(deviceProfiles.id, profileId), eq(deviceProfiles.orgId, orgId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Profile not found' });
    res.json(updated);
  });

  app.delete('/api/orgs/:orgId/profiles/:profileId', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const profileId = Number(req.params.profileId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || (role !== 'owner' && role !== 'admin')) {
      return res.status(403).json({ error: 'Forbidden: Only org owner/admin can delete device profiles' });
    }

    const [deleted] = await db
      .delete(deviceProfiles)
      .where(and(eq(deviceProfiles.id, profileId), eq(deviceProfiles.orgId, orgId)))
      .returning();

    if (!deleted) return res.status(404).json({ error: 'Profile not found' });
    res.json({ deleted: true, id: profileId });
  });

  // ---------------- DEVICES ----------------
  app.get('/api/orgs/:orgId/devices', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const profileIdParam = req.query.profileId ? Number(req.query.profileId) : null;
    const rows = profileIdParam
      ? await db
          .select()
          .from(devices)
          .where(and(eq(devices.orgId, orgId), eq(devices.profileId, profileIdParam)))
          .orderBy(desc(devices.createdAt))
      : await db
          .select()
          .from(devices)
          .where(eq(devices.orgId, orgId))
          .orderBy(desc(devices.createdAt));

    // Never expose apiTokenHash to client
    res.json(
      rows.map(({ apiTokenHash: _h, ...safe }) => safe)
    );
  });

  app.post('/api/orgs/:orgId/profiles/:profileId/devices', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const profileId = Number(req.params.profileId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    const schema = z.object({
      name: z.string().min(2).max(64),
      deviceType: z.string().min(2).max(64),
      osVersion: z.string().min(2).max(64).default('EdgeOS 6.0.43'),
      osVariant: z.enum(['Production', 'Development']).default('Production'),
      networkMode: z.enum(['ethernet', 'wifi']).default('ethernet'),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      locationLabel: z.string().max(120).optional(),
      tags: z.array(z.string().max(32)).max(10).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid device configuration' });

    const [profile] = await db
      .select()
      .from(deviceProfiles)
      .where(and(eq(deviceProfiles.id, profileId), eq(deviceProfiles.orgId, orgId)));
    if (!profile) return res.status(404).json({ error: 'Device profile not found' });

    const uuid = crypto.randomBytes(8).toString('hex');
    const tokenInfo = generateDeviceApiToken();

    const [device] = await db
      .insert(devices)
      .values({
        orgId,
        profileId,
        uuid,
        name: parsed.data.name,
        deviceType: parsed.data.deviceType,
        osVersion: parsed.data.osVersion,
        osVariant: parsed.data.osVariant,
        status: 'offline',
        heartbeatOk: false,
        cloudlinkOk: false,
        localIp: `192.168.1.${Math.floor(20 + Math.random() * 200)}`,
        publicIp: `112.134.171.${Math.floor(10 + Math.random() * 230)}`,
        macAddress: `34:1A:4C:${crypto.randomBytes(3).toString('hex').toUpperCase().match(/.{2}/g)?.join(':')}`,
        currentRelease: profile.targetReleaseVersion || 'v1.0.0-edge',
        targetRelease: profile.targetReleaseVersion || 'v1.0.0-edge',
        apiTokenHash: tokenInfo.hash,
        apiTokenPrefix: tokenInfo.prefix,
        tagsJson: parsed.data.tags ?? [],
        latitude: parsed.data.latitude ?? -6.2088,
        longitude: parsed.data.longitude ?? 106.8456,
        locationLabel: parsed.data.locationLabel || 'Provisioned Edge Node',
      })
      .returning();

    await db.insert(deviceServices).values([
      {
        deviceId: device.id,
        serviceName: 'yolov8-inference',
        image: 'registry.edgeai.io/vision/yolov8-trt:14.1.92',
        status: 'Stopped',
        releaseVersion: device.currentRelease || 'v1.0.0-edge',
      },
      {
        deviceId: device.id,
        serviceName: 'mqtt-telemetry-agent',
        image: 'registry.edgeai.io/core/mqtt-agent:2.9.1',
        status: 'Stopped',
        releaseVersion: device.currentRelease || 'v1.0.0-edge',
      },
    ]);

    const [notif] = await db
      .insert(notifications)
      .values({
        orgId,
        deviceId: device.id,
        severity: 'info',
        title: 'Device Provisioned',
        message: `${device.name} (${device.uuid.slice(0, 7)}) registered to ${profile.name}.`,
        category: 'security',
      })
      .returning();
    broadcastToOrg(orgId, { type: 'notification:new', notification: notif });

    const { apiTokenHash: _h, ...safeDevice } = device;
    res.status(201).json({
      device: safeDevice,
      provisioningConfig: {
        deviceUuid: device.uuid,
        deviceToken: tokenInfo.token,
        mqttBrokerWs: '/mqtt',
        mqttTopicPrefix: `${profile.mqttTopicPrefix}/device/${device.uuid}`,
        httpIngestEndpoint: '/api/telemetry/ingest',
        networkMode: parsed.data.networkMode,
      },
    });
  });

  app.get('/api/orgs/:orgId/devices/:deviceId', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const deviceId = Number(req.params.deviceId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const [device] = await db
      .select()
      .from(devices)
      .where(and(eq(devices.id, deviceId), eq(devices.orgId, orgId)));
    if (!device) return res.status(404).json({ error: 'Device not found' });

    const [services, telemetry, logs, commands, frames] = await Promise.all([
      db.select().from(deviceServices).where(eq(deviceServices.deviceId, device.id)),
      db
        .select()
        .from(telemetryRecords)
        .where(eq(telemetryRecords.deviceId, device.id))
        .orderBy(desc(telemetryRecords.recordedAt))
        .limit(40),
      db
        .select()
        .from(deviceLogs)
        .where(eq(deviceLogs.deviceId, device.id))
        .orderBy(desc(deviceLogs.timestamp))
        .limit(100),
      db
        .select()
        .from(deviceCommands)
        .where(eq(deviceCommands.deviceId, device.id))
        .orderBy(desc(deviceCommands.createdAt))
        .limit(20),
      db
        .select()
        .from(mediaFrames)
        .where(eq(mediaFrames.deviceId, device.id))
        .orderBy(desc(mediaFrames.capturedAt))
        .limit(12),
    ]);

    const { apiTokenHash: _h, ...safeDevice } = device;
    res.json({
      device: safeDevice,
      services,
      telemetry: telemetry.reverse(),
      logs: logs.reverse(),
      commands,
      mediaFrames: frames,
    });
  });

  app.patch('/api/orgs/:orgId/devices/:deviceId', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const deviceId = Number(req.params.deviceId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    const schema = z.object({
      name: z.string().min(2).max(64).optional(),
      notes: z.string().max(1000).optional(),
      tagsJson: z.array(z.string().max(32)).max(15).optional(),
      publicDeviceUrlEnabled: z.boolean().optional(),
      localModeEnabled: z.boolean().optional(),
      targetRelease: z.string().max(64).optional(),
      releasePolicy: z.enum(['DEFAULT', 'PINNED']).optional(),
      profileId: z.number().int().positive().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid device update' });

    const [updated] = await db
      .update(devices)
      .set(parsed.data)
      .where(and(eq(devices.id, deviceId), eq(devices.orgId, orgId)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Device not found' });

    const { apiTokenHash: _h, ...safe } = updated;
    res.json(safe);
  });

  app.delete('/api/orgs/:orgId/devices/:deviceId', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const deviceId = Number(req.params.deviceId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    await db.delete(devices).where(and(eq(devices.id, deviceId), eq(devices.orgId, orgId)));
    res.json({ deleted: true });
  });

  app.post('/api/orgs/:orgId/devices/:deviceId/rotate-token', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const deviceId = Number(req.params.deviceId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    const tokenInfo = generateDeviceApiToken();
    const [updated] = await db
      .update(devices)
      .set({
        apiTokenHash: tokenInfo.hash,
        apiTokenPrefix: tokenInfo.prefix,
      })
      .where(and(eq(devices.id, deviceId), eq(devices.orgId, orgId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Device not found' });
    res.json({ deviceToken: tokenInfo.token, prefix: tokenInfo.prefix });
  });

  app.post('/api/orgs/:orgId/devices/:deviceId/commands', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const deviceId = Number(req.params.deviceId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    const schema = z.object({
      commandType: z.enum([
        'reboot',
        'restart_services',
        'service_action',
        'ota_deploy',
        'env_sync',
        'shutdown',
        'purge_data',
      ]),
      payload: z.record(z.string(), z.unknown()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid command payload' });

    const [device] = await db
      .select()
      .from(devices)
      .where(and(eq(devices.id, deviceId), eq(devices.orgId, orgId)));
    if (!device) return res.status(404).json({ error: 'Device not found' });

    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
    const [profile] = await db.select().from(deviceProfiles).where(eq(deviceProfiles.id, device.profileId));

    const [cmd] = await db
      .insert(deviceCommands)
      .values({
        orgId,
        deviceId,
        commandType: parsed.data.commandType,
        payloadJson: parsed.data.payload ?? {},
        status: 'dispatched',
        issuedBy: req.authUser!.userId,
      })
      .returning();

    // Apply immediate server-side state transitions for service control / OTA / shutdown
    if (parsed.data.commandType === 'service_action' && parsed.data.payload) {
      const svcName = String(parsed.data.payload.serviceName || '');
      const action = String(parsed.data.payload.action || 'restart');
      const nextStatus = action === 'stop' ? 'Stopped' : 'Running';
      await db
        .update(deviceServices)
        .set({ status: nextStatus, updatedAt: new Date() })
        .where(and(eq(deviceServices.deviceId, device.id), eq(deviceServices.serviceName, svcName)));
    } else if (parsed.data.commandType === 'ota_deploy' && parsed.data.payload?.version) {
      await db
        .update(devices)
        .set({
          status: 'updating',
          targetRelease: String(parsed.data.payload.version),
        })
        .where(eq(devices.id, device.id));
    } else if (parsed.data.commandType === 'shutdown') {
      await db
        .update(devices)
        .set({ status: 'offline', heartbeatOk: false, cloudlinkOk: false })
        .where(eq(devices.id, device.id));
    }

    await db.insert(deviceLogs).values({
      orgId,
      deviceId,
      serviceName: 'ota-supervisor',
      level: 'INFO',
      message: `Control plane dispatched command: ${parsed.data.commandType} (cmd #${cmd.id})`,
    });

    if (org && profile) {
      const profileSlug = profile.name.toLowerCase().replace(/[^a-z0-9-]/g, '-');
      publishMqttCommand(org.slug, profileSlug, device.uuid, {
        commandId: cmd.id,
        commandType: cmd.commandType,
        payload: parsed.data.payload ?? {},
        issuedAt: cmd.createdAt,
      });
    }

    broadcastToOrg(orgId, { type: 'command:dispatched', deviceId, command: cmd });
    res.status(201).json(cmd);
  });

  app.post('/api/orgs/:orgId/devices/bulk-action', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    const schema = z.object({
      deviceIds: z.array(z.number().int().positive()).min(1),
      action: z.enum(['reboot', 'restart_services', 'env_sync', 'delete', 'add_tag']),
      tag: z.string().max(32).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid bulk action' });

    const targets = await db
      .select()
      .from(devices)
      .where(and(eq(devices.orgId, orgId), inArray(devices.id, parsed.data.deviceIds)));

    if (parsed.data.action === 'delete') {
      await db
        .delete(devices)
        .where(and(eq(devices.orgId, orgId), inArray(devices.id, parsed.data.deviceIds)));
      return res.json({ affected: targets.length, action: 'delete' });
    }

    if (parsed.data.action === 'add_tag' && parsed.data.tag) {
      for (const dev of targets) {
        const nextTags = Array.from(new Set([...(dev.tagsJson || []), parsed.data.tag]));
        await db.update(devices).set({ tagsJson: nextTags }).where(eq(devices.id, dev.id));
      }
      return res.json({ affected: targets.length, action: 'add_tag' });
    }

    for (const dev of targets) {
      await db.insert(deviceCommands).values({
        orgId,
        deviceId: dev.id,
        commandType: parsed.data.action,
        payloadJson: { bulk: true },
        status: 'dispatched',
        issuedBy: req.authUser!.userId,
      });
    }

    res.json({ affected: targets.length, action: parsed.data.action });
  });

  // ---------------- RELEASES & OTA DEPLOYMENTS ----------------
  app.get('/api/orgs/:orgId/profiles/:profileId/releases', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const profileId = Number(req.params.profileId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const rows = await db
      .select()
      .from(releases)
      .where(and(eq(releases.orgId, orgId), eq(releases.profileId, profileId)))
      .orderBy(desc(releases.createdAt));

    res.json(rows);
  });

  app.post(
    '/api/orgs/:orgId/profiles/:profileId/releases',
    requireUserAuth,
    upload.single('artifact'),
    async (req: UserAuthRequest, res) => {
      const orgId = Number(req.params.orgId);
      const profileId = Number(req.params.profileId);
      const role = await verifyOrgMembership(req.authUser!.userId, orgId);
      if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

      const version = String(req.body.version || '').trim();
      const releaseType = String(req.body.releaseType || 'app_container');
      const releaseNotes = String(req.body.releaseNotes || '');
      let servicesJson: Array<{ name: string; image: string; ports?: string; memoryLimitMb?: number }> = [];
      try {
        servicesJson = req.body.servicesJson ? JSON.parse(String(req.body.servicesJson)) : [];
      } catch {
        servicesJson = [];
      }

      if (!version) return res.status(400).json({ error: 'Release version is required' });

      const [profile] = await db
        .select()
        .from(deviceProfiles)
        .where(and(eq(deviceProfiles.id, profileId), eq(deviceProfiles.orgId, orgId)));
      if (!profile) return res.status(404).json({ error: 'Profile not found' });

      let artifactKey: string | null = null;
      let artifactSha256: string | null = null;
      let artifactSizeBytes = 0;

      if (req.file) {
        const stored = await rustfs.putObject({
          orgId,
          bucket: 'ota-releases',
          objectKey: `${profile.slug}/${version}-${req.file.originalname}`,
          filename: req.file.originalname,
          contentType: req.file.mimetype || 'application/octet-stream',
          buffer: req.file.buffer,
          uploadedBy: req.authUser!.email,
        });
        artifactKey = stored.objectKey;
        artifactSha256 = stored.etagSha256;
        artifactSizeBytes = stored.sizeBytes;
      } else {
        const manifest = Buffer.from(
          JSON.stringify({ version, profile: profile.slug, services: servicesJson, createdAt: new Date().toISOString() }),
          'utf8'
        );
        const stored = await rustfs.putObject({
          orgId,
          bucket: 'ota-releases',
          objectKey: `${profile.slug}/${version}-manifest.json`,
          filename: `${version}-manifest.json`,
          contentType: 'application/json',
          buffer: manifest,
          uploadedBy: req.authUser!.email,
        });
        artifactKey = stored.objectKey;
        artifactSha256 = stored.etagSha256;
        artifactSizeBytes = stored.sizeBytes;
      }

      const [created] = await db
        .insert(releases)
        .values({
          orgId,
          profileId,
          version,
          commitHash: crypto.randomBytes(4).toString('hex').slice(0, 7),
          releaseType,
          status: 'ready',
          servicesJson,
          artifactKey,
          artifactSha256,
          artifactSizeBytes,
          releaseNotes,
          createdBy: req.authUser!.userId,
        })
        .returning();

      res.status(201).json(created);
    }
  );

  app.post('/api/orgs/:orgId/profiles/:profileId/deploy-ota', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const profileId = Number(req.params.profileId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    const schema = z.object({
      releaseId: z.number().int().positive(),
      deviceIds: z.array(z.number().int().positive()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid OTA deploy request' });

    const [rel] = await db
      .select()
      .from(releases)
      .where(and(eq(releases.id, parsed.data.releaseId), eq(releases.profileId, profileId)));
    if (!rel) return res.status(404).json({ error: 'Release not found' });

    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
    const [profile] = await db.select().from(deviceProfiles).where(eq(deviceProfiles.id, profileId));

    await db
      .update(deviceProfiles)
      .set({ targetReleaseVersion: rel.version })
      .where(eq(deviceProfiles.id, profileId));

    await db
      .update(releases)
      .set({ status: 'rolling_out' })
      .where(eq(releases.id, rel.id));

    const targetDevices = parsed.data.deviceIds?.length
      ? await db
          .select()
          .from(devices)
          .where(and(eq(devices.profileId, profileId), inArray(devices.id, parsed.data.deviceIds)))
      : await db.select().from(devices).where(eq(devices.profileId, profileId));

    for (const dev of targetDevices) {
      await db
        .update(devices)
        .set({
          targetRelease: rel.version,
          status: dev.status === 'online' ? 'updating' : dev.status,
        })
        .where(eq(devices.id, dev.id));

      const [cmd] = await db
        .insert(deviceCommands)
        .values({
          orgId,
          deviceId: dev.id,
          commandType: 'ota_deploy',
          payloadJson: {
            releaseId: rel.id,
            version: rel.version,
            artifactKey: rel.artifactKey,
            sha256: rel.artifactSha256,
          },
          status: 'dispatched',
          issuedBy: req.authUser!.userId,
        })
        .returning();

      if (org && profile) {
        const profileSlug = profile.name.toLowerCase().replace(/[^a-z0-9-]/g, '-');
        publishMqttCommand(org.slug, profileSlug, dev.uuid, {
          commandId: cmd.id,
          commandType: 'ota_deploy',
          payload: { version: rel.version, artifactKey: rel.artifactKey, sha256: rel.artifactSha256 },
        });
      }
    }

    const [notif] = await db
      .insert(notifications)
      .values({
        orgId,
        severity: 'info',
        title: `OTA Rollout Started: ${rel.version}`,
        message: `Deploying ${rel.version} to ${targetDevices.length} devices in ${profile?.name}.`,
        category: 'ota',
      })
      .returning();
    broadcastToOrg(orgId, { type: 'notification:new', notification: notif });

    res.json({ deployedTo: targetDevices.length, version: rel.version });
  });

  // ---------------- ENVIRONMENT VARIABLES & SECRETS ----------------
  app.get('/api/orgs/:orgId/variables', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const profileId = req.query.profileId ? Number(req.query.profileId) : null;
    const deviceId = req.query.deviceId ? Number(req.query.deviceId) : null;

    let rows;
    if (deviceId) {
      rows = await db
        .select()
        .from(envVariables)
        .where(and(eq(envVariables.orgId, orgId), eq(envVariables.deviceId, deviceId)));
    } else if (profileId) {
      rows = await db
        .select()
        .from(envVariables)
        .where(and(eq(envVariables.orgId, orgId), eq(envVariables.profileId, profileId), isNull(envVariables.deviceId)));
    } else {
      rows = await db.select().from(envVariables).where(eq(envVariables.orgId, orgId));
    }

    res.json(
      rows.map((v) => ({
        id: v.id,
        orgId: v.orgId,
        profileId: v.profileId,
        deviceId: v.deviceId,
        serviceName: v.serviceName,
        key: v.key,
        value: v.isSecret ? '••••••••••••••••' : v.valueEncrypted,
        isSecret: v.isSecret,
        updatedAt: v.updatedAt,
      }))
    );
  });

  app.post('/api/orgs/:orgId/variables', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    const schema = z.object({
      profileId: z.number().int().positive(),
      deviceId: z.number().int().positive().nullable().optional(),
      serviceName: z.string().max(64).nullable().optional(),
      key: z.string().min(1).max(128).regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
      value: z.string().max(4096),
      isSecret: z.boolean().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid variable key/value format' });

    const storedValue = parsed.data.isSecret
      ? encryptSecretValue(parsed.data.value)
      : parsed.data.value;

    const [created] = await db
      .insert(envVariables)
      .values({
        orgId,
        profileId: parsed.data.profileId,
        deviceId: parsed.data.deviceId ?? null,
        serviceName: parsed.data.serviceName || null,
        key: parsed.data.key,
        valueEncrypted: storedValue,
        isSecret: parsed.data.isSecret,
      })
      .returning();

    res.status(201).json({
      ...created,
      value: created.isSecret ? '••••••••••••••••' : created.valueEncrypted,
    });
  });

  app.post('/api/orgs/:orgId/variables/:varId/reveal', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const varId = Number(req.params.varId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || (role !== 'owner' && role !== 'admin')) {
      return res.status(403).json({ error: 'Only organization owners or admins can reveal encrypted secrets' });
    }

    const [variable] = await db
      .select()
      .from(envVariables)
      .where(and(eq(envVariables.id, varId), eq(envVariables.orgId, orgId)));
    if (!variable) return res.status(404).json({ error: 'Variable not found' });

    const plaintext = variable.isSecret
      ? decryptSecretValue(variable.valueEncrypted)
      : variable.valueEncrypted;

    res.json({ id: variable.id, key: variable.key, value: plaintext });
  });

  app.delete('/api/orgs/:orgId/variables/:varId', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const varId = Number(req.params.varId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    await db
      .delete(envVariables)
      .where(and(eq(envVariables.id, varId), eq(envVariables.orgId, orgId)));
    res.json({ deleted: true });
  });

  // ---------------- ANALYTICS & MULTIMEDIA ----------------
  app.get('/api/orgs/:orgId/analytics', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const [orgDevices, recentTelemetry] = await Promise.all([
      db.select().from(devices).where(eq(devices.orgId, orgId)),
      db
        .select()
        .from(telemetryRecords)
        .where(eq(telemetryRecords.orgId, orgId))
        .orderBy(desc(telemetryRecords.recordedAt))
        .limit(120),
    ]);

    const onlineDevices = orgDevices.filter((d) => d.status === 'online' || d.status === 'updating');
    const avgCpu = onlineDevices.length
      ? Number((onlineDevices.reduce((s, d) => s + d.cpuPercent, 0) / onlineDevices.length).toFixed(1))
      : 0;
    const avgGpu = onlineDevices.length
      ? Number((onlineDevices.reduce((s, d) => s + d.gpuPercent, 0) / onlineDevices.length).toFixed(1))
      : 0;
    const avgTemp = onlineDevices.length
      ? Number((onlineDevices.reduce((s, d) => s + d.temperatureC, 0) / onlineDevices.length).toFixed(1))
      : 0;
    const avgFps = onlineDevices.length
      ? Number((onlineDevices.reduce((s, d) => s + d.inferenceFps, 0) / onlineDevices.length).toFixed(1))
      : 0;
    const avgLatency = onlineDevices.length
      ? Number((onlineDevices.reduce((s, d) => s + d.networkLatencyMs, 0) / onlineDevices.length).toFixed(1))
      : 0;

    const mqttCount = recentTelemetry.filter((r) => r.protocol === 'mqtt').length;
    const httpCount = recentTelemetry.filter((r) => r.protocol === 'http').length;

    res.json({
      summary: {
        totalDevices: orgDevices.length,
        onlineDevices: onlineDevices.length,
        avgCpu,
        avgGpu,
        avgTemp,
        avgFps,
        avgLatency,
        mqttCount,
        httpCount,
      },
      timeSeries: recentTelemetry.reverse(),
    });
  });

  app.get('/api/orgs/:orgId/media', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const deviceId = req.query.deviceId ? Number(req.query.deviceId) : null;
    const frames = deviceId
      ? await db
          .select()
          .from(mediaFrames)
          .where(and(eq(mediaFrames.orgId, orgId), eq(mediaFrames.deviceId, deviceId)))
          .orderBy(desc(mediaFrames.capturedAt))
          .limit(24)
      : await db
          .select()
          .from(mediaFrames)
          .where(eq(mediaFrames.orgId, orgId))
          .orderBy(desc(mediaFrames.capturedAt))
          .limit(24);

    res.json(frames);
  });

  app.get('/api/orgs/:orgId/media/:frameId/content', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const frameId = Number(req.params.frameId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const [frame] = await db
      .select()
      .from(mediaFrames)
      .where(and(eq(mediaFrames.id, frameId), eq(mediaFrames.orgId, orgId)));
    if (!frame) return res.status(404).json({ error: 'Frame not found' });

    const buf = await rustfs.getObjectBuffer(frame.rustfsBucket, frame.rustfsKey);
    if (!buf) return res.status(404).json({ error: 'Object missing in RustFS' });

    res.setHeader('Content-Type', frame.contentType);
    res.send(buf);
  });

  // ---------------- RUSTFS STORAGE API ----------------
  app.get('/api/orgs/:orgId/storage', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const objects = await db
      .select()
      .from(storageObjects)
      .where(eq(storageObjects.orgId, orgId))
      .orderBy(desc(storageObjects.createdAt));

    res.json({
      buckets: rustfs.getBuckets(),
      objects,
    });
  });

  app.post(
    '/api/orgs/:orgId/storage/upload',
    requireUserAuth,
    upload.single('file'),
    async (req: UserAuthRequest, res) => {
      const orgId = Number(req.params.orgId);
      const role = await verifyOrgMembership(req.authUser!.userId, orgId);
      if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

      if (!req.file) return res.status(400).json({ error: 'File required' });
      const bucket = String(req.body.bucket || 'ota-releases');
      const key = String(req.body.objectKey || `${Date.now()}-${req.file.originalname}`);

      const stored = await rustfs.putObject({
        orgId,
        bucket,
        objectKey: key,
        filename: req.file.originalname,
        contentType: req.file.mimetype || 'application/octet-stream',
        buffer: req.file.buffer,
        uploadedBy: req.authUser!.email,
      });

      res.status(201).json(stored);
    }
  );

  app.get('/api/orgs/:orgId/storage/download', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const bucket = String(req.query.bucket || '');
    const key = String(req.query.key || '');
    const [meta] = await db
      .select()
      .from(storageObjects)
      .where(
        and(
          eq(storageObjects.orgId, orgId),
          eq(storageObjects.bucket, bucket),
          eq(storageObjects.objectKey, key)
        )
      );
    if (!meta) return res.status(404).json({ error: 'Storage object not found' });

    const buf = await rustfs.getObjectBuffer(bucket, key);
    if (!buf) return res.status(404).json({ error: 'Object payload missing' });

    res.setHeader('Content-Type', meta.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${meta.filename.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    res.send(buf);
  });

  app.delete('/api/orgs/:orgId/storage/object', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });

    const bucket = String(req.query.bucket || '');
    const key = String(req.query.key || '');
    await rustfs.deleteObject(orgId, bucket, key);
    res.json({ deleted: true });
  });

  // ---------------- NOTIFICATIONS ----------------
  app.get('/api/orgs/:orgId/notifications', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.orgId, orgId))
      .orderBy(desc(notifications.createdAt))
      .limit(40);
    res.json(rows);
  });

  app.post('/api/orgs/:orgId/notifications/read-all', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    await db.update(notifications).set({ isRead: true }).where(eq(notifications.orgId, orgId));
    res.json({ ok: true });
  });

  app.patch('/api/orgs/:orgId/notifications/:notifId/read', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const notifId = Number(req.params.notifId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, notifId), eq(notifications.orgId, orgId)));
    res.json({ ok: true });
  });

  // ---------------- DEVICE SIMULATOR CONTROL ----------------
  app.get('/api/orgs/:orgId/simulator/status', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role) return res.status(403).json({ error: 'Forbidden' });
    res.json(simulatorManager.getStatus(orgId));
  });

  app.post('/api/orgs/:orgId/simulator/start', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });
    try {
      const status = await simulatorManager.start(orgId, serverPort);
      res.json(status);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/orgs/:orgId/simulator/stop', requireUserAuth, async (req: UserAuthRequest, res) => {
    const orgId = Number(req.params.orgId);
    const role = await verifyOrgMembership(req.authUser!.userId, orgId);
    if (!role || role === 'viewer') return res.status(403).json({ error: 'Forbidden' });
    res.json(simulatorManager.stop(orgId));
  });

  // ---------------- DEVICE-ONLY TELEMETRY & BIDIRECTIONAL REST API ----------------
  // Strictly isolated via requireDeviceAuth (X-Device-Token: edg_dev_...)
  app.post('/api/telemetry/ingest', requireDeviceAuth, async (req: DeviceAuthRequest, res) => {
    const schema = z.object({
      cpuPercent: z.number().min(0).max(100),
      memoryUsedMb: z.number().min(0),
      storageUsedMb: z.number().min(0).optional(),
      temperatureC: z.number().min(-40).max(150),
      gpuPercent: z.number().min(0).max(100),
      inferenceFps: z.number().min(0).max(500),
      networkLatencyMs: z.number().min(0).max(10000),
      uptimeSeconds: z.number().int().min(0).optional(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      speedKmh: z.number().min(0).max(500).optional(),
      headingDeg: z.number().min(0).max(360).optional(),
      locationLabel: z.string().max(120).optional(),
      services: z
        .array(
          z.object({
            name: z.string(),
            status: z.string(),
            cpuPercent: z.number(),
            memoryMb: z.number(),
          })
        )
        .optional(),
      extra: z.record(z.string(), z.unknown()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid telemetry payload' });

    const result = await processTelemetryIngest(req.authDevice!, {
      protocol: 'http',
      ...parsed.data,
    });
    res.json({ ok: true, recordedAt: result.record.recordedAt });
  });

  app.post('/api/telemetry/media', requireDeviceAuth, async (req: DeviceAuthRequest, res) => {
    const schema = z.object({
      streamChannel: z.string().max(32).default('cam-0'),
      contentType: z.string().max(64).default('image/svg+xml'),
      imageBase64: z.string().min(8),
      width: z.number().int().optional(),
      height: z.number().int().optional(),
      fps: z.number().optional(),
      detections: z
        .array(
          z.object({
            label: z.string(),
            confidence: z.number(),
            x: z.number(),
            y: z.number(),
            w: z.number(),
            h: z.number(),
          })
        )
        .optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid media payload' });

    const buffer = Buffer.from(parsed.data.imageBase64, 'base64');
    const frame = await processMediaIngest({
      device: req.authDevice!,
      streamChannel: parsed.data.streamChannel,
      contentType: parsed.data.contentType,
      buffer,
      width: parsed.data.width,
      height: parsed.data.height,
      fps: parsed.data.fps,
      detections: parsed.data.detections,
    });

    res.status(201).json({ ok: true, frameId: frame.id, rustfsKey: frame.rustfsKey });
  });

  app.post('/api/telemetry/logs', requireDeviceAuth, async (req: DeviceAuthRequest, res) => {
    const schema = z.object({
      serviceName: z.string().max(64).default('edge-agent'),
      level: z.enum(['INFO', 'WARN', 'ERROR', 'DEBUG']).default('INFO'),
      message: z.string().min(1).max(2000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid log payload' });

    const log = await processLogIngest({
      device: req.authDevice!,
      ...parsed.data,
    });
    res.status(201).json({ ok: true, logId: log.id });
  });

  app.get('/api/telemetry/commands/poll', requireDeviceAuth, async (req: DeviceAuthRequest, res) => {
    const pending = await db
      .select()
      .from(deviceCommands)
      .where(
        and(
          eq(deviceCommands.deviceId, req.authDevice!.id),
          eq(deviceCommands.status, 'dispatched')
        )
      );
    res.json({ commands: pending });
  });

  app.post('/api/telemetry/commands/:commandId/ack', requireDeviceAuth, async (req: DeviceAuthRequest, res) => {
    const commandId = Number(req.params.commandId);
    const schema = z.object({
      status: z.enum(['acked', 'failed']),
      resultMessage: z.string().max(500).default('Completed'),
      newRelease: z.string().max(64).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid ack payload' });

    const cmd = await processCommandAck({
      device: req.authDevice!,
      commandId,
      ...parsed.data,
    });
    res.json({ ok: true, command: cmd });
  });

  app.get('/api/telemetry/env', requireDeviceAuth, async (req: DeviceAuthRequest, res) => {
    const dev = req.authDevice!;
    const profileVars = await db
      .select()
      .from(envVariables)
      .where(
        and(
          eq(envVariables.profileId, dev.profileId),
          isNull(envVariables.deviceId)
        )
      );
    const deviceVars = await db
      .select()
      .from(envVariables)
      .where(eq(envVariables.deviceId, dev.id));

    const merged = new Map<string, string>();
    for (const v of [...profileVars, ...deviceVars]) {
      merged.set(v.key, v.isSecret ? decryptSecretValue(v.valueEncrypted) : v.valueEncrypted);
    }
    res.json({ env: Object.fromEntries(merged.entries()) });
  });
}
