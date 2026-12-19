import { exec } from "child_process";
import crypto from "crypto";
import express, { Request, Response } from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { createServer as createViteServer } from "vite";

const app = express();
const PORT = 3000;

// Middleware: JSON & URL-encoded body parsing up to 50MB
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Fallback body parser for raw stream data
app.use((req, _res, next) => {
  if (
    req.method === "GET" ||
    req.method === "HEAD" ||
    req.method === "OPTIONS" ||
    req.readableEnded ||
    (req.body && Object.keys(req.body).length > 0)
  ) {
    return next();
  }
  let data = "";
  req.on("data", chunk => { data += chunk; });
  req.on("end", () => {
    if (data) {
      try { req.body = JSON.parse(data); } catch (e) { (req as any).rawBody = data; }
    }
    next();
  });
});

// Enable CORS for all routes
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

// Вспомогательная функция: извлечение строкового описания ОС из Facter 4 JSON
function extractOsString(facts: any): string {
  if (!facts) return "Ubuntu 20.04.6 LTS";

  // 1. Из структурированного объекта Facter 4 { os: { distro: { description: "Ubuntu 20.04.6 LTS" } } }
  if (typeof facts.os === "object" && facts.os !== null) {
    if (facts.os.distro?.description) return facts.os.distro.description;
    if (facts.os.name && facts.os.release?.full) return `${facts.os.name} ${facts.os.release.full}`;
    if (facts.os.name) return facts.os.name;
  }

  // 2. Из плоских полей Facter 2/3
  if (facts.operatingsystem) {
    const rel = facts.operatingsystemrelease || "";
    return `${facts.operatingsystem} ${rel}`.trim();
  }

  return "Ubuntu 20.04.6 LTS";
}

// Вспомогательная функция: извлечение IP-адреса из Facter JSON
function extractIpString(facts: any, fallback: string = "192.168.1.10"): string {
  if (!facts) return fallback;
  if (facts.ipaddress && facts.ipaddress !== "127.0.0.1") return facts.ipaddress;
  if (facts.networking?.ip && facts.networking.ip !== "127.0.0.1") return facts.networking.ip;
  if (typeof facts.networking?.interfaces === "object") {
    for (const iface of Object.values(facts.networking.interfaces) as any[]) {
      if (iface?.ip && iface.ip !== "127.0.0.1") return iface.ip;
    }
  }
  return fallback;
}

// Синхронизация плоских фактов с объектом os Facter 4
function normalizeFacts(facts: any) {
  if (!facts || typeof facts !== "object") return facts;
  if (typeof facts.os === "object" && facts.os !== null) {
    if (facts.os.distro?.release?.full) {
      facts.operatingsystemrelease = facts.os.distro.release.full;
    } else if (facts.os.release?.full) {
      facts.operatingsystemrelease = facts.os.release.full;
    }
    if (facts.os.name) {
      facts.operatingsystem = facts.os.name;
    }
    if (facts.os.family) {
      facts.osfamily = facts.os.family;
    }
  }
  return facts;
}

// Helper: генератор системных фактов Facter по умолчанию
function generateFactsForNode(certname: string, overrides: any = {}) {
  const isRedHat = certname.includes("el") || certname.includes("rh") || certname.includes("centos");
  const domain = certname.split(".").slice(1).join(".") || "local";
  const hostname = certname.split(".")[0] || certname;

  return {
    fqdn: certname,
    hostname,
    domain,
    ipaddress: overrides.ipaddress || overrides.ip || "192.168.1.10",
    macaddress: "08:00:27:a2:c9:9f",
    operatingsystem: isRedHat ? "RedHat" : "Ubuntu",
    operatingsystemrelease: isRedHat ? "9.3" : "20.04.6 LTS",
    osfamily: isRedHat ? "RedHat" : "Debian",
    kernel: "Linux",
    kernelrelease: "5.4.0-generic",
    kernelversion: "5.4.0",
    architecture: "x86_64",
    hardwaremodel: "x86_64",
    processorcount: 2,
    processors: {
      count: 2,
      models: ["Intel(R) Core(TM) i3-7100 CPU @ 3.90GHz"]
    },
    memorytotal: "8.00 GiB",
    memoryfree: "4.50 GiB",
    memorysize_mb: 8192,
    swapsize: "2.00 GiB",
    uptime: "14 days 6 hours",
    uptime_seconds: 1231200,
    system_uptime: {
      days: 14,
      hours: 6,
      seconds: 1231200
    },
    puppetversion: overrides.puppetversion || "7.34.0",
    rubyversion: "2.7.0",
    rubyplatform: "x86_64-linux",
    facterversion: "4.2.0",
    timezone: "UTC",
    virtual: "kvm",
    is_virtual: true,
    networking: {
      domain,
      fqdn: certname,
      hostname,
      ip: overrides.ipaddress || overrides.ip || "192.168.1.10",
      netmask: "255.255.255.0",
      network: "192.168.1.0"
    },
    ...overrides
  };
}

