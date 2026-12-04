import mqtt, { type MqttClient } from 'mqtt';
import { db } from '../db/index.ts';
import { devices, deviceProfiles, organizations } from '../db/schema.ts';
import { eq } from 'drizzle-orm';
import { generateDeviceApiToken } from '../lib/crypto.ts';

interface SimDeviceContext {
  deviceId: number;
  uuid: string;
  name: string;
  orgId: number;
  orgSlug: string;
  profileSlug: string;
  token: string;
  protocol: 'mqtt' | 'http';
  lat: number;
  lng: number;
  heading: number;
  frameCounter: number;
  mqttClient?: MqttClient;
}

class DeviceSimulatorManager {
  private runningOrgs = new Map<
    number,
    {
      timer: NodeJS.Timeout;
      contexts: SimDeviceContext[];
      startedAt: string;
      packetsSent: number;
    }
  >();

  getStatus(orgId: number) {
    const entry = this.runningOrgs.get(orgId);
    if (!entry) {
      return { running: false, deviceCount: 0, packetsSent: 0, startedAt: null };
    }
    return {
      running: true,
      deviceCount: entry.contexts.length,
      packetsSent: entry.packetsSent,
      startedAt: entry.startedAt,
      protocols: entry.contexts.map((c) => ({
        uuid: c.uuid,
        name: c.name,
        protocol: c.protocol,
      })),
    };
  }

