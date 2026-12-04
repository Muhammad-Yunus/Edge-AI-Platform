import { db } from './index.ts';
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
  notifications,
  mediaFrames,
} from './schema/index.ts';
import {
  hashPassword,
  generateDeviceApiToken,
  encryptSecretValue,
} from '../lib/crypto.ts';
import { rustfs } from '../storage/rustfs.ts';
import { eq } from 'drizzle-orm';

function generateSampleSvgFrame(deviceName: string, label: string, count: number): Buffer {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(148,163,184,0.12)" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="640" height="360" fill="url(#bg)"/>
  <rect width="640" height="360" fill="url(#grid)"/>
  <rect x="110" y="95" width="145" height="190" fill="rgba(0,174,239,0.08)" stroke="#00AEEF" stroke-width="2"/>
  <rect x="110" y="75" width="120" height="20" fill="#00AEEF"/>
  <text x="116" y="89" fill="#ffffff" font-family="monospace" font-size="11" font-weight="bold">person 0.96</text>
  <rect x="360" y="135" width="190" height="125" fill="rgba(34,197,94,0.08)" stroke="#22C55E" stroke-width="2"/>
  <rect x="360" y="115" width="128" height="20" fill="#22C55E"/>
  <text x="366" y="129" fill="#ffffff" font-family="monospace" font-size="11" font-weight="bold">forklift 0.92</text>
  <text x="20" y="32" fill="#e2e8f0" font-family="monospace" font-size="13" font-weight="bold">${deviceName} · CAM-0 [YOLOv8-TensorRT]</text>
  <text x="20" y="340" fill="#94a3b8" font-family="monospace" font-size="11">${label} · FRAME #${count} · 640x360 @ 28.4 FPS</text>
</svg>`;
  return Buffer.from(svg, 'utf8');
}

export async function seedInitialData(): Promise<void> {
  const [operator] = await db
    .insert(users)
    .values({
      email: 'operator@edgeai.io',
      name: 'Joel Williams',
      passwordHash: hashPassword('edgeai-demo'),
      role: 'admin',
      avatarColor: '#00AEEF',
    })
    .returning();

  const [org1] = await db
    .insert(organizations)
    .values({
      name: 'Acme Robotics Corp',
      slug: 'acme-corp',
      description: 'Global Vision AI & Autonomous Edge Fleet Operations',
      ownerId: operator.id,
    })
    .returning();

  const [org2] = await db
    .insert(organizations)
    .values({
      name: 'Nusantara Logistics Grid',
      slug: 'nusantara-grid',
      description: 'Southeast Asia Smart Port & Telemetry Gateways',
      ownerId: operator.id,
    })
    .returning();

  await db.insert(organizationMembers).values([
    { orgId: org1.id, userId: operator.id, role: 'owner' },
    { orgId: org2.id, userId: operator.id, role: 'owner' },
  ]);

  const [visionProfile] = await db
    .insert(deviceProfiles)
    .values({
      orgId: org1.id,
      name: 'Production-Vision',
      slug: 'acme-corp/production-vision',
      defaultDeviceType: 'nvidia-agx-orin',
      architecture: 'aarch64',
      profileType: 'Production',
      releasePolicy: 'track_latest',
      targetReleaseVersion: 'v14.1.92+rev1',
      mqttTopicPrefix: 'org/acme-corp/profile/production-vision',
    })
    .returning();

  const [gatewayProfile] = await db
    .insert(deviceProfiles)
    .values({
      orgId: org1.id,
      name: 'ODYSSEY-Gateways',
      slug: 'acme-corp/odyssey-gateways',
      defaultDeviceType: 'seeed-odyssey-x86',
      architecture: 'amd64',
      profileType: 'Starter',
      releasePolicy: 'track_latest',
      targetReleaseVersion: 'v3.2.0-mqtt',
      mqttTopicPrefix: 'org/acme-corp/profile/odyssey-gateways',
    })
    .returning();

  const [portProfile] = await db
    .insert(deviceProfiles)
    .values({
      orgId: org2.id,
      name: 'Port-RPi5-Sensors',
      slug: 'nusantara-grid/port-rpi5-sensors',
      defaultDeviceType: 'raspberry-pi-5',
      architecture: 'aarch64',
      profileType: 'Production',
      releasePolicy: 'track_latest',
      targetReleaseVersion: 'v2.1.0-port',
      mqttTopicPrefix: 'org/nusantara-grid/profile/port-rpi5-sensors',
    })
    .returning();

  const otaPayload = Buffer.from(
    JSON.stringify({
      manifestVersion: '2.0',
      release: 'v14.1.92+rev1',
      architecture: 'aarch64',
      services: ['yolov8-inference', 'rtsp-streamer', 'mqtt-telemetry-agent', 'ota-supervisor'],
      checksumAlgo: 'sha256',
    }),
    'utf8'
  );
  const otaObj = await rustfs.putObject({
    orgId: org1.id,
    bucket: 'ota-releases',
    objectKey: 'acme-corp/production-vision/v14.1.92-rev1-bundle.json',
    filename: 'v14.1.92-rev1-bundle.json',
    contentType: 'application/json',
    buffer: otaPayload,
    uploadedBy: operator.email,
  });

  await db.insert(releases).values([
    {
      orgId: org1.id,
      profileId: visionProfile.id,
      version: 'v14.1.92+rev1',
      commitHash: 'adda5f6',
      releaseType: 'app_container',
      status: 'ready',
      servicesJson: [
        { name: 'yolov8-inference', image: 'registry.edgeai.io/vision/yolov8-trt:14.1.92', ports: '8554:8554', memoryLimitMb: 4096 },
        { name: 'rtsp-streamer', image: 'registry.edgeai.io/media/rtsp-rustfs:4.2.0', ports: '8080:8080', memoryLimitMb: 1024 },
        { name: 'mqtt-telemetry-agent', image: 'registry.edgeai.io/core/mqtt-agent:2.9.1', memoryLimitMb: 256 },
        { name: 'ota-supervisor', image: 'registry.edgeai.io/core/supervisor:14.8.2', memoryLimitMb: 256 },
      ],
      artifactKey: otaObj.objectKey,
      artifactSha256: otaObj.etagSha256,
      artifactSizeBytes: otaObj.sizeBytes,
      releaseNotes: 'TensorRT FP16 pipeline optimization + RustFS chunked media upload',
      createdBy: operator.id,
    },
    {
      orgId: org1.id,
      profileId: visionProfile.id,
      version: 'v14.1.54',
      commitHash: '7c91e04',
      releaseType: 'ota_os',
      status: 'archived',
      servicesJson: [
        { name: 'yolov8-inference', image: 'registry.edgeai.io/vision/yolov8-trt:14.1.54', memoryLimitMb: 4096 },
        { name: 'mqtt-telemetry-agent', image: 'registry.edgeai.io/core/mqtt-agent:2.8.0', memoryLimitMb: 256 },
      ],
      releaseNotes: 'Baseline EdgeOS 6.0.43 security patch',
      createdBy: operator.id,
    },
    {
      orgId: org1.id,
      profileId: gatewayProfile.id,
      version: 'v3.2.0-mqtt',
      commitHash: '3b89c12',
      releaseType: 'app_container',
      status: 'ready',
      servicesJson: [
        { name: 'modbus-mqtt-bridge', image: 'registry.edgeai.io/iot/modbus-bridge:3.2.0', memoryLimitMb: 512 },
        { name: 'edge-buffer', image: 'registry.edgeai.io/core/sqlite-wal:1.8.0', memoryLimitMb: 256 },
      ],
      releaseNotes: 'Industrial Modbus-TCP to MQTT v5 bridge',
      createdBy: operator.id,
    },
    {
      orgId: org2.id,
      profileId: portProfile.id,
      version: 'v2.1.0-port',
      commitHash: 'f821a09',
      releaseType: 'app_container',
      status: 'ready',
      servicesJson: [
        { name: 'container-ocr', image: 'registry.edgeai.io/vision/port-ocr:2.1.0', memoryLimitMb: 2048 },
        { name: 'gps-tracker', image: 'registry.edgeai.io/iot/gnss-daemon:1.4.2', memoryLimitMb: 128 },
      ],
      releaseNotes: 'Container crane OCR & GNSS RTK telemetry',
      createdBy: operator.id,
    },
  ]);

  const seedDevicesSpec = [
    {
      orgId: org1.id,
      profileId: visionProfile.id,
      uuid: '9c674c9a8410f3c8',
      name: 'twilight-antelope',
      deviceType: 'nvidia-agx-orin',
      osVersion: 'EdgeOS 6.0.43',
      osVariant: 'Production',
      supervisorVersion: '14.8.2',
      status: 'online',
      heartbeatOk: true,
      cloudlinkOk: true,
      localIp: '192.168.1.218',
      publicIp: '112.134.171.77',
      macAddress: '34:1A:4C:00:00:F0',
      currentRelease: 'v14.1.92+rev1',
      targetRelease: 'v14.1.92+rev1',
      releasePolicy: 'PINNED',
      latitude: 35.6762,
      longitude: 139.6503,
      speedKmh: 0,
      locationLabel: 'Tokyo Robotics Bay A1',
      cpuPercent: 34.2,
      memoryUsedMb: 3420,
      memoryTotalMb: 32768,
      storageUsedMb: 14200,
      storageTotalMb: 65536,
      temperatureC: 46.5,
      gpuPercent: 68.4,
      inferenceFps: 29.8,
      networkLatencyMs: 14.2,
      uptimeSeconds: 184320,
      tagsJson: ['tokyo-dc', 'vision-v8', 'tensorrt'],
    },
    {
      orgId: org1.id,
      profileId: visionProfile.id,
      uuid: 'd8ffdfc1093a44b2',
      name: 'dark-sound',
      deviceType: 'nvidia-agx-orin',
      osVersion: 'EdgeOS 6.0.21',
      osVariant: 'Production',
      supervisorVersion: '14.8.2',
      status: 'online',
      heartbeatOk: true,
      cloudlinkOk: true,
      localIp: '10.24.18.42',
      publicIp: '52.74.198.12',
      macAddress: '34:1A:4C:36:50:E5',
      currentRelease: 'v14.1.92+rev1',
      targetRelease: 'v14.1.92+rev1',
      releasePolicy: 'PINNED',
      latitude: 1.3521,
      longitude: 103.8198,
      speedKmh: 18.4,
      locationLabel: 'Singapore Tuas Autonomous Yard',
      cpuPercent: 48.9,
      memoryUsedMb: 5120,
      memoryTotalMb: 32768,
      storageUsedMb: 18400,
      storageTotalMb: 65536,
      temperatureC: 51.2,
      gpuPercent: 74.1,
      inferenceFps: 27.4,
      networkLatencyMs: 9.8,
      uptimeSeconds: 412900,
      tagsJson: ['sg-port', 'agx-orin'],
    },
    {
      orgId: org1.id,
      profileId: visionProfile.id,
      uuid: 'af439347bc22e10a',
      name: 'wild-pie',
      deviceType: 'nvidia-agx-orin',
      osVersion: 'EdgeOS 5.3.21',
      osVariant: 'Development',
      supervisorVersion: '14.2.2',
      status: 'offline',
      heartbeatOk: false,
      cloudlinkOk: false,
      localIp: '192.168.4.88',
      publicIp: '185.22.91.44',
      macAddress: '48:B0:2D:71:11:09',
      currentRelease: 'v14.1.54',
      targetRelease: 'v14.1.92+rev1',
      releasePolicy: 'DEFAULT',
      latitude: 51.5072,
      longitude: -0.1276,
      speedKmh: 0,
      locationLabel: 'London Docklands Lab',
      cpuPercent: 0,
      memoryUsedMb: 0,
      memoryTotalMb: 16384,
      storageUsedMb: 9200,
      storageTotalMb: 32768,
      temperatureC: 24.0,
      gpuPercent: 0,
      inferenceFps: 0,
      networkLatencyMs: 0,
      uptimeSeconds: 0,
      tagsJson: ['london-dev'],
    },
    {
      orgId: org1.id,
      profileId: visionProfile.id,
      uuid: 'e79a0276521d99c1',
      name: 'strange-shadow',
      deviceType: 'nvidia-agx-orin',
      osVersion: 'EdgeOS 6.0.43',
      osVariant: 'Production',
      supervisorVersion: '14.8.2',
      status: 'online',
      heartbeatOk: true,
      cloudlinkOk: true,
      localIp: '172.16.8.14',
      publicIp: '34.210.88.19',
      macAddress: '48:B0:2D:94:33:C1',
      currentRelease: 'v14.1.92+rev1',
      targetRelease: 'v14.1.92+rev1',
      releasePolicy: 'DEFAULT',
      latitude: 47.6062,
      longitude: -122.3321,
      speedKmh: 12.2,
      locationLabel: 'Seattle Fulfillment Corridor',
      cpuPercent: 28.6,
      memoryUsedMb: 2890,
      memoryTotalMb: 32768,
      storageUsedMb: 12100,
      storageTotalMb: 65536,
      temperatureC: 42.1,
      gpuPercent: 52.0,
      inferenceFps: 30.0,
      networkLatencyMs: 18.5,
      uptimeSeconds: 98400,
      tagsJson: ['seattle-hub', 'agv-fleet'],
    },
    {
      orgId: org1.id,
      profileId: gatewayProfile.id,
      uuid: '6cd4ac481a904f12',
      name: 'defiant-tundra',
      deviceType: 'seeed-odyssey-x86',
      osVersion: 'EdgeOS 2.88.15+rev2',
      osVariant: 'Development',
      supervisorVersion: '12.11.16',
      status: 'online',
      heartbeatOk: true,
      cloudlinkOk: true,
      localIp: '192.168.1.218',
      publicIp: '112.134.171.77',
      macAddress: '34:1A:4C:00:00:F0',
      currentRelease: 'v3.2.0-mqtt',
      targetRelease: 'v3.2.0-mqtt',
      releasePolicy: 'DEFAULT',
      latitude: 52.52,
      longitude: 13.405,
      speedKmh: 0,
      locationLabel: 'Berlin Telemetry Substation',
      cpuPercent: 21.4,
      memoryUsedMb: 1270,
      memoryTotalMb: 7782,
      storageUsedMb: 3840,
      storageTotalMb: 12800,
      temperatureC: 41.0,
      gpuPercent: 12.5,
      inferenceFps: 14.2,
      networkLatencyMs: 22.1,
      uptimeSeconds: 18000,
      tagsJson: ['berlin-substation', 'x86-gw'],
    },
    {
      orgId: org2.id,
      profileId: portProfile.id,
      uuid: 'bcb7eb012f88c310',
      name: 'tanjung-crane-01',
      deviceType: 'raspberry-pi-5',
      osVersion: 'EdgeOS 6.0.43',
      osVariant: 'Production',
      supervisorVersion: '14.8.2',
      status: 'online',
      heartbeatOk: true,
      cloudlinkOk: true,
      localIp: '10.88.14.21',
      publicIp: '103.47.132.89',
      macAddress: 'DC:A6:32:18:9F:44',
      currentRelease: 'v2.1.0-port',
      targetRelease: 'v2.1.0-port',
      releasePolicy: 'PINNED',
      latitude: -6.1045,
      longitude: 106.8832,
      speedKmh: 4.5,
      locationLabel: 'Tanjung Priok Terminal 3',
      cpuPercent: 41.8,
      memoryUsedMb: 2140,
      memoryTotalMb: 8192,
      storageUsedMb: 6420,
      storageTotalMb: 32768,
      temperatureC: 49.3,
      gpuPercent: 31.0,
      inferenceFps: 18.6,
      networkLatencyMs: 11.4,
      uptimeSeconds: 324100,
      tagsJson: ['jkt-port', 'crane-ocr'],
    },
  ];

  const insertedDevices = [];
  for (const spec of seedDevicesSpec) {
    const tokenInfo = generateDeviceApiToken();
    const [dev] = await db
      .insert(devices)
      .values({
        ...spec,
        apiTokenHash: tokenInfo.hash,
        apiTokenPrefix: tokenInfo.prefix,
        lastSeenAt: spec.status === 'online' ? new Date() : new Date(Date.now() - 1000 * 60 * 60 * 20),
      })
      .returning();
    insertedDevices.push(dev);

    await db.insert(deviceServices).values([
      {
        deviceId: dev.id,
        serviceName: 'yolov8-inference',
        image: 'registry.edgeai.io/vision/yolov8-trt:14.1.92',
        status: dev.status === 'online' ? 'Running' : 'Stopped',
        releaseVersion: dev.currentRelease || 'v14.1.92+rev1',
        cpuPercent: dev.status === 'online' ? Number((dev.cpuPercent * 0.55).toFixed(1)) : 0,
        memoryMb: dev.status === 'online' ? 1840 : 0,
      },
      {
        deviceId: dev.id,
        serviceName: 'rtsp-streamer',
        image: 'registry.edgeai.io/media/rtsp-rustfs:4.2.0',
        status: dev.status === 'online' ? 'Running' : 'Stopped',
        releaseVersion: dev.currentRelease || 'v14.1.92+rev1',
        cpuPercent: dev.status === 'online' ? Number((dev.cpuPercent * 0.25).toFixed(1)) : 0,
        memoryMb: dev.status === 'online' ? 512 : 0,
      },
      {
        deviceId: dev.id,
        serviceName: 'mqtt-telemetry-agent',
        image: 'registry.edgeai.io/core/mqtt-agent:2.9.1',
        status: dev.status === 'online' ? 'Running' : 'Stopped',
        releaseVersion: dev.currentRelease || 'v14.1.92+rev1',
        cpuPercent: dev.status === 'online' ? 3.2 : 0,
        memoryMb: dev.status === 'online' ? 96 : 0,
      },
    ]);

    for (let i = 11; i >= 0; i--) {
      const jitter = Math.sin(i + dev.id) * 4.5;
      await db.insert(telemetryRecords).values({
        orgId: dev.orgId,
        profileId: dev.profileId,
        deviceId: dev.id,
        protocol: i % 2 === 0 ? 'mqtt' : 'http',
        cpuPercent: Math.max(5, Number((dev.cpuPercent + jitter).toFixed(1))),
        memoryUsedMb: Math.max(256, Math.round(dev.memoryUsedMb + jitter * 40)),
        temperatureC: Math.max(25, Number((dev.temperatureC + jitter * 0.4).toFixed(1))),
        gpuPercent: Math.max(0, Number((dev.gpuPercent + jitter).toFixed(1))),
        inferenceFps: Math.max(0, Number((dev.inferenceFps + jitter * 0.2).toFixed(1))),
        networkLatencyMs: Math.max(4, Number((dev.networkLatencyMs + Math.abs(jitter)).toFixed(1))),
        latitude: dev.latitude,
        longitude: dev.longitude,
        recordedAt: new Date(Date.now() - i * 5 * 60 * 1000),
      });
    }

    await db.insert(deviceLogs).values([
      {
        orgId: dev.orgId,
        deviceId: dev.id,
        serviceName: 'ota-supervisor',
        level: 'INFO',
        message: `Supervisor v${dev.supervisorVersion} connected to Edge AI Platform control plane`,
        timestamp: new Date(Date.now() - 120000),
      },
      {
        orgId: dev.orgId,
        deviceId: dev.id,
        serviceName: 'mqtt-telemetry-agent',
        level: 'INFO',
        message: `MQTT TLS session established (${dev.uuid.slice(0, 7)}) · QoS 1 telemetry stream active`,
        timestamp: new Date(Date.now() - 60000),
      },
      {
        orgId: dev.orgId,
        deviceId: dev.id,
        serviceName: 'yolov8-inference',
        level: dev.status === 'online' ? 'INFO' : 'WARN',
        message:
          dev.status === 'online'
            ? `TensorRT engine loaded on CUDA device 0 · inference @ ${dev.inferenceFps} FPS`
            : 'Heartbeat timeout detected after 120s — awaiting device reconnect',
        timestamp: new Date(Date.now() - 15000),
      },
    ]);

    if (dev.status === 'online') {
      const svgBuf = generateSampleSvgFrame(dev.name, dev.locationLabel || 'Edge Node', 1);
      const frameKey = `${dev.uuid}/frame-initial.svg`;
      await rustfs.putObject({
        orgId: dev.orgId,
        bucket: 'device-snapshots',
        objectKey: frameKey,
        filename: 'frame-initial.svg',
        contentType: 'image/svg+xml',
        buffer: svgBuf,
        uploadedBy: `device:${dev.uuid}`,
      });
      await db.insert(mediaFrames).values({
        orgId: dev.orgId,
        profileId: dev.profileId,
        deviceId: dev.id,
        streamChannel: 'cam-0',
        rustfsBucket: 'device-snapshots',
        rustfsKey: frameKey,
        contentType: 'image/svg+xml',
        sizeBytes: svgBuf.length,
        width: 640,
        height: 360,
        fps: dev.inferenceFps,
        detectionsJson: [
          { label: 'person', confidence: 0.96, x: 110, y: 95, w: 145, h: 190 },
          { label: 'forklift', confidence: 0.92, x: 360, y: 135, w: 190, h: 125 },
        ],
      });
    }
  }

  await db.insert(envVariables).values([
    {
      orgId: org1.id,
      profileId: visionProfile.id,
      deviceId: null,
      serviceName: 'yolov8-inference',
      key: 'EDGE_MODEL_CONFIDENCE_THRESHOLD',
      valueEncrypted: '0.68',
      isSecret: false,
    },
    {
      orgId: org1.id,
      profileId: visionProfile.id,
      deviceId: null,
      serviceName: 'rtsp-streamer',
      key: 'RUSTFS_INGEST_SIGNING_SECRET',
      valueEncrypted: encryptSecretValue('rfs_live_9918a2f7e4b019c34d81'),
      isSecret: true,
    },
    {
      orgId: org1.id,
      profileId: visionProfile.id,
      deviceId: insertedDevices[0].id,
      serviceName: 'mqtt-telemetry-agent',
      key: 'TELEMETRY_INTERVAL_MS',
      valueEncrypted: '2000',
      isSecret: false,
    },
    {
      orgId: org1.id,
      profileId: gatewayProfile.id,
      deviceId: null,
      serviceName: null,
      key: 'MODBUS_TLS_PSK',
      valueEncrypted: encryptSecretValue('psk_berlin_substation_7731'),
      isSecret: true,
    },
  ]);

  await db.insert(notifications).values([
    {
      orgId: org1.id,
      deviceId: insertedDevices[2].id,
      severity: 'warning',
      title: 'Device Heartbeat Missed',
      message: 'wild-pie (af43934) stopped reporting MQTT telemetry from London Docklands Lab.',
      category: 'connectivity',
      isRead: false,
    },
    {
      orgId: org1.id,
      deviceId: insertedDevices[0].id,
      severity: 'success',
      title: 'OTA Release v14.1.92+rev1 Verified',
      message: 'twilight-antelope completed container rollout and verified RustFS artifact checksum.',
      category: 'ota',
      isRead: false,
    },
    {
      orgId: org2.id,
      deviceId: insertedDevices[5].id,
      severity: 'info',
      title: 'GIS Telemetry Stream Active',
      message: 'tanjung-crane-01 GNSS coordinates streaming over MQTT QoS 1.',
      category: 'telemetry',
      isRead: false,
    },
  ]);

  await db.select().from(organizations).where(eq(organizations.id, org1.id));
}