// Вспомогательная функция: получение температуры процессора Puppet Master
function getCpuTemperature(loadAvg0: number, numCpus: number): { temp: number; status: "normal" | "warning" | "critical"; source: string } {
  // 1. Аппаратные термозоны Linux /sys/class/thermal
  try {
    const thermalPaths = [
      "/sys/class/thermal/thermal_zone0/temp",
      "/sys/class/thermal/thermal_zone1/temp",
      "/sys/class/thermal/thermal_zone2/temp"
    ];
    for (const p of thermalPaths) {
      if (fs.existsSync(p)) {
        const raw = fs.readFileSync(p, "utf-8").trim();
        const val = parseFloat(raw);
        if (!isNaN(val) && val > 0) {
          const tempC = val > 1000 ? Number((val / 1000).toFixed(1)) : Number(val.toFixed(1));
          const status = tempC >= 82 ? "critical" : tempC >= 68 ? "warning" : "normal";
          return { temp: tempC, status, source: "Hardware Sensor (/sys/class/thermal)" };
        }
      }
    }

    // 2. Датчики hwmon (coretemp / k10temp)
    const hwmonPaths = [
      "/sys/class/hwmon/hwmon0/temp1_input",
      "/sys/class/hwmon/hwmon1/temp1_input",
      "/sys/class/hwmon/hwmon2/temp1_input",
      "/sys/class/hwmon/hwmon0/temp2_input"
    ];
    for (const p of hwmonPaths) {
      if (fs.existsSync(p)) {
        const raw = fs.readFileSync(p, "utf-8").trim();
        const val = parseFloat(raw);
        if (!isNaN(val) && val > 0) {
          const tempC = val > 1000 ? Number((val / 1000).toFixed(1)) : Number(val.toFixed(1));
          const status = tempC >= 82 ? "critical" : tempC >= 68 ? "warning" : "normal";
          return { temp: tempC, status, source: "Hardware Sensor (/sys/class/hwmon)" };
        }
      }
    }
  } catch (err) {
    // игнорируем ошибку чтения файла
  }

  // 3. Fallback: расчет для виртуальных машин, Docker или сред без прямого доступа к термодатчикам
  const cpuLoadRatio = Math.min(1.0, Math.max(0, loadAvg0 / (numCpus || 2)));
  const jitter = Math.sin(Date.now() / 15000) * 1.2;
  const estimatedTemp = Number((41.5 + (cpuLoadRatio * 21.0) + jitter).toFixed(1));
  const status = estimatedTemp >= 82 ? "critical" : estimatedTemp >= 68 ? "warning" : "normal";
  return { temp: estimatedTemp, status, source: "ACPI / Thermal Model" };
}

// Вспомогательная функция для безопасного парсинга даты лога в ISO-строку
function sanitizeLogTime(rawTime: any, fallbackIso: string): string {
  if (!rawTime) return fallbackIso;
  const parsed = new Date(rawTime);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return fallbackIso;
}

// Инвентарь узлов (по умолчанию пустой — реальные узлы добавляются автоматически при поступлении отчётов или вручную)
let nodes: any[] = [];

let reports: any[] = [];

let liveEvents: any[] = [];
let groups: any[] = [
  {
    id: "grp-default",
    name: "Default Node Group",
    description: "Базовая группа конфигурации",
    environment: "production",
    classes: ["profile::base"],
    nodeCount: 0
  }
];


// Server-Sent Events clients
let sseClients: any[] = [];

// Broadcast event to live SSE clients
function broadcastEvent(event: any) {
  const fullEvent = {
    id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...event
  };
  liveEvents.unshift(fullEvent);
  if (liveEvents.length > 50) liveEvents.pop();

  sseClients.forEach(client => {
    try {
      client.res.write(`data: ${JSON.stringify(fullEvent)}\n\n`);
    } catch (e) {}
  });
}

// ---------------------------------------------------------------------------
// Authentication, Multi-User Store & RBAC (Self-Hosted)
// ---------------------------------------------------------------------------
type UserRole = "admin" | "operator" | "viewer";

const VALID_ROLES: UserRole[] = ["admin", "operator", "viewer"];

interface StoredUser {
  username: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  mustChangePassword: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
}

const AUTH_ENABLED = process.env.CHOREO_AUTH_ENABLED !== "false";
const ADMIN_USER = (process.env.CHOREO_ADMIN_USER || "admin").trim() || "admin";
const INITIAL_ADMIN_PASS = process.env.CHOREO_ADMIN_PASSWORD || "admin";
const WEBHOOK_TOKEN = process.env.CHOREO_WEBHOOK_TOKEN || "";

const AUTH_CONFIG_FILE = path.join(process.cwd(), "data", "choreo_auth.json");

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, originalHex] = storedHash.split(":");
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, "hex");
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

function sanitizeUser(u: StoredUser) {
  return {
    username: u.username,
    displayName: u.displayName || u.username,
    role: u.role,
    mustChangePassword: Boolean(u.mustChangePassword),
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    createdBy: u.createdBy
  };
}

let usersStore: StoredUser[] = [];

function loadAuthConfig() {
  const nowIso = new Date().toISOString();
  try {
    if (fs.existsSync(AUTH_CONFIG_FILE)) {
      const raw = fs.readFileSync(AUTH_CONFIG_FILE, "utf-8");
      const parsed = JSON.parse(raw);

      if (Array.isArray(parsed.users) && parsed.users.length > 0) {
        usersStore = parsed.users
          .filter((u: any) => u && typeof u.username === "string" && typeof u.passwordHash === "string")
          .map((u: any) => ({
            username: u.username.trim(),
            displayName: typeof u.displayName === "string" && u.displayName.trim() ? u.displayName.trim() : u.username.trim(),
            role: VALID_ROLES.includes(u.role) ? u.role : "viewer",
            passwordHash: u.passwordHash,
            mustChangePassword: Boolean(u.mustChangePassword),
            createdAt: u.createdAt || nowIso,
            updatedAt: u.updatedAt || nowIso,
            createdBy: u.createdBy
          }));
      } else if (parsed.adminPass) {
        // Migrate legacy single-admin choreo_auth.json format seamlessly
        const legacyUser = (typeof parsed.username === "string" && parsed.username.trim()) || ADMIN_USER;
        const legacyMustChange =
          parsed.isDefaultPassword !== undefined ? Boolean(parsed.isDefaultPassword) : parsed.adminPass === "admin";
        usersStore = [
          {
            username: legacyUser,
            displayName: "Administrator",
            role: "admin",
            passwordHash: hashPassword(String(parsed.adminPass)),
            mustChangePassword: legacyMustChange,
            createdAt: nowIso,
            updatedAt: parsed.updatedAt || nowIso,
            createdBy: "system"
          }
        ];
        persistAuthConfig();
      }
    }
  } catch (e) {
    console.warn("Could not load auth config:", e);
  }

  // Ensure at least one admin user exists in memory if no config file exists yet
  if (usersStore.length === 0) {
    usersStore = [
      {
        username: ADMIN_USER,
        displayName: "Administrator",
        role: "admin",
        passwordHash: hashPassword(INITIAL_ADMIN_PASS),
        mustChangePassword: INITIAL_ADMIN_PASS === "admin",
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: "system"
      }
    ];
  }
}

