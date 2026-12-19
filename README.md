# 🎭 Choreo v2.9.5

> **Modern, Real-Time Web Dashboard & Control Plane for Puppet Master & Fleet Infrastructure**

[![CI/CD Pipeline](https://github.com/halif/choreo/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/halif/choreo/actions/workflows/ci-cd.yml)
[![Release](https://img.shields.io/badge/release-v2.9.5-amber.svg)](https://github.com/halif/choreo/releases)
[![Docker](https://img.shields.io/badge/docker-ghcr.io-blue.svg)](https://github.com/halif/choreo/pkgs/container/choreo)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Puppet](https://img.shields.io/badge/puppet-7.x%20%7C%208.x-orange.svg)](https://puppet.com/)
[![React](https://img.shields.io/badge/frontend-React%2019%20%2B%20Tailwind-61dafb.svg)](https://reactjs.org/)
[![Node.js](https://img.shields.io/badge/backend-Express%20%2B%20TypeScript-green.svg)](https://nodejs.org/)

[🇷🇺 Русская версия (README_RU.md)](./README_RU.md)

---

![Choreo Web Dashboard](screens/main.jpg)

---

## 🌟 Overview

**Choreo** is an open-source, lightweight, and modern alternative to Puppet Enterprise Console and PuppetBoard. It provides system administrators and DevOps engineers with real-time observability and remote run control over Puppet Agent nodes across multiple environments (`production`, `staging`, `development`).

Featuring live Server-Sent Events (SSE), instant report ingestion via webhooks, automated Facter facts synchronization, and single-click execution of `puppet agent -t`, Choreo helps you track infrastructure state and configuration drift effortlessly.

---

## 📸 Screenshots

### 📊 Overview & Real-Time Stream
![Choreo Overview Dashboard](screens/main.jpg)

### 🖥️ Node Fleet Inventory & Quick Actions
![Node Fleet Inventory](screens/Nodes.jpg)

### ⚡ Run Performance & Resource Trends
![Performance Analytics](screens/Performance.jpg)

### 🩺 Puppet Master Server Health & Telemetry
![Server Health](screens/Health.jpg)

---

## ✨ Features

- 🔐 **Multi-User Authentication & RBAC (`admin` / `operator` / `viewer`):** Dedicated `/login` screen, salted `scrypt` password hashing, admin user management panel (**Users & Access**), server-side `403` enforcement restricting `puppet agent -t` and node/group changes to Admins & Operators, read-only Viewer mode, mandatory password change on first login, and optional webhook token security (`CHOREO_WEBHOOK_TOKEN`).
- 🌐 **Bilingual Interface & Live Language Switcher:** Instant, zero-reload switching between English and Russian with persistent preference saving in `localStorage`.
- 🩺 **Puppet Master Hardware & CPU Temperature Monitoring:** Real-time CPU temperature polling using Linux hardware thermal zones (`/sys/class/thermal`, `/sys/class/hwmon`) with dynamic ACPI modeling fallback for Docker and virtualized hosts.
- 🖥️ **Live Node Fleet Inventory:** View node statuses (`unchanged`, `changed`, `failed`, `unresponsive`), FQDN, IPs, operating systems, assigned classes, and environments.
- ⚡ **One-Click Agent Runs:** Trigger `puppet agent -t` directly on individual nodes or batch execute across the entire fleet.
- 🔍 **Native Facter 4 Ingestion & Live Sync:** Ingest structured facts directly (`facter -p --json`) with auto-detected OS distributions, network interfaces, and hardware specs.
- 📄 **Deep Report Inspection:** Inspect detailed Puppet transaction reports including resource metrics (unchanged / changed / failed), run durations, diffs, and full execution logs.
- 📋 **Reliable JSON Report Export:** One-click copy for raw Puppet reports with synchronous HTTP fallback support.
- 🔄 **Real-Time Live Event Bus:** Built-in Server-Sent Events (SSE) stream instant run progress and report ingestion without requiring manual page refreshes.
- 🏷️ **Node Groups & ENC Classification:** Manage node classifications and environment assignments from a sleek interface.
- 🐳 **Docker & CI/CD Ready:** Automated GitHub Actions pipeline with container publishing to GitHub Container Registry (GHCR).

---

## 🏗️ Architecture

```
[ Puppet Agent Nodes ]
        │
        │ 1. Catalog run & report generation / Facter facts
        ▼
[ Puppet Server / Master ]
        │
        │ 2. Webhook report processor (/api/webhook/report)
        ▼
┌────────────────────────────────────────────────────────┐
│                      CHOREO v2.9.5                     │
│                                                        │
│  [ Express API + SSE Bus ] ─── (port 3000)             │
│            ▲                                           │
│            │ JSON State & Node Inventory               │
│            ▼                                           │
│  [ React SPA + Tailwind CSS + Lucide Icons ]           │
└────────────────────────────────────────────────────────┘
```

---

## 🚀 Quick Start

### Option A: Run via Docker (Fastest) 🐳

Choreo is published directly to GitHub Container Registry:

```bash
docker run -d \
  --name choreo \
  -p 3000:3000 \
  --restart always \
  ghcr.io/halif/choreo:latest
```

Open `http://<YOUR_SERVER_IP>:3000` in your browser.

---

### Option B: Automated Systemd Service Install 🌟
If you are deploying Choreo as a system daemon on a clean Linux server (Ubuntu/Debian, CentOS/AlmaLinux/RHEL):

```bash
git clone https://github.com/halif/choreo.git
cd choreo
bash install-service.sh          # English installer
# For Russian-speaking admins:
bash install-service.ru.sh
```

Manage the service:
```bash
sudo systemctl status choreo
sudo systemctl restart choreo
sudo journalctl -u choreo -f
```

---

### Option C: Manual Installation & Development

```bash
git clone https://github.com/halif/choreo.git
cd choreo
npm install

# Production build and run:
npm run build
npm start

# Development mode (Hot-reload):
npm run dev
```

Choreo UI will be available at `http://<YOUR_SERVER_IP>:3000`.

---

## ⚙️ Configuring Puppet Server Webhook

To automatically send Puppet reports to Choreo after each agent run, configure a custom report processor on your Puppet Server.

### Step 1: Create Report Processor Script
On your Puppet Server, create `/etc/puppetlabs/puppet/choreo_report.rb`:

```ruby
require 'puppet'
require 'net/http'
require 'uri'
require 'json'
require 'time'

Puppet::Reports.register_report(:choreo) do
  desc "Send Puppet run reports to Choreo dashboard"

  def process
    uri = URI.parse("http://192.168.1.9:3000/api/reports")
    total_time = self.metrics['time'] && self.metrics['time']['total'] ? self.metrics['time']['total'].round(2) : 0.0

    res_metrics = {
      total: self.resource_statuses.size,
      unchanged: self.resource_statuses.values.count { |r| !r.changed && !r.failed },
      changed: self.resource_statuses.values.count { |r| r.changed && !r.failed },
      failed: self.resource_statuses.values.count { |r| r.failed },
      out_of_sync: self.resource_statuses.values.count { |r| r.out_of_sync }
    }

    formatted_logs = self.logs.map do |log|
      {
        level: log.level.to_s,
        message: log.message.to_s,
        source: log.source.to_s,
        time: log.time.iso8601
      }
    end

    payload = {
      certname: self.host.to_s,
      status: self.status.to_s,
      environment: self.environment.to_s,
      puppetVersion: Puppet.version.to_s,
      configuration_version: self.configuration_version.to_s,
      run_duration: total_time,
      metrics: {
        time: { total: total_time },
        resources: res_metrics
      },
      logs: formatted_logs
    }

    http = Net::HTTP.new(uri.host, uri.port)
    http.read_timeout = 5
    http.open_timeout = 5

    request = Net::HTTP::Post.new(uri.request_uri, { 'Content-Type' => 'application/json' })
    request.body = payload.to_json
    response = http.request(request)
    Puppet.info "Choreo report sent for #{self.host}: HTTP #{response.code}"
  rescue => e
    Puppet.err "Failed to send report to Choreo: #{e.class} - #{e.message}"
  end
end
```

### Step 2: Enable in `puppet.conf`
In `/etc/puppetlabs/puppet/puppet.conf` under `[master]` or `[server]`:

```ini
[master]
reports = store, choreo
```

Restart Puppet Server:
```bash
sudo systemctl restart puppetserver
```

---

## 💻 Syncing Node Facts (Facter)

To send live hardware and OS telemetry from any node to Choreo:

```bash
facter -p --json | curl -X POST http://<CHOREO_IP>:3000/api/nodes/<CERTNAME>/facts \
  -H "Content-Type: application/json" \
  -d @-
```
Or click the **"Sync Facts"** button directly inside the Node Details modal in the web interface.

---

## 🔐 Authentication & Security

Choreo includes an out-of-the-box authentication barrier to prevent unauthorized visitors from viewing your infrastructure and node operations.

### Configuration via Environment Variables:
```bash
# Enable or disable login requirement (default: true)
CHOREO_AUTH_ENABLED=true

# Administrator credentials
CHOREO_ADMIN_USER=admin
CHOREO_ADMIN_PASSWORD=admin

# Optional: secret token for Puppet Master webhook reports (X-Choreo-Token header)
CHOREO_WEBHOOK_TOKEN=
```

When running in Docker:
```bash
docker run -d \
  --name choreo \
  -p 3000:3000 \
  -e CHOREO_ADMIN_USER="opsadmin" \
  -e CHOREO_ADMIN_PASSWORD="StrongSecurePassword123!" \
  --restart always \
  ghcr.io/halif/choreo:latest
```

> **Multi-User Roles (RBAC):** Administrators can create personal accounts in the **Users & Access** tab without sharing the `admin` password:
> - **`admin`** — Full access, user & role management, `puppet agent -t`, and node/group changes.
> - **`operator`** — Can run `puppet agent -t`, sync facts, and manage nodes/groups (no user management).
> - **`viewer`** — Read-only monitoring access (cannot trigger `puppet agent -t` or change configuration).
>
> All passwords are stored as salted `scrypt` hashes in `data/choreo_auth.json`. First login with default factory credentials (`admin / admin`) requires setting a new password (min 8 characters).

> **Note:** Report submissions from Puppet Master (`/api/reports` and `/api/webhook/report`) are exempted from browser sessions to ensure continuous autonomous report ingestion.

---

## 📡 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/auth/status` | Public auth status and default password check |
| `POST` | `/api/auth/login` | Authenticate user and obtain session Bearer token |
| `POST` | `/api/auth/change-password` | Change administrator password (requires Bearer token) |
| `POST` | `/api/auth/logout` | Invalidate current session token |
| `GET` | `/api/auth/me` | Check active session and current authenticated user |
| `GET` | `/api/users` | List user accounts (Admin only) |
| `POST` | `/api/users` | Create user account with role `admin` / `operator` / `viewer` (Admin only) |
| `PUT` | `/api/users/:username` | Update user role, display name, or reset password (Admin only) |
| `DELETE` | `/api/users/:username` | Delete user account (Admin only) |
| `GET` | `/api/metrics` | Cluster health metrics, run durations, and 24h timeline |
| `GET` | `/api/nodes` | List all discovered Puppet nodes |
| `GET` | `/api/nodes/:certname` | Node facts, details, and execution history |
| `POST` | `/api/nodes/:certname/facts` | Ingest structured Facter JSON for node |
| `POST` | `/api/nodes/:certname/sync-facts` | Run local facter and refresh node telemetry |
| `GET` | `/api/reports` | List recent Puppet transaction reports |
| `GET` | `/api/reports/:id` | Fetch detailed report logs & resource stats |
| `POST` | `/api/reports` | Webhook endpoint for Puppet report submission |
| `POST` | `/api/run/:certname` | Triggers `puppet agent -t` remotely on node |
| `GET` | `/api/events` | Server-Sent Events (SSE) live event stream |

---

## 🔄 CI/CD Pipeline

The project features a continuous integration and deployment pipeline powered by GitHub Actions (`.github/workflows/ci-cd.yml`):
- **Lint & Build:** Validates TypeScript types (`tsc --noEmit`) and compiles bundles.
- **Docker Build & Push:** Automates multi-stage Docker build and pushes images to **GHCR** (`ghcr.io/halif/choreo`).
- **Automated Deploy:** Supports optional zero-downtime SSH deployments to your Puppet Master host.

---

## 🤝 Contributing

Contributions, bug reports, and feature requests are welcome!
Feel free to open an [Issue](https://github.com/halif/choreo/issues) or submit a [Pull Request](https://github.com/halif/choreo/pulls).

---

## 📝 License

This project is licensed under the [MIT License](LICENSE).
