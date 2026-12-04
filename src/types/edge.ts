export interface UserAccount {
  id: number;
  email: string;
  name: string;
  role: string;
  avatarColor: string;
}

export interface Organization {
  id: number;
  name: string;
  slug: string;
  description: string;
  ownerId: number;
  memberRole: string;
  createdAt: string;
}

export interface OrgMember {
  id: number;
  role: string;
  userId: number;
  name: string;
  email: string;
  avatarColor: string;
  createdAt: string;
}

export interface DeviceProfile {
  id: number;
  orgId: number;
  name: string;
  slug: string;
  defaultDeviceType: string;
  architecture: string;
  profileType: 'Starter' | 'Production' | 'Microservices';
  releasePolicy: 'track_latest' | 'pinned';
  targetReleaseVersion: string | null;
  mqttTopicPrefix: string;
  createdAt: string;
}

export interface ServiceDef {
  name: string;
  image: string;
  ports?: string;
  memoryLimitMb?: number;
}

export interface Release {
  id: number;
  orgId: number;
  profileId: number;
  version: string;
  commitHash: string;
  releaseType: string;
  status: string;
  servicesJson: ServiceDef[];
  artifactKey: string | null;
  artifactSha256: string | null;
  artifactSizeBytes: number | null;
  releaseNotes: string | null;
  createdAt: string;
}

export interface Device {
  id: number;
  orgId: number;
  profileId: number;
  uuid: string;
  name: string;
  deviceType: string;
  osVersion: string;
  osVariant: 'Production' | 'Development';
  supervisorVersion: string;
  status: 'online' | 'updating' | 'offline' | 'inactive';
  heartbeatOk: boolean;
  cloudlinkOk: boolean;
  localIp: string;
  publicIp: string;
  macAddress: string;
  currentRelease: string;
  targetRelease: string;
  releasePolicy: 'DEFAULT' | 'PINNED';
  publicDeviceUrlEnabled: boolean;
  localModeEnabled: boolean;
  apiTokenPrefix: string;
  tagsJson: string[];
  notes: string;
  latitude: number;
  longitude: number;
  altitudeM: number;
  speedKmh: number;
  headingDeg: number;
  locationLabel: string;
  cpuPercent: number;
  memoryUsedMb: number;
  memoryTotalMb: number;
  storageUsedMb: number;
  storageTotalMb: number;
  temperatureC: number;
  gpuPercent: number;
  inferenceFps: number;
  networkLatencyMs: number;
  uptimeSeconds: number;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface DeviceService {
  id: number;
  deviceId: number;
  serviceName: string;
  image: string;
  status: string;
  releaseVersion: string;
  cpuPercent: number;
  memoryMb: number;
  updatedAt: string;
}

export interface TelemetryRecord {
  id: number;
  deviceId: number;
  protocol: 'mqtt' | 'http';
  cpuPercent: number;
  memoryUsedMb: number;
  temperatureC: number;
  gpuPercent: number;
  inferenceFps: number;
  networkLatencyMs: number;
  latitude: number | null;
  longitude: number | null;
  recordedAt: string;
}

export interface DeviceLog {
  id: number;
  deviceId: number;
  serviceName: string;
  level: string;
  message: string;
  timestamp: string;
}

export interface DeviceCommand {
  id: number;
  deviceId: number;
  commandType: string;
  payloadJson: Record<string, unknown>;
  status: string;
  resultMessage: string | null;
  createdAt: string;
  ackedAt: string | null;
}

export interface EnvVariable {
  id: number;
  orgId: number;
  profileId: number;
  deviceId: number | null;
  serviceName: string | null;
  key: string;
  value: string;
  isSecret: boolean;
  updatedAt: string;
}

export interface DetectionBox {
  label: string;
  confidence: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MediaFrame {
  id: number;
  orgId: number;
  profileId: number;
  deviceId: number;
  streamChannel: string;
  rustfsBucket: string;
  rustfsKey: string;
  contentType: string;
  sizeBytes: number;
  width: number;
  height: number;
  fps: number;
  detectionsJson: DetectionBox[];
  capturedAt: string;
  dataUrl?: string;
}

export interface StorageObjectItem {
  id: number;
  orgId: number;
  bucket: string;
  objectKey: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  etagSha256: string;
  uploadedBy: string;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  orgId: number;
  deviceId: number | null;
  severity: 'info' | 'warning' | 'critical' | 'success';
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export interface SimulatorStatus {
  running: boolean;
  deviceCount: number;
  packetsSent: number;
  startedAt: string | null;
  protocols?: Array<{ uuid: string; name: string; protocol: 'mqtt' | 'http' }>;
}

export interface HealthInfo {
  status: string;
  database: string;
  storage: string;
  mapsConfigured?: boolean;
  organizationsCount: number;
  wsConsoleClients: number;
  mqttConnectedDevices: number;
  mqttTcpActive: boolean;
  mqttWsPath: string;
  timestamp: string;
}
