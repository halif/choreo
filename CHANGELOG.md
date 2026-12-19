# 📋 Changelog

All notable changes to **Choreo** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [2.9.5] - 2026-12-19

### 🚀 Added
- **Multi-User Accounts & Role-Based Access Control (RBAC):**
    - Eliminated the need to share the administrator password by introducing individual user accounts persisted in `data/choreo_auth.json` (version 2 schema with automatic migration from legacy single-admin configs).
    - Three distinct access roles:
        - **`admin` (Administrator):** Full control — create/edit/delete users, reset passwords, manage roles, trigger `puppet agent -t`, and modify nodes/groups.
        - **`operator` (Puppet Operator):** Server configuration access — trigger `puppet agent -t` (single, batch, and fleet runs), sync Facter facts, enroll/edit/delete nodes, and manage groups, without access to user administration.
        - **`viewer` (User / Read-Only):** Safe monitoring mode — view dashboards, nodes, facts, reports, performance analytics, and server health. Cannot trigger `puppet agent -t` or modify server configuration.
    - Dedicated admin-only **Users & Access (`UsersView`)** tab with role summary matrix, create/edit user modal, optional forced password change on first login, password reset, and inline two-step delete confirmation.
    - Role-aware UI gating across `Header`, `OverviewView`, `NodesView`, `NodeDetailModal`, and `GroupsView`: hides privileged mutation and `puppet agent -t` controls from `viewer` accounts and displays a clear read-only banner.
    - Role badge (`admin` / `operator` / `viewer`) rendered next to the active username in the header.
    - Acting username audit context added to live SSE events when triggering `puppet agent -t` runs.
    - New admin-only user management endpoints: `GET /api/users`, `POST /api/users`, `PUT /api/users/:username`, and `DELETE /api/users/:username`.

### 🔒 Security
- **Password Hashing (`scrypt` + Per-User Salt):** All passwords are stored strictly as salted `scrypt` hashes (`salt:hash`) and verified using constant-time comparison (`crypto.timingSafeEqual`); password hashes are never exposed in API responses.
- **Server-Side RBAC Enforcement:** Added `requireRole(...)` middleware protecting all mutation and Puppet execution endpoints (`/api/run/*`, `/api/nodes/:certname/run`, `/api/nodes/run-all`, `/api/nodes` mutations, `/api/nodes/:certname/sync-facts`, `/api/facts`, `/api/groups` POST, and `/api/users/*`), returning `403 Forbidden` for unauthorized roles while keeping autonomous Puppet Master webhook reporting (`/api/reports`, `/api/webhook/report`) operational.
- **Admin Safety Guards:** Prevents administrators from deleting or demoting their own account or removing the last remaining `admin` user.
- **Session Synchronization:** Updating a user's role updates active sessions immediately; resetting another user's password invalidates their existing sessions.

### 🛠️ Fixed
- **Forced Password Change Modal (`ChangePasswordModal`):** Only prefills the factory `admin` password hint when resetting the default `admin` account, avoiding confusion for newly created users required to change temporary passwords.
- **API Client Error Handling:** Switched `triggerNodeRun` and mutation calls to surface server JSON errors (including `403 Forbidden`) cleanly via `parseJsonSafe` and toast notifications, without logging out read-only users.
- **Localization:** Added full English and Russian translations for user management, RBAC role descriptions, read-only notices, and permission error messages.

---

## [2.9.0] - 2026-12-05

### 🚀 Added
- **Built-in Dashboard Authentication & Access Protection:**
    - Dedicated `/login` authentication screen with Choreo branding, password visibility toggle, and instantaneous EN/RU language switcher.
    - Token-based session authentication with `Authorization: Bearer` headers on all API requests and SSE live event streams (`/api/events?token=...`).
    - Global route protection on `/api/*` with seamless exemption for Puppet Master webhook reports (`/api/reports` and `/api/webhook/report`), keeping background catalog reporting fully functional.
    - **Mandatory Default Password Change:** Automatic detection of factory credentials (`admin / admin`). On first login, a non-dismissible security modal (`ChangePasswordModal`) requires the administrator to set a strong custom password (minimum 8 characters, cannot be `admin`) before accessing the dashboard.
    - Persistent credential configuration saved securely to `data/choreo_auth.json`.
    - Header profile badge displaying active administrator username, role indicator, voluntary password change button (`KeyRound`), and one-click Logout button.
    - Environment variable configuration via `CHOREO_AUTH_ENABLED`, `CHOREO_ADMIN_USER`, `CHOREO_ADMIN_PASSWORD`, and optional `CHOREO_WEBHOOK_TOKEN` (`X-Choreo-Token` header verification).
    - New authentication API endpoints: `GET /api/auth/status`, `GET /api/auth/me`, `POST /api/auth/login`, `POST /api/auth/change-password`, and `POST /api/auth/logout`.