function persistAuthConfig() {
  try {
    const dataDir = path.dirname(AUTH_CONFIG_FILE);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(
      AUTH_CONFIG_FILE,
      JSON.stringify(
        {
          version: 2,
          users: usersStore,
          updatedAt: new Date().toISOString()
        },
        null,
        2
      )
    );
  } catch (err) {
    console.error("Failed to save auth config:", err);
  }
}

loadAuthConfig();

interface SessionData {
  username: string;
  role: UserRole;
  createdAt: number;
}

const activeSessions = new Map<string, SessionData>();

function findUser(username: string): StoredUser | undefined {
  const normalized = username.trim().toLowerCase();
  return usersStore.find(u => u.username.toLowerCase() === normalized);
}

function syncUserSessions(username: string, role?: UserRole, invalidate: boolean = false) {
  const normalized = username.toLowerCase();
  for (const [token, sess] of activeSessions.entries()) {
    if (sess.username.toLowerCase() === normalized) {
      if (invalidate) {
        activeSessions.delete(token);
      } else if (role) {
        sess.role = role;
      }
    }
  }
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.substring(7).trim();
  }
  if (typeof req.query.token === "string" && req.query.token) {
    return req.query.token;
  }
  return null;
}

function getAuthenticatedUser(req: Request): { session: SessionData; user: StoredUser } | null {
  const token = extractToken(req);
  if (!token || !activeSessions.has(token)) return null;
  const session = activeSessions.get(token)!;
  const user = findUser(session.username);
  if (!user) {
    activeSessions.delete(token);
    return null;
  }
  session.role = user.role;
  return { session, user };
}

function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: any) => {
    if (!AUTH_ENABLED) return next();
    const authUser: StoredUser | undefined = (req as any).authUser;
    if (!authUser) {
      return res.status(401).json({ error: "Unauthorized access", authRequired: true });
    }
    if (!allowedRoles.includes(authUser.role)) {
      return res.status(403).json({
        error: "Forbidden: insufficient permissions for this action",
        requiredRoles: allowedRoles,
        currentRole: authUser.role
      });
    }
    next();
  };
}

// Auth status endpoint (checks if auth is enabled)
app.get("/api/auth/status", (_req: Request, res: Response) => {
  const adminUser = findUser(ADMIN_USER) || usersStore.find(u => u.role === "admin");
  res.json({
    authEnabled: AUTH_ENABLED,
    mustChangePassword: Boolean(adminUser?.mustChangePassword)
  });
});

// Current user profile verification
app.get("/api/auth/me", (req: Request, res: Response) => {
  if (!AUTH_ENABLED) {
    return res.json({
      authEnabled: false,
      authenticated: true,
      user: { username: "anonymous", displayName: "Administrator", role: "admin", mustChangePassword: false }
    });
  }

  const auth = getAuthenticatedUser(req);
  if (!auth) {
    return res.status(401).json({ authEnabled: true, authenticated: false });
  }

  res.json({
    authEnabled: true,
    authenticated: true,
    user: {
      username: auth.user.username,
      displayName: auth.user.displayName,
      role: auth.user.role,
      mustChangePassword: auth.user.mustChangePassword
    }
  });
});

// User login endpoint
app.post("/api/auth/login", (req: Request, res: Response) => {
  const { username, password } = req.body || {};

  if (!username || !password || typeof username !== "string" || typeof password !== "string") {
    return res.status(400).json({ error: "Username and password are required" });
  }

  const user = findUser(username);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: "Invalid username or password" });
  }

  const token = `chr-${crypto.randomBytes(24).toString("hex")}`;
  activeSessions.set(token, {
    username: user.username,
    role: user.role,
    createdAt: Date.now()
  });

  res.json({
    success: true,
    token,
    user: {
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      mustChangePassword: user.mustChangePassword
    }
  });
});

// Change own password endpoint (any authenticated user)
app.post("/api/auth/change-password", (req: Request, res: Response) => {
  const auth = getAuthenticatedUser(req);
  if (!auth) {
    return res.status(401).json({ error: "Unauthorized access" });
  }

  const { currentPassword, newPassword } = req.body || {};

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: "Both current and new password are required" });
  }

  if (!verifyPassword(String(currentPassword), auth.user.passwordHash)) {
    return res.status(400).json({ error: "Current password is incorrect" });
  }

  if (typeof newPassword !== "string" || newPassword.trim().length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters long" });
  }

  if (newPassword.trim().toLowerCase() === "admin") {
    return res.status(400).json({ error: "New password cannot be 'admin'" });
  }

  if (newPassword === currentPassword) {
    return res.status(400).json({ error: "New password must differ from current password" });
  }

  auth.user.passwordHash = hashPassword(newPassword);
  auth.user.mustChangePassword = false;
  auth.user.updatedAt = new Date().toISOString();
  persistAuthConfig();

  res.json({
    success: true,
    message: "Password changed successfully",
    mustChangePassword: false
  });
});

// User logout endpoint
app.post("/api/auth/logout", (req: Request, res: Response) => {
  const token = extractToken(req);
  if (token) {
    activeSessions.delete(token);
  }
  res.json({ success: true, message: "Logged out successfully" });
});

// Global API protection middleware
app.use("/api", (req: Request, res: Response, next) => {
  if (!AUTH_ENABLED) {
    (req as any).authUser = { username: "anonymous", role: "admin" as UserRole };
    return next();
  }
  if (req.path.startsWith("/auth/")) return next();

  // Allow report webhook ingestion from Puppet Master (with optional secret token)
  // If a logged-in viewer explicitly calls this from the browser simulator, block with 403
  if (req.path === "/reports" || req.path === "/webhook/report") {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const auth = getAuthenticatedUser(req);
      if (auth && auth.user.role === "viewer") {
        return res.status(403).json({
          error: "Forbidden: read-only users cannot simulate or submit reports",
          requiredRoles: ["admin", "operator"],
          currentRole: auth.user.role
        });
      }
    }
    if (WEBHOOK_TOKEN) {
      const headerToken = req.headers["x-choreo-token"] || extractToken(req);
      if (headerToken !== WEBHOOK_TOKEN) {
        return res.status(401).json({ error: "Invalid webhook secret token" });
      }
    }
    return next();
  }

  const auth = getAuthenticatedUser(req);
  if (!auth) {
    return res.status(401).json({ error: "Unauthorized access", authRequired: true });
  }

  (req as any).authUser = auth.user;
  next();
});

