import { db } from '../db/index.ts';
import {
  devices,
  telemetryRecords,
  deviceLogs,
  mediaFrames,
  notifications,
  deviceCommands,
  deviceServices,
  type DetectionBox,
} from '../db/schema.ts';
import { eq } from 'drizzle-orm';
import { rustfs } from '../storage/rustfs.ts';
import { broadcastToOrg } from './realtime.ts';

export interface TelemetryIngestInput {
  protocol: 'mqtt' | 'http';
  cpuPercent: number;
  memoryUsedMb: number;
  storageUsedMb?: number;
  temperatureC: number;
  gpuPercent: number;
  inferenceFps: number;
  networkLatencyMs: number;
  uptimeSeconds?: number;
  latitude?: number;
  longitude?: number;
  altitudeM?: number;
  speedKmh?: number;
  headingDeg?: number;
  locationLabel?: string;
  localIp?: string;
  services?: Array<{ name: string; status: string; cpuPercent: number; memoryMb: number }>;
  extra?: Record<string, unknown>;
}

export async function processTelemetryIngest(
  device: typeof devices.$inferSelect,
  input: TelemetryIngestInput
) {
  const now = new Date();
  const wasOffline = device.status !== 'online';

  const [updatedDevice] = await db
    .update(devices)
    .set({
      status: device.status === 'updating' ? 'updating' : 'online',
      heartbeatOk: true,
      cloudlinkOk: true,
      cpuPercent: input.cpuPercent,
      memoryUsedMb: input.memoryUsedMb,
      storageUsedMb: input.storageUsedMb ?? device.storageUsedMb,
      temperatureC: input.temperatureC,
      gpuPercent: input.gpuPercent,
      inferenceFps: input.inferenceFps,
      networkLatencyMs: input.networkLatencyMs,
      uptimeSeconds: input.uptimeSeconds ?? device.uptimeSeconds + 2,
      latitude: input.latitude ?? device.latitude,
      longitude: input.longitude ?? device.longitude,
      altitudeM: input.altitudeM ?? device.altitudeM,
      speedKmh: input.speedKmh ?? device.speedKmh,
      headingDeg: input.headingDeg ?? device.headingDeg,
      locationLabel: input.locationLabel ?? device.locationLabel,
      localIp: input.localIp ?? device.localIp,
      lastSeenAt: now,
    })
    .where(eq(devices.id, device.id))
    .returning();

  const [record] = await db
    .insert(telemetryRecords)
    .values({
      orgId: device.orgId,
      profileId: device.profileId,
      deviceId: device.id,
      protocol: input.protocol,
      cpuPercent: input.cpuPercent,
      memoryUsedMb: input.memoryUsedMb,
      temperatureC: input.temperatureC,
      gpuPercent: input.gpuPercent,
      inferenceFps: input.inferenceFps,
      networkLatencyMs: input.networkLatencyMs,
      latitude: input.latitude ?? device.latitude,
      longitude: input.longitude ?? device.longitude,
      payloadJson: input.extra ?? {},
      recordedAt: now,
    })
    .returning();

  if (input.services && input.services.length > 0) {
    const existingServices = await db
      .select()
      .from(deviceServices)
      .where(eq(deviceServices.deviceId, device.id));

    for (const svc of input.services) {
      const match = existingServices.find((e) => e.serviceName === svc.name);
      if (match) {
        await db
          .update(deviceServices)
          .set({
            status: svc.status,
            cpuPercent: svc.cpuPercent,
            memoryMb: svc.memoryMb,
            updatedAt: now,
          })
          .where(eq(deviceServices.id, match.id));
      }
    }
  }

  // Broadcast live telemetry + GIS location update over WebSocket
  broadcastToOrg(device.orgId, {
    type: 'telemetry:update',
    deviceId: device.id,
    deviceUuid: device.uuid,
    profileId: device.profileId,
    device: {
      id: updatedDevice.id,
      uuid: updatedDevice.uuid,
      name: updatedDevice.name,
      status: updatedDevice.status,
      heartbeatOk: updatedDevice.heartbeatOk,
      cloudlinkOk: updatedDevice.cloudlinkOk,
      cpuPercent: updatedDevice.cpuPercent,
      memoryUsedMb: updatedDevice.memoryUsedMb,
      memoryTotalMb: updatedDevice.memoryTotalMb,
      storageUsedMb: updatedDevice.storageUsedMb,
      storageTotalMb: updatedDevice.storageTotalMb,
      temperatureC: updatedDevice.temperatureC,
      gpuPercent: updatedDevice.gpuPercent,
      inferenceFps: updatedDevice.inferenceFps,
      networkLatencyMs: updatedDevice.networkLatencyMs,
      latitude: updatedDevice.latitude,
      longitude: updatedDevice.longitude,
      speedKmh: updatedDevice.speedKmh,
      headingDeg: updatedDevice.headingDeg,
      locationLabel: updatedDevice.locationLabel,
      uptimeSeconds: updatedDevice.uptimeSeconds,
      lastSeenAt: updatedDevice.lastSeenAt,
    },
    record,
  });

  // Push notifications on state transitions or threshold anomalies
  if (wasOffline) {
    const [notif] = await db
      .insert(notifications)
      .values({
        orgId: device.orgId,
        deviceId: device.id,
        severity: 'success',
        title: 'Device Online',
        message: `${device.name} (${device.uuid.slice(0, 7)}) connected via ${input.protocol.toUpperCase()}.`,
        category: 'connectivity',
      })
      .returning();
    broadcastToOrg(device.orgId, { type: 'notification:new', notification: notif });
  }

  if (input.temperatureC >= 78 || input.cpuPercent >= 92) {
    const [notif] = await db
      .insert(notifications)
      .values({
        orgId: device.orgId,
        deviceId: device.id,
        severity: 'critical',
        title: 'Thermal / Compute Threshold Exceeded',
        message: `${device.name} reported ${input.temperatureC.toFixed(1)}°C / ${input.cpuPercent.toFixed(1)}% CPU via ${input.protocol.toUpperCase()}.`,
        category: 'telemetry',
      })
      .returning();
    broadcastToOrg(device.orgId, { type: 'notification:new', notification: notif });
  }

  return { updatedDevice, record };
}

