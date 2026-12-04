<div align="center">

# Edge AI Platform

**Cloud-Native Edge AI Fleet Management Console — Real-Time MQTT/HTTP Telemetry, OTA Releases, Encrypted Secrets Vault, RustFS Multimedia Streams & Google Maps GIS Tracking**

[![React](https://img.shields.io/badge/React-19.0-61DAFB?style=for-the-badge&logo=react&logoColor=0F172A)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-4.21-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle_ORM-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://orm.drizzle.team/)
[![MQTT](https://img.shields.io/badge/MQTT-Aedes_TCP_%2B_WS-660066?style=for-the-badge&logo=eclipse-mosquitto&logoColor=white)](https://mqtt.org/)
[![RustFS](https://img.shields.io/badge/Storage-RustFS_S3-EA580C?style=for-the-badge&logo=amazons3&logoColor=white)](https://aws.amazon.com/s3/)
[![Google Maps](https://img.shields.io/badge/GIS-Google_Maps_Platform-4285F4?style=for-the-badge&logo=googlemaps&logoColor=white)](https://developers.google.com/maps)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)

</div>

---

<p align="center">
  <img src="docs/01-device-summary-console.png" alt="Edge AI Platform — Device Summary Console, Live Logs & SSH-WS Terminal" width="100%" />
</p>

## Console Showcase

<table>
  <tr>
    <td width="33.3%" align="center">
      <img src="docs/02-organizations.png" alt="Multi-Tenant Organizations" width="100%" />
      <br />
      <strong>Multi-Tenant Organizations</strong>
    </td>
    <td width="33.3%" align="center">
      <img src="docs/03-device-profiles.png" alt="Device Profiles & Architectures" width="100%" />
      <br />
      <strong>Device Profiles & Fleet Launch</strong>
    </td>
    <td width="33.3%" align="center">
      <img src="docs/04-fleet-summary.png" alt="Profile Summary & Fleet Health" width="100%" />
      <br />
      <strong>Fleet Summary & Release Status</strong>
    </td>
  </tr>
  <tr>
    <td width="33.3%" align="center">
      <img src="docs/05-gis-google-maps.png" alt="Google Maps GIS Fleet Tracking" width="100%" />
      <br />
      <strong>Google Maps GIS Tracking</strong>
    </td>
    <td width="33.3%" align="center">
      <img src="docs/06-multimedia-telemetry.png" alt="RustFS Multimedia Stream & Telemetry" width="100%" />
      <br />
      <strong>RustFS Stream & AI Telemetry</strong>
    </td>
    <td width="33.3%" align="center">
      <img src="docs/07-device-configuration.png" alt="Device Configuration & Token Rotation" width="100%" />
      <br />
      <strong>Device Config & Token Isolation</strong>
    </td>
  </tr>
  <tr>
    <td width="33.3%" align="center">
      <img src="docs/08-device-actions-audit.png" alt="Remote Actions & Command Audit" width="100%" />
      <br />
      <strong>Remote Actions & Command Audit</strong>
    </td>
    <td width="33.3%" align="center">
      <img src="docs/09-hardware-diagnostics.png" alt="Hardware & Telemetry Diagnostics" width="100%" />
      <br />
      <strong>Hardware & DB Diagnostics</strong>
    </td>
    <td width="33.3%" align="center">
      <img src="docs/10-variables-secrets.png" alt="AES-256-GCM Variables & Secrets Vault" width="100%" />
      <br />
      <strong>AES-256-GCM Variables & Secrets</strong>
    </td>
  </tr>
</table>

---

## Project Structure

```text
.
├── server.ts                          # Express + HTTP server entry point (Vite dev middleware / static dist + WS/MQTT)
├── index.html                         # SPA HTML shell
├── vite.config.ts                     # Vite + React + Tailwind v4 build config
├── tsconfig.json                      # TypeScript compiler configuration
├── package.json                       # Dependencies & build/dev/simulate scripts
├── .env.example                       # Environment variables template (PostgreSQL, RustFS, GMAPS_API_KEY, secrets)
├── docs/                              # Console documentation & UI screenshots
├── scripts/
│   └── simulate-devices.ts            # Standalone Edge device simulator CLI (MQTT QoS 1 + HTTP REST + RustFS frames)
└── src/
    ├── main.tsx                       # React root mount
    ├── index.css                      # Tailwind CSS v4 global stylesheet
    ├── App.tsx                        # Top-level state, WebSocket live sync, org/profile/device router
    ├── types/
    │   └── edge.ts                    # Shared TypeScript interfaces (Orgs, Profiles, Devices, Telemetry, Media)
    ├── lib/
    │   ├── api.ts                     # Authenticated REST client helper
    │   └── crypto.ts                  # Password hashing, JWT/HMAC user tokens, edg_dev_* device tokens, AES-256-GCM vault
    ├── db/
    │   ├── index.ts                   # Remote PostgreSQL pool (node-postgres) + Drizzle ORM instance
    │   ├── init.ts                    # Non-blocking schema migration + initial seed runner
    │   ├── migrate.ts                 # Idempotent SQL DDL for isolated PostgreSQL schemas
    │   ├── seed.ts                    # Default operator, org, profile, release & starter fleet seed
    │   ├── schema.ts                  # Re-exported Drizzle schema
    │   └── schema/
    │       ├── auth.ts                # edge_auth schema (users, organizations, organization_members)
    │       ├── fleet.ts               # edge_fleet schema (device_profiles, releases, devices, device_services, env_variables)
    │       ├── telemetry.ts           # edge_telemetry schema (telemetry_records, device_logs, device_commands)
    │       ├── media.ts               # edge_media schema (media_frames, storage_objects, notifications)
    │       ├── relations.ts           # Drizzle relational definitions
    │       └── index.ts               # Unified schema barrel
    ├── storage/
    │   └── rustfs.ts                  # RustFS S3-compatible object storage adapter (with local disk fallback)
    ├── server/
    │   ├── middleware.ts              # Isolated User Bearer auth & Device X-Device-Token auth middleware
    │   ├── realtime.ts                # Embedded Aedes MQTT broker (TCP :1883 + WS /mqtt) & console WebSocket (/ws)
    │   ├── telemetryService.ts        # Unified MQTT/HTTP ingestion pipeline, logs, AI frames & command acks
    │   ├── simulatorRunner.ts         # Server-managed multi-device fleet simulator runner
    │   └── routes.ts                  # REST API routes (/api/health, /api/config/maps, /api/orgs/*, /api/telemetry/*)
    └── components/
        ├── AuthScreen.tsx             # Console operator sign-in / registration
        ├── TopBar.tsx                 # Global navigation, status drawer, notifications & user menu
        ├── Sidebar.tsx                # Hierarchical Organizations -> Profiles -> Devices sidebar
        ├── DeviceHardwareIcon.tsx     # Hardware SKU icons & display labels
        ├── DeviceDetailView.tsx       # Device Summary, Terminal, Logs, Config, Actions, Diagnostics & Location
        ├── ProfileConfigurationView.tsx # Profile release policy, MQTT/HTTP endpoints & danger zone
        ├── GisMapDashboard.tsx        # Google Maps Platform GIS fleet view (AdvancedMarker, Geofence, Trails)
        ├── MultimediaAnalyticsView.tsx# RustFS live vision frame viewer & telemetry sparklines
        ├── ReleasesOtaView.tsx        # Multi-service release registry & OTA deployment trigger
        ├── RustFSStorageView.tsx      # S3 bucket explorer & artifact upload/download
        ├── VariablesSecretsView.tsx   # Profile & device-level AES-256-GCM env/secret manager
        └── Modals.tsx                 # Create Org/Profile, Provision Device (config.json), Release & Status modals
```

---

## App & System Architecture

Edge AI Platform separates **Human Console Operations** (`Bearer` session auth) from **Edge Hardware Telemetry & Control** (`edg_dev_*` isolated device credentials) over a single Express + HTTP server hosting both REST APIs, a console WebSocket server (`/ws`), and an embedded Aedes MQTT broker (TCP `:1883` + WebSocket `/mqtt`).

```mermaid
flowchart LR
    subgraph Edge["Edge Devices & Simulator (NVIDIA Orin / Jetson / ARM64 / x86)"]
        D1["Edge Agent<br/>(edg_dev_* token)"]
    end

    subgraph Server["Edge AI Platform Server (Node.js + Express · Port 3000)"]
        MQTT["Aedes MQTT Broker<br/>TCP :1883 · WS /mqtt"]
        API["REST API & Telemetry Ingest<br/>/api/orgs/* · /api/telemetry/*"]
        WS["Console WebSocket<br/>/ws (Live Push & SSH-WS)"]
        CRYPTO["AES-256-GCM Vault<br/>& Auth Isolation"]
    end

    subgraph Data["External Data & Cloud Services"]
        PG[("Remote PostgreSQL<br/>edge_auth · edge_fleet<br/>edge_telemetry · edge_media")]
        S3[("RustFS S3 Storage<br/>OTA · Frames · Bundles")]
        GMAPS["Google Maps Platform<br/>Maps JS + AdvancedMarker"]
    end

    subgraph UI["Operator Console (React 19 + Tailwind CSS)"]
        CON["Fleet Dashboard · GIS · Terminal · Media"]
    end

    D1 -- "MQTT QoS 1 (Telemetry / Logs / Cmd Ack)" --> MQTT
    D1 -- "HTTP POST (Ingest / Media Frames)" --> API
    MQTT --> API
    API <--> CRYPTO
    API <--> PG
    API <--> S3
    API --> WS
    WS <--> CON
    CON -- "HTTPS REST (Bearer Token)" --> API
    CON -- "GMAPS_API_KEY via /api/config/maps" --> GMAPS
```

### Architectural Highlights

- **Isolated PostgreSQL Schemas (`pgSchema`)**: Tables are cleanly partitioned across four dedicated schemas (`edge_auth`, `edge_fleet`, `edge_telemetry`, `edge_media`) via Drizzle ORM to avoid collisions in shared PostgreSQL clusters.
- **Dual-Plane Authentication**:
  - **Operators** authenticate via `/api/auth/*` and receive signed HMAC session tokens (`Bearer`), scoped strictly by `organization_members` role (`owner`, `admin`, `operator`, `viewer`).
  - **Edge Nodes** authenticate exclusively with `edg_dev_*` device tokens (via `X-Device-Token` header on HTTP or MQTT password auth), which can be rotated per device without affecting operator sessions.
- **AES-256-GCM Secrets Vault**: Sensitive profile and device environment variables are encrypted at rest with `SECRETS_ENCRYPTION_KEY`, masked in console reads, and decrypted only when dispatched to authorized devices.
- **Bidirectional Real-Time Control**: Commands issued in the console (`reboot`, `restart_services`, `deploy_release`, `sync_env`, `terminal_exec`, `purge`, `shutdown`) are persisted in PostgreSQL, pushed simultaneously via MQTT QoS 1 (`org/:orgSlug/profile/:profileSlug/device/:uuid/cmd`) and HTTP polling queues, and acknowledged back to the UI over `/ws`.
- **Google Maps Platform GIS**: Runtime configuration is served securely to authenticated operators via `GET /api/config/maps` using `process.env.GMAPS_API_KEY`, rendering live `AdvancedMarker` pins, `InfoWindow` telemetry cards, geodesic breadcrumb `Polyline` trails, and toggleable `Circle` geofence rings.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, `@vis.gl/react-google-maps` |
| **Backend & API** | Node.js, Express 4, Zod validation, Multer (multipart uploads), `tsx` runtime |
| **Realtime & IoT** | Aedes embedded MQTT broker (TCP + WebSocket `/mqtt`), `mqtt` client, `ws` WebSocket server (`/ws`) |
| **Database & ORM** | PostgreSQL (`node-postgres` / `pg` connection pool), Drizzle ORM (`drizzle-orm/node-postgres`) |
| **Object Storage** | RustFS / S3-compatible storage via `@aws-sdk/client-s3` (presigned & streaming artifact/frame handling) |
| **Security** | Scrypt password hashing, HMAC-SHA256 tokens, AES-256-GCM secret encryption, SHA-256 device token hashes |

---

## How to Build

### 1. Prerequisites

- **Node.js** `>= 20.x` and **npm** (or **bun**)
- A reachable **PostgreSQL** database (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`)
- A **RustFS / S3** endpoint (`RUSTFS_ENDPOINT`, `RUSTFS_ACCESS_KEY`, `RUSTFS_SECRET_KEY`, `RUSTFS_BUCKET`) — falls back to local disk if `RUSTFS_ENDPOINT` is left empty
- A **Google Maps JavaScript API Key** (`GMAPS_API_KEY`) for the Location (GIS) map

### 2. Install & Configure Environment

```bash
git clone <your-repo-url>
cd <your-repo-directory>
npm install
cp .env.example .env
```

Edit `.env` with your environment credentials:

```env
APP_PORT=3000
MQTT_TCP_PORT=1883
SESSION_SECRET="replace-with-strong-random-secret"
SECRETS_ENCRYPTION_KEY="replace-with-32-byte-secret"

# Google Maps Platform (Maps JavaScript API enabled)
GMAPS_API_KEY="your-google-maps-api-key"

# Remote PostgreSQL
DB_HOST="your-postgres-host"
DB_PORT=5432
DB_NAME="postgres"
DB_USER="postgres"
DB_PASSWORD="your-db-password"
DB_SSL="true"

# Remote RustFS / S3
RUSTFS_ENDPOINT="https://your-rustfs-endpoint"
RUSTFS_ACCESS_KEY="your-access-key"
RUSTFS_SECRET_KEY="your-secret-key"
RUSTFS_BUCKET="edgeaiplatform"
RUSTFS_REGION="us-east-1"
RUSTFS_FORCE_PATH_STYLE="true"
```

### 3. Run Locally & Verify Build

```bash
# Start full-stack dev server (Express + Vite SPA + MQTT + WebSocket on port 3000)
npm run dev

# Typecheck & lint
npm run lint

# Build production frontend bundle (outputs to dist/)
npm run build
```

### 4. Simulate a Provisioned Edge Device (`config.json`)

After provisioning a device in the console and downloading its `config.json`, simulate live MQTT QoS 1 + HTTP telemetry, GNSS movement, logs, and AI vision frames against the running server:

```bash
npm run simulate -- --config ./path/to/device-config.json --interval 2000
# Optional finite run:
npm run simulate -- --config ./path/to/device-config.json --ticks 10 --interval 1500
```

---

## How to Deploy

### Option A: Node.js / Cloud VM (Single Process)

1. Build the Vite production bundle:
   ```bash
   npm ci
   npm run build
   ```
2. Export all production environment variables (`NODE_ENV=production`, `APP_PORT=3000`, `DB_*`, `RUSTFS_*`, `SESSION_SECRET`, `SECRETS_ENCRYPTION_KEY`, `GMAPS_API_KEY`).
3. Start the production server (`server.ts` serves `dist/` statically alongside `/api/*`, `/ws`, and `/mqtt`):
   ```bash
   NODE_ENV=production npm start
   ```
4. Place a reverse proxy (Nginx / Caddy / Cloud Load Balancer) in front of port `3000` with TLS termination and WebSocket upgrade headers enabled for `/ws` and `/mqtt`. If external hardware connects over raw MQTT TCP, also expose `MQTT_TCP_PORT` (`1883`).

### Option B: Docker / Cloud Run

```dockerfile
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production
ENV APP_PORT=3000
EXPOSE 3000 1883
CMD ["npm", "start"]
```

- Set runtime environment secrets in your Cloud Run / container secret manager (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL`, `RUSTFS_*`, `SESSION_SECRET`, `SECRETS_ENCRYPTION_KEY`, `GMAPS_API_KEY`).
- Restrict `GMAPS_API_KEY` in Google Cloud Console to your deployed domain's HTTP referrers and enable only the **Maps JavaScript API**.
- Verify deployment health via `GET /api/health` (`status: "operational"`, `databaseConnected: true`, `mapsConfigured: true`).
