/**
 * Standalone Edge AI Device Telemetry Simulator Script
 *
 * Usage:
 *   1) Simulate a downloaded device config JSON (from "Add Device -> Download configuration file"):
 *      npx tsx scripts/simulate-devices.ts --config public/assets/aistudio/edge-vpty-config_2a97174f.json
 *      (Optional: --ticks 10 to send 10 packets and exit)
 *
 *   2) Simulate an entire organization fleet (demo operator login):
 *      npm run simulate
 */
import fs from 'fs';
import path from 'path';
import mqtt from 'mqtt';

interface DeviceConfigFile {
  deviceUuid: string;
  deviceToken: string;
  mqttBrokerWs: string;
  mqttTopicPrefix: string;
  httpIngestEndpoint: string;
  networkMode?: string;
}

const BASE_URL = (process.env.EDGE_API_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const EMAIL = process.env.EDGE_OPERATOR_EMAIL || 'operator@edgeai.io';
const PASSWORD = process.env.EDGE_OPERATOR_PASSWORD || 'edgeai-demo';

function parseCliArgs() {
  const args = process.argv.slice(2);
  let configPath = process.env.EDGE_DEVICE_CONFIG || '';
  let maxTicks = 0; // 0 = continuous
  let intervalMs = 2000;

  for (let i = 0; i < args.length; i++) {
    if ((args[i] === '--config' || args[i] === '-c') && args[i + 1]) {
      configPath = args[++i];
    } else if (args[i] === '--ticks' && args[i + 1]) {
      maxTicks = Math.max(1, Number(args[++i]) || 0);
    } else if (args[i] === '--interval' && args[i + 1]) {
      intervalMs = Math.max(500, Number(args[++i]) || 2000);
    }
  }

  return { configPath, maxTicks, intervalMs };
}

function buildVisionFrameSvg(deviceUuid: string, frameNo: number, fps: number) {
  const px = 95 + Math.round(Math.sin(frameNo * 0.6) * 55);
  const py = 90 + Math.round(Math.cos(frameNo * 0.4) * 18);
  const vx = 350 + Math.round(Math.cos(frameNo * 0.45) * 45);
  const vy = 135 + Math.round(Math.sin(frameNo * 0.35) * 16);

  const detections = [
    { label: 'person', confidence: Number((0.91 + (frameNo % 7) * 0.01).toFixed(2)), x: px, y: py, w: 128, h: 176 },
    { label: 'agv-unit', confidence: Number((0.88 + (frameNo % 9) * 0.01).toFixed(2)), x: vx, y: vy, w: 175, h: 120 },
  ];

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0b1322"/>
      <stop offset="100%" stop-color="#17263c"/>
    </linearGradient>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(148,163,184,0.12)" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="640" height="360" fill="url(#bg)"/>
  <rect width="640" height="360" fill="url(#grid)"/>
  <rect x="${px}" y="${py}" width="128" height="176" fill="rgba(0,174,239,0.10)" stroke="#00AEEF" stroke-width="2"/>
  <rect x="${px}" y="${py - 20}" width="112" height="20" fill="#00AEEF"/>
  <text x="${px + 6}" y="${py - 6}" fill="#ffffff" font-family="monospace" font-size="11" font-weight="bold">person ${detections[0].confidence}</text>
  <rect x="${vx}" y="${vy}" width="175" height="120" fill="rgba(34,197,94,0.10)" stroke="#22C55E" stroke-width="2"/>
  <rect x="${vx}" y="${vy - 20}" width="126" height="20" fill="#22C55E"/>
  <text x="${vx + 6}" y="${vy - 6}" fill="#ffffff" font-family="monospace" font-size="11" font-weight="bold">agv-unit ${detections[1].confidence}</text>
  <text x="18" y="28" fill="#e2e8f0" font-family="monospace" font-size="13" font-weight="bold">DEVICE ${deviceUuid} · CAM-0 [LIVE STREAM]</text>
  <text x="18" y="342" fill="#94a3b8" font-family="monospace" font-size="11">FRAME #${frameNo} · ${fps.toFixed(1)} FPS · ${new Date().toISOString()}</text>
</svg>`;

  return { svg, detections };
}

async function runSingleDeviceConfigSimulation(
  configPath: string,
  maxTicks: number,
  intervalMs: number
) {
  const resolved = path.resolve(process.cwd(), configPath);
  const raw = fs.readFileSync(resolved, 'utf8');
  const cfg = JSON.parse(raw) as DeviceConfigFile;

  const wsPath = cfg.mqttBrokerWs.startsWith('/') ? cfg.mqttBrokerWs : `/${cfg.mqttBrokerWs}`;
  const mqttWsUrl = BASE_URL.replace(/^http/, 'ws') + wsPath;
  const httpIngestUrl =
    cfg.httpIngestEndpoint.startsWith('http')
      ? cfg.httpIngestEndpoint
      : `${BASE_URL}${cfg.httpIngestEndpoint}`;

  console.log(`[DeviceSim] Loaded config for UUID=${cfg.deviceUuid}`);
  console.log(`[DeviceSim] MQTT WS -> ${mqttWsUrl} (prefix: ${cfg.mqttTopicPrefix})`);
  console.log(`[DeviceSim] HTTP REST -> ${httpIngestUrl}`);

  // 1. Fetch synced environment variables & secrets for this device
  const envRes = await fetch(`${BASE_URL}/api/telemetry/env`, {
    headers: { 'X-Device-Token': cfg.deviceToken },
  });
  if (!envRes.ok) {
    throw new Error(`Device token rejected by /api/telemetry/env (${envRes.status}): ${await envRes.text()}`);
  }
  const envJson = (await envRes.json()) as { env: Record<string, string> };
  console.log(`[DeviceSim] Authenticated device token OK. Synced ${Object.keys(envJson.env).length} env vars.`);

  // 2. Connect MQTT over WebSocket
  const mqttClient = mqtt.connect(mqttWsUrl, {
    clientId: `sim-${cfg.deviceUuid.slice(0, 8)}-${Date.now().toString(36)}`,
    username: `device:${cfg.deviceUuid}`,
    password: cfg.deviceToken,
    reconnectPeriod: 3000,
  });

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('MQTT WebSocket connection timeout')), 8000);
    mqttClient.once('connect', () => {
      clearTimeout(timeout);
      console.log(`[DeviceSim] MQTT connected over WebSocket (${cfg.mqttTopicPrefix})`);
      mqttClient.subscribe(`${cfg.mqttTopicPrefix}/cmd`, { qos: 1 }, (err) => {
        if (err) console.error('[DeviceSim] MQTT subscribe error:', err);
      });
      resolve();
    });
    mqttClient.once('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });

  // 3. Handle bidirectional MQTT commands
  mqttClient.on('message', (topic, message) => {
    if (!topic.endsWith('/cmd')) return;
    try {
      const cmd = JSON.parse(message.toString('utf8')) as {
        commandId: number;
        commandType: string;
        payload?: { targetRelease?: string };
      };
      console.log(`[DeviceSim] Received MQTT command #${cmd.commandId}: ${cmd.commandType}`);
      const ackPayload = {
        commandId: cmd.commandId,
        status: 'acked',
        resultMessage: `Device ${cfg.deviceUuid} executed ${cmd.commandType} via ${cfg.networkMode || 'ethernet'}`,
        newRelease: cmd.payload?.targetRelease,
      };
      mqttClient.publish(`${cfg.mqttTopicPrefix}/cmd/ack`, JSON.stringify(ackPayload), { qos: 1 });
    } catch (err) {
      console.error('[DeviceSim] Failed to parse MQTT command:', err);
    }
  });

  let lat = -6.2088;
  let lng = 106.8456;
  let step = 0;

  const sendTick = async () => {
    step += 1;
    lat += Math.cos(step * 0.4) * 0.00045;
    lng += Math.sin(step * 0.4) * 0.00045;
    const cpuPercent = Number((26 + Math.sin(step * 0.7) * 14 + Math.random() * 8).toFixed(1));
    const gpuPercent = Number((44 + Math.cos(step * 0.5) * 18 + Math.random() * 6).toFixed(1));
    const fps = Number((25.5 + Math.sin(step * 0.5) * 3.5).toFixed(1));
    const memoryUsedMb = Math.round(2850 + Math.sin(step * 0.3) * 420);
    const tempC = Number((43.5 + Math.sin(step * 0.4) * 4.5).toFixed(1));
    const latencyMs = Number((9.5 + Math.random() * 11).toFixed(1));
    const speedKmh = Number((12 + Math.abs(Math.sin(step * 0.5)) * 18).toFixed(1));

    const telemetryPayload = {
      cpuPercent,
      memoryUsedMb,
      storageUsedMb: 11420 + step * 2,
      temperatureC: tempC,
      gpuPercent,
      inferenceFps: fps,
      networkLatencyMs: latencyMs,
      uptimeSeconds: 3600 + step * Math.round(intervalMs / 1000),
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      speedKmh,
      headingDeg: Math.round((step * 28) % 360),
      locationLabel: `Edge Corridor Sector ${((step - 1) % 4) + 1} (${cfg.networkMode || 'ethernet'})`,
      services: [
        { name: 'yolov8-inference', status: 'Running', cpuPercent: Number((cpuPercent * 0.55).toFixed(1)), memoryMb: 1620 },
        { name: 'rtsp-streamer', status: 'Running', cpuPercent: Number((cpuPercent * 0.25).toFixed(1)), memoryMb: 480 },
        { name: 'mqtt-telemetry-agent', status: 'Running', cpuPercent: 3.1, memoryMb: 92 },
      ],
    };

    // Alternate MQTT & HTTP REST ingest so both transport paths are verified in real time
    const useMqtt = step % 2 === 1 && mqttClient.connected;
    if (useMqtt) {
      mqttClient.publish(
        `${cfg.mqttTopicPrefix}/telemetry`,
        JSON.stringify(telemetryPayload),
        { qos: 1 }
      );
      mqttClient.publish(
        `${cfg.mqttTopicPrefix}/logs`,
        JSON.stringify({
          serviceName: 'mqtt-telemetry-agent',
          level: 'INFO',
          message: `Tick #${step} via MQTT QoS 1 · CPU ${cpuPercent}% · GPU ${gpuPercent}% · ${fps} FPS`,
        }),
        { qos: 1 }
      );
    } else {
      const ingestRes = await fetch(httpIngestUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Device-Token': cfg.deviceToken,
        },
        body: JSON.stringify(telemetryPayload),
      });
      if (!ingestRes.ok) {
        console.error(`[DeviceSim] HTTP ingest failed (${ingestRes.status}):`, await ingestRes.text());
      }
      await fetch(`${BASE_URL}/api/telemetry/logs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Device-Token': cfg.deviceToken,
        },
        body: JSON.stringify({
          serviceName: 'yolov8-inference',
          level: 'INFO',
          message: `Tick #${step} via HTTP REST · lat=${lat.toFixed(4)}, lng=${lng.toFixed(4)} · ${fps} FPS`,
        }),
      });
    }

    // Stream live AI detection frame to RustFS every 2nd tick
    if (step === 1 || step % 2 === 0) {
      const { svg, detections } = buildVisionFrameSvg(cfg.deviceUuid, step, fps);
      const mediaRes = await fetch(`${BASE_URL}/api/telemetry/media`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Device-Token': cfg.deviceToken,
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
      if (!mediaRes.ok) {
        console.error(`[DeviceSim] Media upload failed (${mediaRes.status}):`, await mediaRes.text());
      }
    }

    // Poll any queued HTTP commands and acknowledge them
    const pollRes = await fetch(`${BASE_URL}/api/telemetry/commands/poll`, {
      headers: { 'X-Device-Token': cfg.deviceToken },
    });
    if (pollRes.ok) {
      const pollData = (await pollRes.json()) as {
        commands: Array<{ id: number; commandType: string; payloadJson?: { targetRelease?: string } }>;
      };
      for (const cmd of pollData.commands || []) {
        await fetch(`${BASE_URL}/api/telemetry/commands/${cmd.id}/ack`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Device-Token': cfg.deviceToken,
          },
          body: JSON.stringify({
            status: 'acked',
            resultMessage: `Executed ${cmd.commandType} on ${cfg.deviceUuid}`,
            newRelease: cmd.payloadJson?.targetRelease,
          }),
        });
        console.log(`[DeviceSim] Acked queued command #${cmd.id} (${cmd.commandType})`);
      }
    }

    console.log(
      `[DeviceSim] Tick #${step} (${useMqtt ? 'MQTT' : 'HTTP'}) -> cpu=${cpuPercent}% gpu=${gpuPercent}% fps=${fps} gps=(${lat.toFixed(5)}, ${lng.toFixed(5)})`
    );
  };

  // Sequential tick loop so HTTP/MQTT requests never overlap
  while (true) {
    await sendTick();
    if (maxTicks > 0 && step >= maxTicks) {
      mqttClient.end(true);
      break;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

async function runOrgFleetSimulation(maxTicks: number, intervalMs: number) {
  console.log(`[Simulator] Connecting to Edge AI Platform at ${BASE_URL}...`);

  const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });

  if (!loginRes.ok) {
    throw new Error(`Operator login failed: ${loginRes.status} ${await loginRes.text()}`);
  }

  const { token: userToken } = (await loginRes.json()) as { token: string };
  const orgsRes = await fetch(`${BASE_URL}/api/orgs`, {
    headers: { Authorization: `Bearer ${userToken}` },
  });
  const orgs = (await orgsRes.json()) as Array<{ id: number; slug: string; name: string }>;
  const org = orgs[0];
  if (!org) throw new Error('No organization found');

  const devsRes = await fetch(`${BASE_URL}/api/orgs/${org.id}/devices`, {
    headers: { Authorization: `Bearer ${userToken}` },
  });
  const devs = (await devsRes.json()) as Array<{
    id: number;
    uuid: string;
    name: string;
    latitude: number | null;
    longitude: number | null;
  }>;

  if (devs.length === 0) throw new Error('No devices found in organization');

  const simClients: Array<{
    id: number;
    uuid: string;
    name: string;
    token: string;
    protocol: 'mqtt' | 'http';
    lat: number;
    lng: number;
    mqttClient?: mqtt.MqttClient;
  }> = [];

  for (let i = 0; i < Math.min(devs.length, 4); i++) {
    const d = devs[i];
    const rotRes = await fetch(`${BASE_URL}/api/orgs/${org.id}/devices/${d.id}/rotate-token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const { deviceToken } = (await rotRes.json()) as { deviceToken: string };
    const protocol = i % 2 === 0 ? 'mqtt' : 'http';
    const wsUrl = BASE_URL.replace(/^http/, 'ws') + '/mqtt';
    const mqttClient =
      protocol === 'mqtt'
        ? mqtt.connect(wsUrl, {
            clientId: `cli-sim-${d.uuid.slice(0, 8)}`,
            username: `device:${d.uuid}`,
            password: deviceToken,
          })
        : undefined;

    simClients.push({
      id: d.id,
      uuid: d.uuid,
      name: d.name,
      token: deviceToken,
      protocol,
      lat: d.latitude ?? -6.2088,
      lng: d.longitude ?? 106.8456,
      mqttClient,
    });
    console.log(`[Simulator] Registered ${d.name} (${d.uuid}) via ${protocol.toUpperCase()}`);
  }

  let step = 0;
  const timer = setInterval(async () => {
    step += 1;
    for (const c of simClients) {
      c.lat += (Math.random() - 0.5) * 0.0008;
      c.lng += (Math.random() - 0.5) * 0.0008;
      const payload = {
        cpuPercent: Number((22 + Math.random() * 42).toFixed(1)),
        memoryUsedMb: Math.round(2400 + Math.random() * 1800),
        temperatureC: Number((40 + Math.random() * 18).toFixed(1)),
        gpuPercent: Number((35 + Math.random() * 45).toFixed(1)),
        inferenceFps: Number((22 + Math.random() * 8).toFixed(1)),
        networkLatencyMs: Number((7 + Math.random() * 20).toFixed(1)),
        latitude: Number(c.lat.toFixed(6)),
        longitude: Number(c.lng.toFixed(6)),
        speedKmh: Number((8 + Math.random() * 20).toFixed(1)),
      };

      if (c.protocol === 'mqtt' && c.mqttClient?.connected) {
        c.mqttClient.publish(
          `org/${org.slug}/profile/default/device/${c.uuid}/telemetry`,
          JSON.stringify(payload),
          { qos: 1 }
        );
      } else {
        await fetch(`${BASE_URL}/api/telemetry/ingest`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Device-Token': c.token,
          },
          body: JSON.stringify(payload),
        });
      }
    }
    console.log(`[Simulator] Telemetry tick #${step} dispatched for ${simClients.length} edge devices`);
    if (maxTicks > 0 && step >= maxTicks) {
      clearInterval(timer);
      simClients.forEach((c) => c.mqttClient?.end(true));
      process.exit(0);
    }
  }, intervalMs);
}

async function main() {
  const { configPath, maxTicks, intervalMs } = parseCliArgs();
  if (configPath) {
    await runSingleDeviceConfigSimulation(configPath, maxTicks, intervalMs);
  } else {
    await runOrgFleetSimulation(maxTicks, intervalMs);
  }
}

main().catch((err) => {
  console.error('[Simulator] Fatal error:', err);
  process.exit(1);
});