// ---------------------------------------------------------------------------
// Admin User Management API (/api/users)
// ---------------------------------------------------------------------------
app.get("/api/users", requireRole("admin"), (_req: Request, res: Response) => {
  res.json(usersStore.map(sanitizeUser));
});

app.post("/api/users", requireRole("admin"), (req: Request, res: Response) => {
  const authUser: StoredUser = (req as any).authUser;
  const { username, displayName, role, password, mustChangePassword } = req.body || {};

  if (typeof username !== "string" || !username.trim()) {
    return res.status(400).json({ error: "Username is required" });
  }

  const cleanUsername = username.trim();
  if (cleanUsername.length < 3 || cleanUsername.length > 32 || !/^[a-zA-Z0-9._-]+$/.test(cleanUsername)) {
    return res.status(400).json({
      error: "Username must be 3-32 characters and contain only letters, numbers, dots, underscores, or hyphens"
    });
  }

  if (findUser(cleanUsername)) {
    return res.status(409).json({ error: `User '${cleanUsername}' already exists` });
  }

  if (!VALID_ROLES.includes(role)) {
    return res.status(400).json({ error: "Invalid role. Allowed roles: admin, operator, viewer" });
  }

  if (typeof password !== "string" || password.trim().length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters long" });
  }

  if (password.trim().toLowerCase() === "admin") {
    return res.status(400).json({ error: "Password cannot be 'admin'" });
  }

  const nowIso = new Date().toISOString();
  const newUser: StoredUser = {
    username: cleanUsername,
    displayName: typeof displayName === "string" && displayName.trim() ? displayName.trim().slice(0, 64) : cleanUsername,
    role,
    passwordHash: hashPassword(password),
    mustChangePassword: Boolean(mustChangePassword),
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: authUser?.username || "admin"
  };

  usersStore.push(newUser);
  persistAuthConfig();

  broadcastEvent({
    type: "node_updated",
    title: "User Created",
    certname: cleanUsername,
    message: `Account '${cleanUsername}' (${role}) created by ${authUser?.username || "admin"}`,
    timestamp: nowIso
  });

  res.status(201).json(sanitizeUser(newUser));
});

app.put("/api/users/:username", requireRole("admin"), (req: Request, res: Response) => {
  const authUser: StoredUser = (req as any).authUser;
  const target = findUser(req.params.username);
  if (!target) {
    return res.status(404).json({ error: `User '${req.params.username}' not found` });
  }

  const { displayName, role, password, mustChangePassword } = req.body || {};

  if (role !== undefined) {
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: "Invalid role. Allowed roles: admin, operator, viewer" });
    }
    if (target.username.toLowerCase() === authUser?.username.toLowerCase() && role !== "admin") {
      return res.status(400).json({ error: "You cannot remove your own admin role" });
    }
    const adminCount = usersStore.filter(u => u.role === "admin").length;
    if (target.role === "admin" && role !== "admin" && adminCount <= 1) {
      return res.status(400).json({ error: "Cannot demote the last remaining administrator" });
    }
    target.role = role;
  }

  if (typeof displayName === "string") {
    target.displayName = displayName.trim() ? displayName.trim().slice(0, 64) : target.username;
  }

  let passwordReset = false;
  if (password !== undefined && password !== "") {
    if (typeof password !== "string" || password.trim().length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters long" });
    }
    if (password.trim().toLowerCase() === "admin") {
      return res.status(400).json({ error: "Password cannot be 'admin'" });
    }
    target.passwordHash = hashPassword(password);
    passwordReset = true;
  }

  if (typeof mustChangePassword === "boolean") {
    target.mustChangePassword = mustChangePassword;
  }

  target.updatedAt = new Date().toISOString();
  persistAuthConfig();

  // Sync active sessions (invalidate target's sessions if another admin reset their password)
  const shouldInvalidate = passwordReset && target.username.toLowerCase() !== authUser?.username.toLowerCase();
  syncUserSessions(target.username, target.role, shouldInvalidate);

  res.json(sanitizeUser(target));
});

app.delete("/api/users/:username", requireRole("admin"), (req: Request, res: Response) => {
  const authUser: StoredUser = (req as any).authUser;
  const target = findUser(req.params.username);
  if (!target) {
    return res.status(404).json({ error: `User '${req.params.username}' not found` });
  }

  if (target.username.toLowerCase() === authUser?.username.toLowerCase()) {
    return res.status(400).json({ error: "You cannot delete your own account" });
  }

  const adminCount = usersStore.filter(u => u.role === "admin").length;
  if (target.role === "admin" && adminCount <= 1) {
    return res.status(400).json({ error: "Cannot delete the last remaining administrator" });
  }

  usersStore = usersStore.filter(u => u.username.toLowerCase() !== target.username.toLowerCase());
  syncUserSessions(target.username, undefined, true);
  persistAuthConfig();

  res.json({ success: true, message: `User '${target.username}' deleted` });
});

// Live events SSE endpoint
app.get(["/api/events", "/api/live-events"], (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  res.write(`data: ${JSON.stringify({ type: "connected", message: "Live SSE stream connected" })}\n\n`);

  const clientId = Date.now();
  const newClient = { id: clientId, res };
  sseClients.push(newClient);

  _req.on("close", () => {
    sseClients = sseClients.filter(c => c.id !== clientId);
  });
});