export async function processMediaIngest(params: {
  device: typeof devices.$inferSelect;
  streamChannel: string;
  contentType: string;
  buffer: Buffer;
  width?: number;
  height?: number;
  fps?: number;
  detections?: DetectionBox[];
}) {
  const ext = params.contentType.includes('svg')
    ? 'svg'
    : params.contentType.includes('png')
      ? 'png'
      : 'jpg';
  const key = `${params.device.uuid}/${params.streamChannel}/frame-${Date.now()}.${ext}`;

  await rustfs.putObject({
    orgId: params.device.orgId,
    bucket: 'device-snapshots',
    objectKey: key,
    filename: `frame-${Date.now()}.${ext}`,
    contentType: params.contentType,
    buffer: params.buffer,
    uploadedBy: `device:${params.device.uuid}`,
  });

  const [frame] = await db
    .insert(mediaFrames)
    .values({
      orgId: params.device.orgId,
      profileId: params.device.profileId,
      deviceId: params.device.id,
      streamChannel: params.streamChannel,
      rustfsBucket: 'device-snapshots',
      rustfsKey: key,
      contentType: params.contentType,
      sizeBytes: params.buffer.length,
      width: params.width ?? 640,
      height: params.height ?? 360,
      fps: params.fps ?? 24,
      detectionsJson: params.detections ?? [],
    })
    .returning();

  broadcastToOrg(params.device.orgId, {
    type: 'media:frame',
    deviceId: params.device.id,
    deviceUuid: params.device.uuid,
    frame: {
      ...frame,
      dataUrl: `data:${params.contentType};base64,${params.buffer.toString('base64')}`,
    },
  });

  return frame;
}

export async function processLogIngest(params: {
  device: typeof devices.$inferSelect;
  serviceName: string;
  level: string;
  message: string;
}) {
  const [log] = await db
    .insert(deviceLogs)
    .values({
      orgId: params.device.orgId,
      deviceId: params.device.id,
      serviceName: params.serviceName,
      level: params.level,
      message: params.message,
    })
    .returning();

  broadcastToOrg(params.device.orgId, {
    type: 'log:entry',
    deviceId: params.device.id,
    log,
  });

  return log;
}

export async function processCommandAck(params: {
  device: typeof devices.$inferSelect;
  commandId: number;
  status: 'acked' | 'failed';
  resultMessage: string;
  newRelease?: string;
}) {
  const [cmd] = await db
    .update(deviceCommands)
    .set({
      status: params.status,
      resultMessage: params.resultMessage,
      ackedAt: new Date(),
    })
    .where(eq(deviceCommands.id, params.commandId))
    .returning();

  if (cmd && cmd.commandType === 'ota_deploy' && params.status === 'acked') {
    await db
      .update(devices)
      .set({
        status: 'online',
        currentRelease: params.newRelease || undefined,
      })
      .where(eq(devices.id, params.device.id));

    const [notif] = await db
      .insert(notifications)
      .values({
        orgId: params.device.orgId,
        deviceId: params.device.id,
        severity: 'success',
        title: 'OTA Rollout Completed',
        message: `${params.device.name} applied ${params.newRelease || 'target release'}: ${params.resultMessage}`,
        category: 'ota',
      })
      .returning();
    broadcastToOrg(params.device.orgId, { type: 'notification:new', notification: notif });
  }

  broadcastToOrg(params.device.orgId, {
    type: 'command:ack',
    deviceId: params.device.id,
    command: cmd,
  });

  return cmd;
}