  private buildTelemetryFrameSvg(ctx: SimDeviceContext, fps: number): { svg: string; detections: Array<{ label: string; confidence: number; x: number; y: number; w: number; h: number }> } {
    ctx.frameCounter += 1;
    const t = ctx.frameCounter;
    const px = 90 + Math.round(Math.sin(t * 0.45) * 65);
    const py = 90 + Math.round(Math.cos(t * 0.3) * 20);
    const fx = 340 + Math.round(Math.cos(t * 0.35) * 55);
    const fy = 140 + Math.round(Math.sin(t * 0.25) * 18);

    const detections = [
      { label: 'person', confidence: 0.96, x: px, y: py, w: 120, h: 170 },
      { label: 'agv_forklift', confidence: 0.93, x: fx, y: fy, w: 175, h: 115 },
    ];

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1322"/>
      <stop offset="100%" stop-color="#17253b"/>
    </linearGradient>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(148,163,184,0.12)" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="640" height="360" fill="url(#bg)"/>
  <rect width="640" height="360" fill="url(#grid)"/>
  <line x1="0" y1="295" x2="640" y2="295" stroke="rgba(56,189,248,0.22)" stroke-width="1.5"/>
  <rect x="${px}" y="${py}" width="120" height="170" fill="rgba(0,174,239,0.10)" stroke="#00AEEF" stroke-width="2"/>
  <rect x="${px}" y="${py - 20}" width="108" height="20" fill="#00AEEF"/>
  <text x="${px + 6}" y="${py - 6}" fill="#ffffff" font-family="monospace" font-size="11" font-weight="bold">person 0.96</text>
  <rect x="${fx}" y="${fy}" width="175" height="115" fill="rgba(34,197,94,0.10)" stroke="#22C55E" stroke-width="2"/>
  <rect x="${fx}" y="${fy - 20}" width="136" height="20" fill="#22C55E"/>
  <text x="${fx + 6}" y="${fy - 6}" fill="#ffffff" font-family="monospace" font-size="11" font-weight="bold">agv_forklift 0.93</text>
  <text x="18" y="28" fill="#f8fafc" font-family="monospace" font-size="12" font-weight="bold">${ctx.name} · ${ctx.protocol.toUpperCase()} STREAM · YOLOv8-TRT</text>
  <text x="18" y="344" fill="#94a3b8" font-family="monospace" font-size="11">${ctx.lat.toFixed(4)}, ${ctx.lng.toFixed(4)} · FRAME #${t} · ${fps.toFixed(1)} FPS</text>
</svg>`;
    return { svg, detections };
  }

  async start(orgId: number, port: number) {
    if (this.runningOrgs.has(orgId)) {
      return this.getStatus(orgId);
    }

    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
    if (!org) throw new Error('Organization not found');

    const profiles = await db.select().from(deviceProfiles).where(eq(deviceProfiles.orgId, orgId));
    const orgDevices = await db.select().from(devices).where(eq(devices.orgId, orgId));
    if (orgDevices.length === 0) {
      throw new Error('No devices in organization to simulate');
    }

    const baseUrl = `http://127.0.0.1:${port}`;
    const contexts: SimDeviceContext[] = [];

    for (let i = 0; i < orgDevices.length; i++) {
      const dev = orgDevices[i];
      const profile = profiles.find((p) => p.id === dev.profileId);
      const tokenPair = generateDeviceApiToken();
      await db
        .update(devices)
        .set({
          apiTokenHash: tokenPair.hash,
          apiTokenPrefix: tokenPair.prefix,
        })
        .where(eq(devices.id, dev.id));

      const protocol: 'mqtt' | 'http' = i % 2 === 0 ? 'mqtt' : 'http';
      const ctx: SimDeviceContext = {
        deviceId: dev.id,
        uuid: dev.uuid,
        name: dev.name,
        orgId: org.id,
        orgSlug: org.slug,
        profileSlug: profile?.name.toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'default',
        token: tokenPair.token,
        protocol,
        lat: dev.latitude ?? -6.2088,
        lng: dev.longitude ?? 106.8456,
        heading: (i * 57) % 360,
        frameCounter: 0,
      };

      if (protocol === 'mqtt') {
        const client = mqtt.connect(`ws://127.0.0.1:${port}/mqtt`, {
          clientId: `sim-${dev.uuid.slice(0, 8)}-${Date.now()}`,
          username: `device:${dev.uuid}`,
          password: tokenPair.token,
          reconnectPeriod: 3000,
        });

        const cmdTopic = `org/${ctx.orgSlug}/profile/${ctx.profileSlug}/device/${ctx.uuid}/cmd`;
        const ackTopic = `org/${ctx.orgSlug}/profile/${ctx.profileSlug}/device/${ctx.uuid}/cmd/ack`;

        client.on('connect', () => {
          client.subscribe(cmdTopic, { qos: 1 });
        });

        client.on('message', (_topic, payload) => {
          try {
            const cmd = JSON.parse(payload.toString('utf8'));
            setTimeout(() => {
              client.publish(
                ackTopic,
                JSON.stringify({
                  commandId: cmd.commandId,
                  status: 'acked',
                  resultMessage: `MQTT agent executed ${cmd.commandType} cleanly`,
                  newRelease: cmd.payload?.version,
                }),
                { qos: 1 }
              );
            }, 900);
          } catch {
            // ignore
          }
        });

        ctx.mqttClient = client;
      }

      contexts.push(ctx);
    }

    const state = {
      timer: setInterval(() => {}, 10000),
      contexts,
      startedAt: new Date().toISOString(),
      packetsSent: 0,
    };
    clearInterval(state.timer);

    let tick = 0;
    const runTick = async () => {
      tick += 1;
      for (const ctx of contexts) {
        // Gentle realistic GIS waypoint drift
        ctx.heading = (ctx.heading + (Math.random() * 14 - 7) + 360) % 360;
        const rad = (ctx.heading * Math.PI) / 180;
        ctx.lat += Math.cos(rad) * 0.00045;
        ctx.lng += Math.sin(rad) * 0.00045;

        const cpu = Number((26 + Math.sin(tick * 0.4 + ctx.deviceId) * 18 + Math.random() * 8).toFixed(1));
        const gpu = Number((44 + Math.cos(tick * 0.35 + ctx.deviceId) * 22 + Math.random() * 6).toFixed(1));
        const temp = Number((43 + cpu * 0.28 + Math.random() * 2.5).toFixed(1));
        const fps = Number((24 + Math.sin(tick * 0.3) * 4.5).toFixed(1));
        const latency = Number((8 + Math.random() * 16).toFixed(1));
        const memUsed = Math.round(2200 + cpu * 45);
        const speedKmh = Number((12 + Math.abs(Math.sin(tick * 0.2)) * 18).toFixed(1));

        const telemetryPayload = {
          cpuPercent: cpu,
          memoryUsedMb: memUsed,
          temperatureC: temp,
          gpuPercent: gpu,
          inferenceFps: fps,
          networkLatencyMs: latency,
          latitude: Number(ctx.lat.toFixed(6)),
          longitude: Number(ctx.lng.toFixed(6)),
          speedKmh,
          headingDeg: Math.round(ctx.heading),
          services: [
            { name: 'yolov8-inference', status: 'Running', cpuPercent: Number((cpu * 0.55).toFixed(1)), memoryMb: 1840 },
            { name: 'rtsp-streamer', status: 'Running', cpuPercent: Number((cpu * 0.25).toFixed(1)), memoryMb: 512 },
            { name: 'mqtt-telemetry-agent', status: 'Running', cpuPercent: 3.1, memoryMb: 96 },
          ],
        };

        if (ctx.protocol === 'mqtt' && ctx.mqttClient?.connected) {
          const prefix = `org/${ctx.orgSlug}/profile/${ctx.profileSlug}/device/${ctx.uuid}`;
          ctx.mqttClient.publish(`${prefix}/telemetry`, JSON.stringify(telemetryPayload), { qos: 1 });
          if (tick % 3 === 0) {
            const { svg, detections } = this.buildTelemetryFrameSvg(ctx, fps);
            ctx.mqttClient.publish(
              `${prefix}/media`,
              JSON.stringify({
                streamChannel: 'cam-0',
                contentType: 'image/svg+xml',
                imageBase64: Buffer.from(svg, 'utf8').toString('base64'),
                width: 640,
                height: 360,
                fps,
                detections,
              }),
              { qos: 0 }
            );
          }
          if (tick % 4 === 0) {
            ctx.mqttClient.publish(
              `${prefix}/logs`,
              JSON.stringify({
                serviceName: 'yolov8-inference',
                level: 'INFO',
                message: `Inference batch #${tick} complete · ${fps} FPS · GPU ${gpu}% · Temp ${temp}°C`,
              }),
              { qos: 0 }
            );
          }
          state.packetsSent += 1;
        } else {
          // Real HTTP REST API telemetry ingestion
          try {
            await fetch(`${baseUrl}/api/telemetry/ingest`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Device-Token': ctx.token,
              },
              body: JSON.stringify(telemetryPayload),
            });
            state.packetsSent += 1;

            if (tick % 3 === 0) {
              const { svg, detections } = this.buildTelemetryFrameSvg(ctx, fps);
              await fetch(`${baseUrl}/api/telemetry/media`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Device-Token': ctx.token,
                },
                body: JSON.stringify({
                  streamChannel: 'cam-0',
                  contentType: 'image/svg+xml',
                  imageBase64: Buffer.from(svg, 'utf8').toString('base64'),
                  width: 640,
                  height: 360,
                  fps,
                  detections,
                }),
              });
            }

            if (tick % 4 === 0) {
              await fetch(`${baseUrl}/api/telemetry/logs`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Device-Token': ctx.token,
                },
                body: JSON.stringify({
                  serviceName: 'mqtt-telemetry-agent',
                  level: 'INFO',
                  message: `HTTP telemetry sync #${tick} ok · RTT ${latency}ms`,
                }),
              });
            }