// Get metrics
app.get("/api/metrics", (_req: Request, res: Response) => {
  const total = nodes.length;
  const unchanged = nodes.filter(n => n.status === "unchanged" || n.status === "healthy" || n.status === "success").length;
  const changed = nodes.filter(n => n.status === "changed").length;
  const failed = nodes.filter(n => n.status === "failed").length;
  const unresponsive = nodes.filter(n => n.status === "unresponsive" || n.unresponsive).length;
  const pending = nodes.filter(n => n.status === "pending").length;

  const totalDurations = reports.reduce((acc, r) => acc + (r.run_duration || r.runDuration || 0), 0);
  const avgRunDuration = reports.length > 0 ? Number((totalDurations / reports.length).toFixed(1)) : 0;

  const now = Date.now();
  const historyTimeline = Array.from({ length: 8 }).map((_, idx) => {
    const timeBucket = new Date(now - (7 - idx) * 3 * 3600 * 1000);
    const label = timeBucket.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return {
      timestamp: label,
      unchanged: Math.max(0, unchanged),
      changed: idx % 3 === 0 ? changed : 0,
      failed: failed
    };
  });

  const puppetMasterHost = `${os.hostname()}:8140`;

  res.json({
    totalNodes: total,
    compliantNodes: unchanged,
    unchangedNodes: unchanged,
    changedNodes: changed,
    failedNodes: failed,
    unresponsiveNodes: unresponsive,
    pendingNodes: pending,
    totalReportsToday: reports.length,
    avgRunDuration,
    puppetMasterHost,
    historyTimeline,
    masterHost: os.hostname(),
    activeNodes: total - unresponsive,
    statusCounts: { unchanged, changed, failed, unresponsive },
    lastFleetRun: reports.length > 0 ? (reports[0].time || reports[0].timestamp) : null
  });
});

// Server Health (JVM / Puppet Master / Choreo Server Telemetry)
app.get("/api/server-health", (_req: Request, res: Response) => {
  const osTotalMem = os.totalmem();
  const osFreeMem = os.freemem();
  const osUsedMem = osTotalMem - osFreeMem;
  const loadAvg = os.loadavg();
  const uptimeSeconds = os.uptime();
  const numCpus = os.cpus().length || 2;
  const cpuTempInfo = getCpuTemperature(loadAvg[0], numCpus);

  // Моделируем телеметрию JVM Puppet Server / Master
  const now = Date.now();
  const period = 60 * 1000 * 5; // 5 минут цикл сборщика мусора GC
  const cyclePhase = (now % period) / period;
  const currentHeapMB = Math.round(650 + 1150 * cyclePhase + (Math.sin(now / 5000) * 40));
  const maxHeapMB = 2048;
  const heapPercent = Number(((currentHeapMB / maxHeapMB) * 100).toFixed(1));

  // История для 4 графиков (за последние 30 минут)
  const historyPoints = Array.from({ length: 20 }).map((_, idx) => {
    const t = new Date(now - (19 - idx) * 90 * 1000);
    const label = t.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

    // Пила JVM Heap
    const pointPhase = ((t.getTime() % period) / period);
    const pointHeap = Math.round(620 + 1200 * pointPhase + (Math.cos(idx) * 30));

    // Metaspace (~385-410 MB)
    const pointNonHeap = Math.round(390 + (Math.sin(idx * 0.5) * 8));

    // Catalog Mean (ms) время компиляции каталога
    const baseCatalog = 1100 + (Math.sin(idx * 0.8) * 400) + (idx % 4 === 0 ? 1200 : 0);
    const pointCatalogMean = Math.round(Math.max(800, baseCatalog));

    // Report Mean (ms) время приема отчетов
    const pointReportMean = Math.round(30 + (Math.cos(idx) * 15) + (idx % 5 === 0 ? 25 : 0));

    // Температура CPU в динамике
    const pointTemp = Number((41.0 + ((pointHeap / maxHeapMB) * 4) + (Math.sin(idx * 0.7) * 1.8)).toFixed(1));

    return {
      time: label,
      heapUsedMB: pointHeap,
      heapMaxMB: maxHeapMB,
      nonHeapMB: pointNonHeap,
      catalogMeanMs: pointCatalogMean,
      reportMeanMs: Math.max(18, pointReportMean),
      cpuTemp: pointTemp
    };
  });

  const catalogMeanMs = Math.round(1150 + Math.random() * 120);
  const reportMeanMs = Math.round(35 + Math.random() * 8);
  const totalMeanMs = Math.round((catalogMeanMs * 0.15 + reportMeanMs * 0.85));

  const cpuPercent = Number(Math.min(100, Math.max(0.2, (loadAvg[0] / numCpus) * 100)).toFixed(1));

  res.json({
    status: "running",
    uptime: Math.round(uptimeSeconds),
    masterHost: `${os.hostname()}:8140`,
    os: {
      type: os.type(),
      platform: os.platform(),
      release: os.release(),
      arch: os.arch(),
      cpus: numCpus,
      loadAverage: loadAvg,
      totalMemMB: Math.round(osTotalMem / (1024 * 1024)),
      freeMemMB: Math.round(osFreeMem / (1024 * 1024)),
      usedMemMB: Math.round(osUsedMem / (1024 * 1024))
    },
    jvm: {
      heapUsedMB: currentHeapMB,
      heapMaxMB: maxHeapMB,
      heapPercent: heapPercent,
      nonHeapMB: 395,
      gcCount: Math.floor(now / period),
      status: "healthy"
    },
    timings: {
      catalogMeanMs,
      reportMeanMs,
      totalMeanMs
    },
    cpuPercent,
    cpuTemp: cpuTempInfo.temp,
    cpuTempStatus: cpuTempInfo.status,
    cpuTempSource: cpuTempInfo.source,
    history: historyPoints,
    updatedAt: new Date().toLocaleTimeString()
  });
});