- **Clean Production-Ready Inventory:**
    - Removed built-in demo/mock nodes, sample reports, and demo-only node groups so dashboards start clean and display only real infrastructure nodes.
- **Separate EN / RU Systemd Installers (`install-service.sh` & `install-service.ru.sh`):**
    - Split automated systemd installer into dedicated English (`install-service.sh`) and Russian (`install-service.ru.sh`) scripts with localized inline comments, step outputs, first-login credential hints, and automatic `.env` loading via `EnvironmentFile`.

### 🛠️ Fixed
- **Session Expiry & Healthcheck Reliability:**
    - Added global `401 Unauthorized` session handling (`choreo-unauthorized` event) to automatically return users to the login screen when a session expires or the server restarts.
    - Updated `Dockerfile` `HEALTHCHECK` endpoint from protected `/api/metrics` to public `/api/auth/status`.
    - Updated empty-state rendering across Overview (`0` counts & neutral donut state) and Performance Analytics (`0.00s` metrics) when no nodes are enrolled yet.
- **Localization:**
    - Added English and Russian dictionary mappings for login, password validation rules, forced password change prompts, and empty states.

---

## [2.8.5] - 2026-10-28

### 🚀 Added
- **Puppet Master CPU Temperature & Hardware Telemetry:**
    - Integrated real-time CPU temperature polling in **Server Health** view reading Linux thermal zones (`/sys/class/thermal/thermal_zone*/temp`) and hardware monitors (`/sys/class/hwmon/hwmon*/temp*_input`).
    - Automatic ACPI thermal modeling fallback for virtual machines (KVM, VMware, Proxmox) and Docker containerized deployments based on active CPU load average.
    - Dedicated **CPU Temp** KPI card in the Server Health strip with color-coded temperature thresholds (Optimal < 68°C, Warm 68-82°C, Critical > 82°C).
    - Comprehensive **Host Hardware & Puppet Master Telemetry** panel displaying vCPU cores, architecture, 1/5/15m load averages, physical RAM allocation (Total, Free, Used), and active sensor source.
    - Historical CPU temperature tracking integrated into 30-minute metric timelines.

### 🛠️ Fixed
- **Robust Server Health & Report Processing (`server.ts`):**
    - Integrated native `fs` module sensor reads without external shell dependencies.
    - Added `sanitizeLogTime` safeguard ensuring non-standard log timestamps in Puppet Webhook reports parse cleanly without `Invalid Date` anomalies.
    - Harmonized agent execution endpoints (`/api/run/:certname` and `/api/nodes/:certname/run`).
    - Exposed accurate memory allocations (`totalMemMB`, `freeMemMB`, `usedMemMB`) and processor core count (`numCpus`) in `/api/server-health`.
- **Localization:**
    - Added English and Russian dictionary mappings for thermal metrics and hardware status badges.

---

## [2.7.0] - 2026-10-23

### 🚀 Added
- **Full Internationalization (i18n) & Bilingual Support:**
    - Added interactive in-app language switcher (`[ 🌐 EN | RU ]`) in the top navigation header for instantaneous, zero-reload switching.
    - Comprehensive English and Russian localization across all core views:
        - **Overview:** KPI cards, live telemetry stream, health status distributions, and alert banners.
        - **Node Fleet Inventory:** Status badges (`In Sync` / `В норме`, `Changed` / `Изменен`, `Failed` / `Сбой`, `Unresponsive` / `Не отвечает`), environment selectors, and search filters.
        - **Reports Inspection:** Transaction details, execution logs, diff viewers, and JSON copy actions.
        - **Performance Analytics & JVM Health:** Execution duration graphs, timing phase breakdowns, and Master telemetry.
        - **ENC Node Groups & Webhook Setup:** Modals for node enrollment, class assignments, and curl simulation commands.
    - Persistent user preference saved in browser `localStorage` (`choreo_lang`) with automatic browser language fallback.
- **Puppet Master CPU Temperature & Hardware Telemetry:**
    - Integrated real-time CPU temperature monitoring in **Server Health** view reading Linux thermal sensors (`/sys/class/thermal`, `/sys/class/hwmon`) with dynamic ACPI thermal modeling fallback for virtualized/Docker hosts.
    - Added dedicated **CPU Temp** KPI card with color-coded status badges (Optimal / Warm / Critical).
    - Added **Host Hardware & Puppet Master Telemetry** section displaying vCPU cores, load averages, memory consumption, and thermal sensor sources.
- **High-Resolution Interface Documentation:**
    - Added screenshot previews to `README.md` and `README.ru.md` showcasing the main dashboard, node inventory, run performance, and server health.