            // Poll pending bidirectional commands over HTTP REST
            const pollRes = await fetch(`${baseUrl}/api/telemetry/commands/poll`, {
              headers: { 'X-Device-Token': ctx.token },
            });
            if (pollRes.ok) {
              const pollData = (await pollRes.json()) as { commands?: Array<{ id: number; commandType: string; payloadJson?: { version?: string } }> };
              for (const cmd of pollData.commands || []) {
                await fetch(`${baseUrl}/api/telemetry/commands/${cmd.id}/ack`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'X-Device-Token': ctx.token,
                  },
                  body: JSON.stringify({
                    status: 'acked',
                    resultMessage: `HTTP agent executed ${cmd.commandType}`,
                    newRelease: cmd.payloadJson?.version,
                  }),
                });
              }
            }
          } catch {
            // ignore transient poll errors on shutdown
          }
        }
      }
    };

    state.timer = setInterval(runTick, 2500);
    this.runningOrgs.set(orgId, state);
    // Fire first telemetry burst immediately
    void runTick();

    return this.getStatus(orgId);
  }

  stop(orgId: number) {
    const entry = this.runningOrgs.get(orgId);
    if (!entry) return this.getStatus(orgId);
    clearInterval(entry.timer);
    for (const ctx of entry.contexts) {
      if (ctx.mqttClient) {
        ctx.mqttClient.end(true);
      }
    }
    this.runningOrgs.delete(orgId);
    return this.getStatus(orgId);
  }
}

export const simulatorManager = new DeviceSimulatorManager();