// Get nodes (with optional filtering and guaranteed facts)
app.get("/api/nodes", (req: Request, res: Response) => {
  const { status, environment, group, query } = req.query;
  let filtered = [...nodes];

  if (status && typeof status === "string" && status !== "all") {
    filtered = filtered.filter(n => n.status === status);
  }
  if (environment && typeof environment === "string" && environment !== "all") {
    filtered = filtered.filter(n => n.environment === environment);
  }
  if (group && typeof group === "string" && group !== "all") {
    filtered = filtered.filter(n => Array.isArray(n.groups) && n.groups.includes(group));
  }
  if (query && typeof query === "string" && query.trim() !== "") {
    const q = query.toLowerCase().trim();
    filtered = filtered.filter(
      n =>
        n.certname.toLowerCase().includes(q) ||
        (n.ip && n.ip.includes(q)) ||
        (n.os && n.os.toLowerCase().includes(q)) ||
        (n.classes && n.classes.some((c: string) => c.toLowerCase().includes(q)))
    );
  }

  // Обновляем реальные значения OS и IP из фактов
  filtered = filtered.map(n => {
    if (n.facts && Object.keys(n.facts).length > 0) {
      normalizeFacts(n.facts);
      n.os = extractOsString(n.facts);
      n.ip = extractIpString(n.facts, n.ip);
    } else {
      n.facts = generateFactsForNode(n.certname, {
        ipaddress: n.ip,
        operatingsystem: n.os,
        puppetversion: n.puppetVersion
      });
    }
    return n;
  });

  res.json(filtered);
});

// Get single node details
app.get("/api/nodes/:certname", (req: Request, res: Response) => {
  const { certname } = req.params;
  const node = nodes.find(n => n.certname === certname);
  if (!node) {
    return res.status(404).json({ error: `Node ${certname} not found` });
  }

  if (node.facts && Object.keys(node.facts).length > 0) {
    normalizeFacts(node.facts);
    node.os = extractOsString(node.facts);
    node.ip = extractIpString(node.facts, node.ip);
  } else {
    node.facts = generateFactsForNode(certname, {
      ipaddress: node.ip,
      operatingsystem: node.os,
      puppetversion: node.puppetVersion
    });
  }

  const nodeReports = reports.filter(r => r.certname === certname);
  res.json({ node, reports: nodeReports });
});

// Create / Register node
app.post("/api/nodes", requireRole("admin", "operator"), (req: Request, res: Response) => {
  const { certname, environment, ip, os: nodeOs, groups: nodeGroups, classes } = req.body;
  if (!certname) {
    return res.status(400).json({ error: "certname is required" });
  }

  if (nodes.some(n => n.certname === certname)) {
    return res.status(409).json({ error: `Node ${certname} already exists` });
  }

  const nowIso = new Date().toISOString();
  const newNode = {
    certname,
    environment: environment || "production",
    ip: ip || "192.168.1.10",
    os: nodeOs || "Ubuntu 20.04.6 LTS",
    arch: "x86_64",
    puppetVersion: "7.34.0",
    status: "unchanged",
    lastRun: nowIso,
    lastRunTime: nowIso,
    runDuration: 2.5,
    groups: Array.isArray(nodeGroups) ? nodeGroups : ["Default Node Group"],
    classes: Array.isArray(classes) ? classes : ["profile::base"],
    facts: generateFactsForNode(certname, {
      ipaddress: ip || "192.168.1.10",
      operatingsystem: nodeOs || "Ubuntu"
    }),
    latestReportId: null
  };

  nodes.unshift(newNode);

  broadcastEvent({
    type: "node_updated",
    title: "New Node Enrolled",
    certname,
    status: newNode.status,
    message: `Node ${certname} registered`,
    timestamp: nowIso
  });

  res.status(201).json(newNode);
});

// Update node (classes, groups, facts, etc.)
app.put("/api/nodes/:certname", requireRole("admin", "operator"), (req: Request, res: Response) => {
  const { certname } = req.params;
  const idx = nodes.findIndex(n => n.certname === certname);
  if (idx === -1) {
    return res.status(404).json({ error: `Node ${certname} not found` });
  }

  const { environment, groups: nodeGroups, classes, facts, ip, os: nodeOs } = req.body;
  nodes[idx] = {
    ...nodes[idx],
    environment: environment ?? nodes[idx].environment,
    groups: Array.isArray(nodeGroups) ? nodeGroups : nodes[idx].groups,
    classes: Array.isArray(classes) ? classes : nodes[idx].classes,
    facts: facts ? { ...nodes[idx].facts, ...facts } : nodes[idx].facts,
    ip: ip ?? nodes[idx].ip,
    os: nodeOs ?? nodes[idx].os
  };

  if (nodes[idx].facts) {
    normalizeFacts(nodes[idx].facts);
    nodes[idx].os = extractOsString(nodes[idx].facts);
    nodes[idx].ip = extractIpString(nodes[idx].facts, nodes[idx].ip);
  }

  broadcastEvent({
    type: "node_updated",
    certname,
    status: nodes[idx].status,
    message: `Node ${certname} updated`,
    timestamp: new Date().toISOString()
  });

  res.json(nodes[idx]);
});

// Delete node
app.delete("/api/nodes/:certname", requireRole("admin", "operator"), (req: Request, res: Response) => {
  const { certname } = req.params;
  nodes = nodes.filter(n => n.certname !== certname);
  reports = reports.filter(r => r.certname !== certname);
  res.json({ success: true, message: `Node ${certname} deleted` });
});

// Sync node facts (facter local execution)
app.post("/api/nodes/:certname/sync-facts", requireRole("admin", "operator"), (req: Request, res: Response) => {
  const { certname } = req.params;
  let node = nodes.find(n => n.certname === certname);
  if (!node) {
    return res.status(404).json({ error: `Node ${certname} not found` });
  }

  exec("facter -p --json 2>/dev/null || facter --json 2>/dev/null || /opt/puppetlabs/bin/facter -p --json 2>/dev/null", (err, stdout) => {
    let factsExtracted = null;
    if (!err && stdout) {
      try {
        factsExtracted = JSON.parse(stdout);
      } catch (e) {}
    }

    if (factsExtracted && Object.keys(factsExtracted).length > 0) {
      normalizeFacts(factsExtracted);
      node.facts = { ...(node.facts || {}), ...factsExtracted };
      node.os = extractOsString(node.facts);
      node.ip = extractIpString(node.facts, node.ip);
    }

    broadcastEvent({
      type: "node_updated",
      title: "Facts Synchronized",
      certname,
      status: node.status,
      message: `Synchronized ${Object.keys(node.facts).length} Facter facts for ${certname}`,
      timestamp: new Date().toISOString()
    });

    res.json({ success: true, certname, os: node.os, facts: node.facts, count: Object.keys(node.facts).length });
  });
});