### 🛠️ Fixed
- **Markdown Formatting & Linter Compatibility:**
    - Replaced inline HTML tags (`<p align="center">`, `style="..."`) with standard native Markdown image references to resolve MD033 and HTML5 obsolete attribute warnings.
    - Structured documentation images into clean, responsive sections avoiding unicode width table formatting issues.
- **Reliable Report Export:**
    - Hardened synchronous clipboard copying for Puppet JSON transaction reports under non-HTTPS local networks.

---

## [2.6.5] - 2026-10-10

### 🚀 Added
- **Run Performance Analytics View:**
    - Dedicated **Run Performance** tab inspired by OpenVox Control Center.
    - 4 Key performance indicators: **Avg Run**, **Max Run**, **Min Run**, and **Failed Runs** counter.
    - Interactive **Run Duration Trends** area chart with Recharts visualizing execution spikes over time.
    - **Timing Phase Breakdown** bar chart: isolates master catalog compilation time, package installs, file synchronizations, and service states.
    - **Top Slowest Nodes** rankings table with direct one-click navigation to node telemetry and full transaction reports.
- **Brand Identity & Favicon:**
    - Added vector `favicon.svg` with high-resolution amber gradient and signature `C` badge.
    - Embedded SVG & Apple touch icon references in `index.html`.
- **Hardened GitHub Actions CI/CD Pipeline:**
    - Integrated automated container **Smoke Test** that boots the newly created Docker container and verifies `/api/metrics` health check before registry publication.
    - Added automated security audit jobs (`npm audit` & Aqua Security's **Trivy** vulnerability scanner).
    - Automated Multi-stage Docker builds pushed to GitHub Container Registry (`ghcr.io/halif/choreo`).

### 🛠️ Fixed
- **Synchronous Report Clipboard Copy:**
    - Fixed clipboard copying failures over insecure local HTTP networks (`http://192.168.x.x:3000`) by implementing a synchronous DOM textarea selection fallback alongside `navigator.clipboard`.
    - Added visual copy confirmation badge and toast notification.
- **Facter 4 Ingestion:** Fixed certname resolution when piping `facter -p --json` into `/api/nodes/:certname/facts`.

---

## [2.6.0] - 2026-10-02

### 🚀 Added
- **Automated Service Installer (`install-service.sh`):**
    - Interactive terminal installer with rich ANSI colors and ASCII branding.
    - Automatic detection and setup of Node.js 20 LTS via official NodeSource repository (fixes incompatibility on legacy OS distributions like Ubuntu 20.04/CentOS).
    - Automatically provisions `/etc/systemd/system/choreo.service`, enables and launches the systemd daemon.
- **Enhanced Puppet Report Processor (`choreo.rb`):**
    - Added strict ISO-8601 timestamps (`l.time.iso8601`) for all log events.
    - Extracted real resource counters (`total`, `unchanged`, `changed`, `failed`, `out_of_sync`) from Puppet report payload.
    - Rounded run execution durations to 2 decimal places (`.round(2)`).

### 🛠️ Fixed
- **`Invalid Date` in Agent Execution Logs:** Fixed parsing failure in `ReportDetailModal` by introducing safe fallback formatting and ISO timestamps in the report ingestion pipeline.
- **Run Duration Precision:** Cleaned up excessive floating point decimal strings (e.g., `3.287815292s`) to a crisp `3.29s прогон`.
- **Node.js Backward Compatibility:** Replaced optional chaining syntax in server bundle for seamless execution across different Node.js environments.

---

## [2.5.0] - 2026-09-26

### 🚀 Added
- **Direct Report Access in Inventory (`NodesView`):** Added `FileText` action button (`📄`) next to the run trigger (`▶`), allowing instant navigation to the transaction report for any Puppet node.
- **Smart Failsafe Report Binding:** Automated fallback that correlates reports by certname or short hostname if explicit IDs were temporarily unmapped.
- **Unified Webhook Handling:** Structured report storage supporting both `/api/webhook/report` and `/api/reports`.

### 🛠️ Fixed
- **Timestamp & Duration Parsing:** Fixed `NaN д назад` / `Invalid Date` errors by supporting ISO strings, Unix timestamps (seconds & milliseconds), and Puppet native time metrics.
- **Node-to-Report Linkage (`latestReportId`):** In `server.ts`, mapped `latestReportId`, `lastRun`, and `runDuration` directly to inventory nodes upon incoming webhook reports and manual agent executions.
- **Field Consistency:** Harmonized duration fields (`run_duration` and `runDuration`) across API schemas, frontend views, and SSE live streams.

---

## [2.4.0] - Prior Release
- Initial implementation of SSE live event bus.
- Real-time fleet overview dashboard with node status distribution.
- Remote agent execution support (`puppet agent -t`).
