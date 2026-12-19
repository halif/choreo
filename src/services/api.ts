import { PuppetNode, PuppetReport, NodeGroup, DashboardMetrics, LivePuppetEvent, AuthUser, ManagedUser, UserRole } from '../types';

export interface AuthStatus {
  authEnabled: boolean;
  authenticated: boolean;
  mustChangePassword?: boolean;
  user?: AuthUser;
}

const TOKEN_KEY = 'choreo_token';

function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function setStoredToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {}
}

async function request(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers });
  if (response.status === 401 && !url.includes('/api/auth/login')) {
    setStoredToken(null);
    if (typeof window !== 'undefined' && !url.includes('/api/auth/me')) {
      window.dispatchEvent(new CustomEvent('choreo-unauthorized'));
    }
  }
  return response;
}

async function parseJsonSafe(res: Response): Promise<any> {
  const text = await res.text();
  if (!text) return {};
  const trimmed = text.trim();
  if (trimmed.startsWith('<')) {
    const isRu = typeof navigator !== 'undefined' && (localStorage.getItem('choreo_lang') === 'ru' || (!localStorage.getItem('choreo_lang') && navigator.language?.startsWith('ru')));
    throw new Error(
      isRu
        ? 'API вернул HTML вместо JSON (проверьте cookie в iframe браузера или откройте предпросмотр в новой вкладке)'
        : 'API returned HTML instead of JSON (browser iframe cookie policy or proxy may be intercepting the request — try opening in a new tab)'
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Invalid JSON response (${res.status})`);
  }
}

export const api = {
  getToken(): string | null {
    return getStoredToken();
  },

  async getAuthStatus(): Promise<AuthStatus> {
    try {
      const res = await request('/api/auth/me');
      if (!res.ok) {
        return { authEnabled: true, authenticated: false };
      }
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        return { authEnabled: true, authenticated: false };
      }
      return await res.json();
    } catch {
      return { authEnabled: true, authenticated: false };
    }
  },

  async login(username: string, password: string): Promise<{ success: boolean; token: string; user: AuthUser }> {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ username, password })
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data.error || 'Authentication failed');
    }
    setStoredToken(data.token);
    return data;
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string; mustChangePassword: boolean }> {
    const res = await request('/api/auth/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data.error || 'Failed to change password');
    }
    return data;
  },

  async logout(): Promise<void> {
    try {
      await request('/api/auth/logout', { method: 'POST' });
    } catch {}
    setStoredToken(null);
  },

  // Admin User Management
  async getUsers(): Promise<ManagedUser[]> {
    const res = await request('/api/users');
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data.error || 'Failed to fetch users');
    }
    return data;
  },

  async createUser(payload: {
    username: string;
    displayName?: string;
    role: UserRole;
    password: string;
    mustChangePassword?: boolean;
  }): Promise<ManagedUser> {
    const res = await request('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data.error || 'Failed to create user');
    }
    return data;
  },

  async updateUser(
    username: string,
    payload: {
      displayName?: string;
      role?: UserRole;
      password?: string;
      mustChangePassword?: boolean;
    }
  ): Promise<ManagedUser> {
    const res = await request(`/api/users/${encodeURIComponent(username)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data.error || 'Failed to update user');
    }
    return data;
  },

  async deleteUser(username: string): Promise<void> {
    const res = await request(`/api/users/${encodeURIComponent(username)}`, {
      method: 'DELETE',
      headers: { 'Accept': 'application/json' }
    });
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(data.error || 'Failed to delete user');
    }
  },

  async getMetrics(): Promise<DashboardMetrics> {
    const res = await request('/api/metrics');
    if (!res.ok) throw new Error('Failed to fetch metrics');
    return res.json();
  },

  async getNodes(params?: { status?: string; environment?: string; group?: string; query?: string }): Promise<PuppetNode[]> {
    const query = new URLSearchParams();
    if (params?.status && params.status !== 'all') query.set('status', params.status);
    if (params?.environment && params.environment !== 'all') query.set('environment', params.environment);
    if (params?.group && params.group !== 'all') query.set('group', params.group);
    if (params?.query) query.set('query', params.query);

    const res = await request(`/api/nodes?${query.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch nodes');
    return res.json();
  },

  async getNode(certname: string): Promise<{ node: PuppetNode; reports: PuppetReport[] }> {
    const res = await request(`/api/nodes/${encodeURIComponent(certname)}`);
    if (!res.ok) throw new Error(`Failed to fetch node ${certname}`);
    return res.json();
  },

  async createNode(data: Partial<PuppetNode>): Promise<PuppetNode> {
    const res = await request('/api/nodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const parsed = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(parsed.error || 'Failed to create node');
    }
    return parsed;
  },

  async updateNode(certname: string, data: Partial<PuppetNode>): Promise<PuppetNode> {
    const res = await request(`/api/nodes/${encodeURIComponent(certname)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const parsed = await parseJsonSafe(res);
    if (!res.ok) throw new Error(parsed.error || 'Failed to update node');
    return parsed;
  },

  async deleteNode(certname: string): Promise<void> {
    const res = await request(`/api/nodes/${encodeURIComponent(certname)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const parsed = await parseJsonSafe(res).catch(() => ({}));
      throw new Error(parsed.error || 'Failed to delete node');
    }
  },

  async syncNodeFacts(certname: string): Promise<{ success: boolean; facts: any; count: number }> {
    const res = await request(`/api/nodes/${encodeURIComponent(certname)}/sync-facts`, {
      method: 'POST',
    });
    const parsed = await parseJsonSafe(res);
    if (!res.ok) throw new Error(parsed.error || 'Failed to sync node facts');
    return parsed;
  },

  async triggerNodeRun(certname: string, forcedOutcome?: string): Promise<{ message: string; status: string }> {
    const res = await request(`/api/nodes/${encodeURIComponent(certname)}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ forcedOutcome: forcedOutcome || 'success' }),
    });
    const parsed = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(parsed.error || `Failed to trigger puppet agent on ${certname}`);
    }
    return { message: parsed.message || `Puppet agent triggered for ${certname}`, status: parsed.status || 'running' };
  },

  async triggerFleetRun(): Promise<{ message: string; status: string }> {
    const res = await request('/api/nodes/run-all', {
      method: 'POST',
    });
    const parsed = await parseJsonSafe(res);
    if (!res.ok) throw new Error(parsed.error || 'Failed to trigger fleet run');
    return parsed;
  },

  async getReports(params?: { certname?: string; status?: string; environment?: string; limit?: number }): Promise<PuppetReport[]> {
    const query = new URLSearchParams();
    if (params?.certname) query.set('certname', params.certname);
    if (params?.status && params.status !== 'all') query.set('status', params.status);
    if (params?.environment && params.environment !== 'all') query.set('environment', params.environment);
    if (params?.limit) query.set('limit', String(params.limit));

    const res = await request(`/api/reports?${query.toString()}`);
    if (!res.ok) throw new Error('Failed to fetch reports');
    return res.json();
  },

  async getReport(id: string): Promise<PuppetReport> {
    const res = await request(`/api/reports/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`Failed to fetch report ${id}`);
    return res.json();
  },

  async ingestReport(reportData: any): Promise<any> {
    const res = await request('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reportData),
    });
    const parsed = await parseJsonSafe(res);
    if (!res.ok) {
      throw new Error(parsed.error || 'Failed to submit Puppet report');
    }
    return parsed;
  },

  async getGroups(): Promise<NodeGroup[]> {
    const res = await request('/api/groups');
    if (!res.ok) throw new Error('Failed to fetch node groups');
    return res.json();
  },

  async createGroup(data: Partial<NodeGroup>): Promise<NodeGroup> {
    const res = await request('/api/groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    const parsed = await parseJsonSafe(res);
    if (!res.ok) throw new Error(parsed.error || 'Failed to create node group');
    return parsed;
  },

  async getServerHealth(): Promise<any> {
    const res = await request('/api/server-health');
    if (!res.ok) throw new Error('Failed to fetch server health');
    return res.json();
  },

  subscribeToEvents(onEvent: (event: LivePuppetEvent) => void): () => void {
    const token = getStoredToken();
    const sseUrl = token ? `/api/events?token=${encodeURIComponent(token)}` : '/api/events';
    const eventSource = new EventSource(sseUrl);
    eventSource.onmessage = (e) => {
      try {
        const parsed = JSON.parse(e.data);
        onEvent(parsed);
      } catch (err) {
        console.error('Error parsing SSE event:', err);
      }
    };
    eventSource.onerror = () => {
      // EventSource automatically retries connection
    };

    return () => {
      eventSource.close();
    };
  }
};
