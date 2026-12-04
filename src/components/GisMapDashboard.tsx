/// <reference types="google.maps" />
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  InfoWindow,
  useMap,
  useMapsLibrary,
  useApiLoadingStatus,
  APILoadingStatus,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import {
  MapPin,
  Maximize2,
  Navigation,
  Radio,
  Cpu,
  Thermometer,
  Activity,
  ExternalLink,
  AlertTriangle,
  RefreshCw,
  KeyRound,
  Layers,
} from 'lucide-react';
import type { Device } from '../types/edge';
import { apiFetch, formatRelativeTime } from '../lib/api';

interface GisMapDashboardProps {
  devices: Device[];
  orgName: string;
  token: string;
  trails: Record<number, Array<{ lat: number; lng: number }>>;
  onSelectDevice: (device: Device) => void;
}

interface MapsConfigResponse {
  configured: boolean;
  apiKey: string | null;
  envVar: string;
}

type MapTypeOption = 'roadmap' | 'satellite' | 'hybrid' | 'terrain';

function getStatusColor(status: Device['status']): string {
  if (status === 'online') return '#22C55E';
  if (status === 'updating') return '#00AEEF';
  return '#EF4444';
}

function DeviceMapMarker({
  device,
  isSelected,
  isInfoOpen,
  onSelect,
  onCloseInfo,
  onOpenConsole,
}: {
  device: Device;
  isSelected: boolean;
  isInfoOpen: boolean;
  onSelect: () => void;
  onCloseInfo: () => void;
  onOpenConsole: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const color = getStatusColor(device.status);
  const position = useMemo(
    () => ({ lat: device.latitude ?? -6.2088, lng: device.longitude ?? 106.8456 }),
    [device.latitude, device.longitude]
  );

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={position}
        onClick={onSelect}
        title={`${device.name} (${device.status})`}
        zIndex={isSelected ? 50 : 10}
      >
        <div className="flex flex-col items-center cursor-pointer select-none group">
          <div
            className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold text-white shadow-md mb-1 whitespace-nowrap transition-transform ${
              isSelected
                ? 'bg-[#00AEEF] ring-2 ring-white scale-105'
                : 'bg-[#0F172A]/90 group-hover:bg-[#1E293B]'
            }`}
          >
            {device.name}
          </div>
          <div className="relative flex items-center justify-center">
            {device.status === 'online' && (
              <span
                className="absolute w-6 h-6 rounded-full animate-ping opacity-35"
                style={{ backgroundColor: color }}
              />
            )}
            <span
              className="relative w-4 h-4 rounded-full border-2 border-white shadow-md"
              style={{ backgroundColor: color }}
            />
          </div>
        </div>
      </AdvancedMarker>

      {isInfoOpen && marker && (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onCloseInfo}>
          <div className="p-1 text-xs space-y-1.5 text-[#1E293B]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-sm">{device.name}</span>
              <span
                className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase text-white"
                style={{ backgroundColor: color }}
              >
                {device.status}
              </span>
            </div>
            <div className="text-[11px] text-[#64748B]">{device.locationLabel}</div>
            <div className="font-mono text-[11px] tabular-nums">
              {device.latitude?.toFixed(5)}, {device.longitude?.toFixed(5)}
            </div>
            <div className="grid grid-cols-2 gap-1 text-[11px] pt-1 border-t border-[#E2E8F0] tabular-nums">
              <span>CPU: {device.cpuPercent.toFixed(1)}%</span>
              <span>GPU: {device.gpuPercent.toFixed(1)}%</span>
              <span>Temp: {device.temperatureC.toFixed(1)}°C</span>
              <span>FPS: {device.inferenceFps.toFixed(1)}</span>
            </div>
            <button
              type="button"
              onClick={onOpenConsole}
              className="mt-1 w-full py-1 px-2.5 rounded bg-[#00AEEF] hover:bg-[#0095CE] text-white text-[11px] font-semibold"
            >
              Open Device Console
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function FleetMapOverlays({
  devices,
  trails,
  selectedDeviceId,
  showGeofence,
  fitTrigger,
  focusRequest,
}: {
  devices: Device[];
  trails: Record<number, Array<{ lat: number; lng: number }>>;
  selectedDeviceId: number | null;
  showGeofence: boolean;
  fitTrigger: number;
  focusRequest: { lat: number; lng: number; seq: number } | null;
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');
  const coreLib = useMapsLibrary('core');

  const circlesRef = useRef<Record<number, google.maps.Circle>>({});
  const polylinesRef = useRef<Record<number, google.maps.Polyline>>({});

  // Sync geofence circles via useRef (gmp-framework-react guideline)
  useEffect(() => {
    if (!map || !mapsLib) return;

    const activeIds = new Set<number>();
    if (showGeofence) {
      for (const dev of devices) {
        if (dev.latitude == null || dev.longitude == null) continue;
        activeIds.add(dev.id);
        const isSelected = dev.id === selectedDeviceId;
        const color = getStatusColor(dev.status);
        const existing = circlesRef.current[dev.id];

        const opts: google.maps.CircleOptions = {
          map,
          center: { lat: dev.latitude, lng: dev.longitude },
          radius: isSelected ? 450 : 280,
          fillColor: color,
          fillOpacity: isSelected ? 0.18 : 0.09,
          strokeColor: color,
          strokeOpacity: 0.65,
          strokeWeight: isSelected ? 2 : 1.2,
          clickable: false,
        };

        if (existing) {
          existing.setOptions(opts);
        } else {
          circlesRef.current[dev.id] = new mapsLib.Circle(opts);
        }
      }
    }

    for (const [idStr, circle] of Object.entries(circlesRef.current)) {
      if (!activeIds.has(Number(idStr))) {
        circle.setMap(null);
        delete circlesRef.current[Number(idStr)];
      }
    }
  }, [map, mapsLib, devices, selectedDeviceId, showGeofence]);

  // Sync telemetry breadcrumb polylines via useRef
  useEffect(() => {
    if (!map || !mapsLib) return;

    const activeTrailIds = new Set<number>();
    for (const dev of devices) {
      const pts = trails[dev.id] || [];
      if (pts.length < 2) continue;
      activeTrailIds.add(dev.id);

      const existing = polylinesRef.current[dev.id];
      const opts: google.maps.PolylineOptions = {
        map,
        path: pts,
        geodesic: true,
        strokeColor: '#00AEEF',
        strokeOpacity: 0.85,
        strokeWeight: 3,
      };

      if (existing) {
        existing.setOptions(opts);
      } else {
        polylinesRef.current[dev.id] = new mapsLib.Polyline(opts);
      }
    }

    for (const [idStr, line] of Object.entries(polylinesRef.current)) {
      if (!activeTrailIds.has(Number(idStr))) {
        line.setMap(null);
        delete polylinesRef.current[Number(idStr)];
      }
    }
  }, [map, mapsLib, devices, trails]);

  // Cleanup all imperative overlays on unmount
  useEffect(() => {
    const circles = circlesRef.current;
    const polylines = polylinesRef.current;
    return () => {
      Object.values(circles).forEach((c) => c.setMap(null));
      Object.values(polylines).forEach((p) => p.setMap(null));
    };
  }, []);

  // Fit fleet bounds when requested
  useEffect(() => {
    if (!map || !coreLib || fitTrigger === 0) return;
    const valid = devices.filter((d) => d.latitude != null && d.longitude != null);
    if (valid.length === 0) return;

    if (valid.length === 1) {
      map.panTo({ lat: valid[0].latitude, lng: valid[0].longitude });
      map.setZoom(14);
      return;
    }

    const bounds = new coreLib.LatLngBounds();
    for (const d of valid) {
      bounds.extend({ lat: d.latitude, lng: d.longitude });
    }
    map.fitBounds(bounds, 64);
  }, [map, coreLib, devices, fitTrigger]);

  // Focus specific device from directory
  useEffect(() => {
    if (!map || !focusRequest) return;
    map.panTo({ lat: focusRequest.lat, lng: focusRequest.lng });
    if ((map.getZoom() ?? 0) < 15) {
      map.setZoom(15);
    }
  }, [map, focusRequest]);

  return null;
}

function MapLoadingErrorOverlay() {
  const status = useApiLoadingStatus();
  if (status !== APILoadingStatus.FAILED && status !== APILoadingStatus.AUTH_FAILURE) {
    return null;
  }
  return (
    <div className="absolute inset-0 z-20 bg-[#0F1E2E]/95 text-slate-100 flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-2.5 bg-[#1B2F42] border border-[#365570] rounded-lg p-5">
        <AlertTriangle className="w-7 h-7 text-amber-400 mx-auto" />
        <h3 className="text-sm font-bold">Unable to load Google Maps</h3>
        <p className="text-xs text-slate-300 leading-relaxed">
          Google Maps Platform returned an initialization or authentication failure. Please verify
          that <code className="font-mono text-[#00AEEF]">GMAPS_API_KEY</code> is valid and has{' '}
          <strong>Maps JavaScript API</strong> enabled with active billing.
        </p>
      </div>
    </div>
  );
}

export function GisMapDashboard({
  devices,
  orgName,
  token,
  trails,
  onSelectDevice,
}: GisMapDashboardProps) {
  const [mapsConfig, setMapsConfig] = useState<MapsConfigResponse | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);

  const [selectedDeviceId, setSelectedDeviceId] = useState<number | null>(devices[0]?.id ?? null);
  const [infoDeviceId, setInfoDeviceId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [showGeofence, setShowGeofence] = useState(true);
  const [mapType, setMapType] = useState<MapTypeOption>('roadmap');
  const [fitTrigger, setFitTrigger] = useState(0);
  const [focusRequest, setFocusRequest] = useState<{ lat: number; lng: number; seq: number } | null>(
    null
  );

  const loadMapsConfig = useCallback(async () => {
    setConfigLoading(true);
    setConfigError(null);
    try {
      const envFallback = (import.meta.env.VITE_GMAPS_API_KEY as string | undefined)?.trim() || null;
      const data = await apiFetch<MapsConfigResponse>('/api/config/maps', token);
      setMapsConfig({
        configured: Boolean(data.apiKey || envFallback),
        apiKey: data.apiKey || envFallback,
        envVar: data.envVar || 'GMAPS_API_KEY',
      });
    } catch (err) {
      setConfigError((err as Error).message);
    } finally {
      setConfigLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadMapsConfig();
  }, [loadMapsConfig]);

  const filteredDevices = useMemo(() => {
    return devices.filter((d) => {
      if (statusFilter === 'online') return d.status === 'online' || d.status === 'updating';
      if (statusFilter === 'offline') return d.status === 'offline' || d.status === 'inactive';
      return true;
    });
  }, [devices, statusFilter]);

  const selectedDevice =
    devices.find((d) => d.id === selectedDeviceId) || filteredDevices[0] || null;

  const initialCenter = useMemo(() => {
    const first = devices.find((d) => d.latitude != null && d.longitude != null);
    return first
      ? { lat: first.latitude, lng: first.longitude }
      : { lat: -6.2088, lng: 106.8456 };
  }, [devices]);

  const focusDevice = (dev: Device) => {
    setSelectedDeviceId(dev.id);
    setInfoDeviceId(dev.id);
    setFocusRequest((prev) => ({
      lat: dev.latitude ?? -6.2088,
      lng: dev.longitude ?? 106.8456,
      seq: (prev?.seq ?? 0) + 1,
    }));
  };

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="bg-white border border-[#DDE5ED] rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <MapPin className="w-4 h-4 text-[#00AEEF]" />
          <div>
            <h2 className="font-display text-sm font-bold text-[#1E293B]">
              Real-Time GIS Device Location — {orgName}
            </h2>
            <p className="text-xs text-[#64748B]">
              Google Maps Platform · Live WebSocket GNSS telemetry coordinates ·{' '}
              {filteredDevices.length} tracked nodes
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center bg-[#F1F5F9] rounded-md p-0.5 text-xs">
            {(['all', 'online', 'offline'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={`px-3 py-1 rounded font-medium capitalize transition-colors ${
                  statusFilter === f
                    ? 'bg-white text-[#243B4E] shadow-xs'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-[#F1F5F9] rounded-md p-0.5 text-xs">
            <Layers className="w-3.5 h-3.5 text-[#64748B] ml-1.5 mr-0.5" />
            {(['roadmap', 'satellite', 'hybrid'] as const).map((mt) => (
              <button
                key={mt}
                type="button"
                onClick={() => setMapType(mt)}
                className={`px-2.5 py-1 rounded font-medium capitalize transition-colors ${
                  mapType === mt
                    ? 'bg-white text-[#243B4E] shadow-xs'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                {mt}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowGeofence((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
              showGeofence
                ? 'border-[#00AEEF] bg-[#E0F2FE] text-[#0369A1]'
                : 'border-[#CBD5E1] bg-white text-[#475569]'
            }`}
          >
            Geofence Rings
          </button>

          <button
            type="button"
            onClick={() => setFitTrigger((c) => c + 1)}
            className="px-3 py-1.5 rounded-full border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] flex items-center gap-1.5"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Fit Fleet</span>
          </button>
        </div>
      </div>

      {/* Map + Live Node Drawer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-9 bg-[#0F1E2E] border border-[#243B4E] rounded-md overflow-hidden relative h-[520px]">
          {/* Live Telemetry Overlay */}
          <div className="absolute top-3 left-3 z-10 bg-[#1B2F42]/92 border border-[#365570] text-slate-100 rounded px-3 py-1.5 text-xs flex items-center gap-2 pointer-events-none shadow-sm">
            <Radio className="w-3.5 h-3.5 text-[#4ADE80]" />
            <span className="font-mono tabular-nums">
              WS GIS STREAM · GOOGLE MAPS ·{' '}
              {filteredDevices.filter((d) => d.status === 'online').length} LIVE
            </span>
          </div>

          {configLoading ? (
            <div className="w-full h-full flex items-center justify-center text-slate-300 text-xs">
              Loading Google Maps configuration...
            </div>
          ) : configError ? (
            <div className="w-full h-full flex items-center justify-center p-6 text-slate-200">
              <div className="max-w-md text-center space-y-3 bg-[#1B2F42] border border-[#365570] rounded-lg p-5">
                <AlertTriangle className="w-6 h-6 text-amber-400 mx-auto" />
                <div className="text-sm font-semibold">Failed to load Maps configuration</div>
                <p className="text-xs text-slate-300">{configError}</p>
                <button
                  type="button"
                  onClick={() => void loadMapsConfig()}
                  className="px-4 py-1.5 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          ) : !mapsConfig?.apiKey ? (
            <div className="w-full h-full flex items-center justify-center p-6 text-slate-100">
              <div className="max-w-lg text-center space-y-3 bg-[#1B2F42] border border-[#365570] rounded-lg p-6">
                <KeyRound className="w-8 h-8 text-[#00AEEF] mx-auto" />
                <h3 className="font-display text-base font-bold">
                  GMAPS_API_KEY Belum Dikonfigurasi
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Tambahkan environment secret{' '}
                  <code className="font-mono bg-[#0F1E2E] text-[#38BDF8] px-1.5 py-0.5 rounded">
                    GMAPS_API_KEY
                  </code>{' '}
                  dengan Google Maps JavaScript API key Anda melalui panel Secrets / environment
                  server, lalu muat ulang konfigurasi.
                </p>
                <div className="pt-1 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void loadMapsConfig()}
                    className="px-4 py-2 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Periksa GMAPS_API_KEY</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <APIProvider apiKey={mapsConfig.apiKey} libraries={['marker']} language="en" region="ID">
              <MapLoadingErrorOverlay />
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={initialCenter}
                defaultZoom={12}
                mapTypeId={mapType}
                gestureHandling="greedy"
                mapTypeControl={false}
                streetViewControl={true}
                fullscreenControl={true}
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                style={{ width: '100%', height: '100%' }}
              >
                <FleetMapOverlays
                  devices={filteredDevices}
                  trails={trails}
                  selectedDeviceId={selectedDevice?.id ?? null}
                  showGeofence={showGeofence}
                  fitTrigger={fitTrigger}
                  focusRequest={focusRequest}
                />

                {filteredDevices.map((dev) => (
                  <DeviceMapMarker
                    key={dev.id}
                    device={dev}
                    isSelected={selectedDevice?.id === dev.id}
                    isInfoOpen={infoDeviceId === dev.id}
                    onSelect={() => {
                      setSelectedDeviceId(dev.id);
                      setInfoDeviceId(dev.id);
                    }}
                    onCloseInfo={() => setInfoDeviceId(null)}
                    onOpenConsole={() => onSelectDevice(dev)}
                  />
                ))}
              </GoogleMap>
            </APIProvider>
          )}
        </div>

        {/* Right Side: Selected Node Telemetry & Fleet Coordinates List */}
        <div className="xl:col-span-3 flex flex-col gap-3">
          {selectedDevice && (
            <div className="bg-white border border-[#DDE5ED] rounded-md p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Selected Node
                  </div>
                  <div className="font-display text-base font-bold text-[#1E293B]">
                    {selectedDevice.name}
                  </div>
                  <span className="inline-block mt-0.5 bg-[#FDF2F4] text-[#9F1239] font-mono text-[11px] px-1.5 py-0.5 rounded">
                    {selectedDevice.uuid.slice(0, 7)}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold capitalize ${
                    selectedDevice.status === 'online'
                      ? 'bg-[#DCFCE7] text-[#15803D]'
                      : selectedDevice.status === 'updating'
                        ? 'bg-[#E0F2FE] text-[#0369A1]'
                        : 'bg-[#FEE2E2] text-[#B91C1C]'
                  }`}
                >
                  {selectedDevice.status}
                </span>
              </div>

              <div className="space-y-1.5 text-xs border-t border-[#F1F5F9] pt-2.5 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Location</span>
                  <span className="font-medium text-[#1E293B] text-right">
                    {selectedDevice.locationLabel}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B]">Coordinates</span>
                  <span className="font-mono text-[#1E293B]">
                    {selectedDevice.latitude?.toFixed(4)}, {selectedDevice.longitude?.toFixed(4)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B] flex items-center gap-1">
                    <Navigation className="w-3 h-3" /> Speed / Heading
                  </span>
                  <span className="font-mono text-[#1E293B]">
                    {selectedDevice.speedKmh?.toFixed(1)} km/h ·{' '}
                    {Math.round(selectedDevice.headingDeg ?? 0)}°
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B] flex items-center gap-1">
                    <Cpu className="w-3 h-3" /> CPU / GPU
                  </span>
                  <span className="font-mono text-[#1E293B]">
                    {selectedDevice.cpuPercent.toFixed(1)}% / {selectedDevice.gpuPercent.toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B] flex items-center gap-1">
                    <Thermometer className="w-3 h-3" /> Temp / FPS
                  </span>
                  <span className="font-mono text-[#1E293B]">
                    {selectedDevice.temperatureC.toFixed(1)}°C ·{' '}
                    {selectedDevice.inferenceFps.toFixed(1)} FPS
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#64748B] flex items-center gap-1">
                    <Activity className="w-3 h-3" /> Last Seen
                  </span>
                  <span className="text-[#1E293B]">
                    {formatRelativeTime(selectedDevice.lastSeenAt)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onSelectDevice(selectedDevice)}
                className="w-full py-2 px-3 rounded-full bg-[#00AEEF] hover:bg-[#0095CE] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Open Device Console</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="bg-white border border-[#DDE5ED] rounded-md flex-1 overflow-hidden flex flex-col">
            <div className="px-3.5 py-2.5 border-b border-[#EEF2F6] text-xs font-bold uppercase tracking-wider text-[#475569]">
              Fleet GIS Directory
            </div>
            <div className="divide-y divide-[#F1F5F9] overflow-y-auto max-h-[220px]">
              {filteredDevices.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => focusDevice(d)}
                  className={`w-full text-left px-3.5 py-2.5 hover:bg-[#F8FAFC] flex items-center justify-between gap-2 transition-colors ${
                    selectedDevice?.id === d.id ? 'bg-[#F0F9FF]' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0088CC] truncate">{d.name}</div>
                    <div className="text-[11px] text-[#64748B] truncate">{d.locationLabel}</div>
                  </div>
                  <span className="font-mono text-[10px] text-[#475569] tabular-nums shrink-0">
                    {d.latitude?.toFixed(2)}, {d.longitude?.toFixed(2)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