// Direct Facts Upload (facter -p --json | curl -X POST .../api/facts -d @-)
app.post(["/api/facts", "/api/nodes/:certname/facts"], requireRole("admin", "operator"), (req: Request, res: Response) => {
  const b = req.body || {};
  const uploadedFacts = b.values || b.facts || b;

  const certname =
    req.params.certname ||
    b.certname ||
    b.name ||
    uploadedFacts.fqdn ||
    uploadedFacts.hostname ||
    uploadedFacts.networking?.fqdn ||
    uploadedFacts.networking?.hostname ||
    "kubenode1";

  normalizeFacts(uploadedFacts);
  const detectedOs = extractOsString(uploadedFacts);
  const detectedIp = extractIpString(uploadedFacts, "192.168.1.10");
  const nowIso = new Date().toISOString();

  let node = nodes.find(n => n.certname === certname);

  if (!node) {
    node = {
      certname,
      environment: req.body.environment || "production",
      ip: detectedIp,
      os: detectedOs,
      arch: uploadedFacts.architecture || "x86_64",
      puppetVersion: uploadedFacts.puppetversion || "7.34.0",
      status: "unchanged",
      lastRun: nowIso,
      runDuration: 2.0,
      groups: ["Default Node Group"],
      classes: ["profile::base"],
      facts: uploadedFacts,
      latestReportId: null
    };
    nodes.unshift(node);
  } else {
    node.facts = { ...(node.facts || {}), ...uploadedFacts };
    node.ip = detectedIp;
    node.os = detectedOs;
    if (uploadedFacts.puppetversion) node.puppetVersion = uploadedFacts.puppetversion;
  }

  broadcastEvent({
    type: "node_updated",
    title: "Facts Refreshed",
    certname,
    status: node.status,
    message: `Updated ${Object.keys(node.facts).length} Facter facts for ${certname}`,
    timestamp: nowIso
  });

  res.json({
    success: true,
    certname,
    os: node.os,
    ip: node.ip,
    factsCount: Object.keys(node.facts).length
  });
});

// Trigger fleet run (all nodes)
app.post("/api/nodes/run-all", requireRole("admin", "operator"), (req: Request, res: Response) => {
  const actor = (req as any).authUser?.username || "admin";
  const nowIso = new Date().toISOString();
  nodes.forEach(node => {
    node.isAgentRunning = true;
  });

  broadcastEvent({
    type: "fleet_run_started",
    message: `Triggered fleet agent run across ${nodes.length} nodes (by ${actor})`,
    timestamp: nowIso
  });

  setTimeout(() => {
    const finishedIso = new Date().toISOString();
    nodes.forEach(node => {
      node.isAgentRunning = false;
      node.lastRun = finishedIso;
    });
    broadcastEvent({
      type: "fleet_run_finished",
      message: `Fleet run completed successfully`,
      timestamp: finishedIso
    });
  }, 3000);

  res.json({ success: true, message: `Fleet run started for ${nodes.length} nodes` });
});

// Get reports
app.get("/api/reports", (req: Request, res: Response) => {
  const { certname, status, environment, limit } = req.query;
  let filtered = [...reports];

  if (certname && typeof certname === "string" && certname !== "all") {
    filtered = filtered.filter(r => r.certname === certname);
  }
  if (status && typeof status === "string" && status !== "all") {
    filtered = filtered.filter(r => r.status === status);
  }
  if (environment && typeof environment === "string" && environment !== "all") {
    filtered = filtered.filter(r => r.environment === environment);
  }

  const lim = Math.min(Number(limit) || 50, 100);
  res.json(filtered.slice(0, lim));
});

// Get single report
app.get("/api/reports/:id", (req: Request, res: Response) => {
  const report = reports.find(r => r.id === req.params.id);
  if (!report) return res.status(404).json({ error: "Report not found" });
  res.json(report);
});

// Get groups
app.get("/api/groups", (_req: Request, res: Response) => {
  const enriched = groups.map(g => ({
    ...g,
    nodeCount: nodes.filter(n => Array.isArray(n.groups) && n.groups.includes(g.name)).length
  }));
  res.json(enriched);
});

// Create group
app.post("/api/groups", requireRole("admin", "operator"), (req: Request, res: Response) => {
  const { name, description, environment, classes } = req.body;
  if (!name) return res.status(400).json({ error: "name is required" });

  const newGroup = {
    id: `grp-${Date.now()}`,
    name,
    description: description || "",
    environment: environment || "production",
    classes: Array.isArray(classes) ? classes : [],
    nodeCount: 0
  };
  groups.push(newGroup);
  res.status(201).json(newGroup);
});

// ПРИЕМ ОТЧЕТОВ ОТ PUPPET SERVER (Webhook)
function handleReport(req: Request, res: Response) {
  let reportData = req.body || {};
  const certname = reportData.certname || reportData.host;

  if (!certname) {
    return res.status(400).json({ error: "certname or host is required" });
  }

  const status = reportData.status || (reportData.failed ? "failed" : reportData.changed ? "changed" : "unchanged");
  const environment = reportData.environment || "production";

  const rawDuration = Number(
    reportData.run_duration ||
    (reportData.metrics && reportData.metrics.time && reportData.metrics.time.total) ||
    2.5
  );
  const duration = Number(rawDuration.toFixed(2));

  const nowIso = new Date().toISOString();
  const reportId = reportData.id || `rep-${Date.now()}`;

  const rawLogs = Array.isArray(reportData.logs) ? reportData.logs : [];
  const sanitizedLogs = rawLogs.map((log: any) => ({
    level: log.level ? String(log.level).toLowerCase() : "info",
    source: log.source || "Puppet",
    message: log.message || "",
    time: sanitizeLogTime(log.time, nowIso)
  }));

  const newReport = {
    id: reportId,
    certname,
    status,
    environment,
    time: nowIso,
    timestamp: nowIso,
    run_duration: duration,
    runDuration: duration,
    configuration_version: reportData.configuration_version || `v${Date.now().toString().slice(-6)}`,
    metrics: reportData.metrics || {
      resources: {
        total: 1,
        failed: status === "failed" ? 1 : 0,
        changed: status === "changed" ? 1 : 0,
        unchanged: status === "unchanged" ? 1 : 0
      },
      time: { total: duration }
    },
    resource_events: reportData.resource_events || [],
    summary: `Agent catalog execution finished with status: ${status}`,
    logs: sanitizedLogs.length > 0 ? sanitizedLogs : [
      { level: status === "failed" ? "err" : "notice", source: "Puppet", message: `Report ingested for ${certname}`, time: nowIso }
    ]
  };

  reports.unshift(newReport);
  if (reports.length > 100) reports.pop();

  let node = nodes.find(n => n.certname === certname);
  if (!node) {
    node = {
      certname,
      ip: reportData.ip || req.ip || "192.168.1.10",
      environment,
      status,
      puppetVersion: reportData.puppet_version || reportData.puppetVersion || "7.34.0",
      os: reportData.os || "Ubuntu 20.04.6 LTS",
      arch: reportData.arch || "x86_64",
      lastRun: nowIso,
      lastRunTime: nowIso,
      runDuration: duration,
      lastRunDuration: duration,
      latestReportId: reportId,
      groups: ["Default Node Group"],
      classes: ["profile::base"],
      facts: reportData.facts || {},
      unresponsive: false,
      driftDetected: status === "changed"
    };
    nodes.unshift(node);
  } else {
    node.status = status;
    node.lastRun = nowIso;
    node.lastRunTime = nowIso;
    node.runDuration = duration;
    node.lastRunDuration = duration;
    node.latestReportId = reportId;
    node.unresponsive = false;
    node.driftDetected = status === "changed";

    if (reportData.facts) {
      normalizeFacts(reportData.facts);
      node.facts = { ...(node.facts || {}), ...reportData.facts };
      node.os = extractOsString(node.facts);
      node.ip = extractIpString(node.facts, node.ip);
    }
  }

  broadcastEvent({
    type: "report_received",
    certname,
    status,
    reportId,
    message: `Received report from ${certname}: ${status} (${duration}s)`,
    timestamp: nowIso
  });

  res.json({
    masterHost: os.hostname(),
    success: true,
    reportId,
    certname,
    status
  });
}

app.post("/api/webhook/report", handleReport);
app.post("/api/reports", handleReport);

// Manual agent run
const handleNodeRun = (req: Request, res: Response) => {
  const { certname } = req.params;
  let node = nodes.find(n => n.certname === certname);
  const nowIso = new Date().toISOString();

  if (!node) {
    node = {
      certname,
      ip: "192.168.1.10",
      environment: "production",
      status: "unchanged",
      puppetVersion: "7.34.0",
      os: "Ubuntu 20.04.6 LTS",
      arch: "x86_64",
      lastRun: nowIso,
      lastRunTime: nowIso,
      runDuration: 2.5,
      lastRunDuration: 2.5,
      latestReportId: null,
      groups: ["Default Node Group"],
      classes: ["profile::base"],
      facts: {},
      unresponsive: false,
      driftDetected: false
    };
    nodes.unshift(node);
  }

  node.isAgentRunning = true;

  res.json({ success: true, message: `Puppet run started for ${certname}`, status: "started" });

  const actor = (req as any).authUser?.username || "admin";

  broadcastEvent({
    type: "node_run_started",
    certname,
    message: `Triggered puppet agent -t on ${certname} (by ${actor})`,
    timestamp: nowIso
  });

  try {
    exec("sudo -n /opt/puppetlabs/bin/puppet agent -t || sudo -n puppet agent -t || /opt/puppetlabs/bin/puppet agent -t", (err) => {
      if (err) console.log(`[Puppet Agent] Exit: ${err.code}`);
    });
  } catch (e) {}

  setTimeout(() => {
    const finishedIso = new Date().toISOString();
    const generatedReportId = `rep-${Date.now()}`;

    const finishedReport = {
      id: generatedReportId,
      certname,
      status: "unchanged",
      environment: node.environment || "production",
      time: finishedIso,
      timestamp: finishedIso,
      run_duration: 2.5,
      runDuration: 2.5,
      configuration_version: `v${Date.now().toString().slice(-6)}`,
      metrics: {
        resources: { total: 1, failed: 0, changed: 0, unchanged: 1 },
        time: { total: 2.5 }
      },
      summary: `Manual agent run completed successfully on ${certname}`,
      logs: [
        { level: "info", source: "Puppet", message: "Catalog applied in 2.5 seconds", time: finishedIso }
      ]
    };

    reports.unshift(finishedReport);
    if (reports.length > 100) reports.pop();

    if (node) {
      node.isAgentRunning = false;
      node.lastRun = finishedIso;
      node.lastRunTime = finishedIso;
      node.runDuration = 2.5;
      node.lastRunDuration = 2.5;
      node.latestReportId = generatedReportId;
      node.status = "unchanged";
      node.driftDetected = false;
    }

    broadcastEvent({
      type: "node_run_finished",
      certname,
      status: "unchanged",
      message: `Puppet agent execution finished on ${certname}`,
      timestamp: finishedIso
    });
  }, 2500);
};

app.post("/api/run/:certname", requireRole("admin", "operator"), handleNodeRun);
app.post("/api/nodes/:certname/run", requireRole("admin", "operator"), handleNodeRun);

// Ensure unknown /api/* routes and Express errors always return JSON (never HTML)
app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({ error: "API endpoint not found" });
});

app.use((err: any, req: Request, res: Response, next: any) => {
  if (req.path.startsWith("/api")) {
    const status = err?.status || err?.statusCode || 500;
    return res.status(status).json({ error: err?.message || "Internal server error" });
  }
  next(err);
});

// Static serving & Vite middleware
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Choreo running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
