import { PuppetNode, PuppetReport, NodeGroup, DashboardMetrics, LivePuppetEvent } from '../types';

export interface AuthStatus {
  authEnabled: boolean;
  authenticated: boolean;
  mustChangePassword?: boolean;
  user?: {
    username: string;
    role: string;
    mustChangePassword?: boolean;
  };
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
  const response = await fetch(url, { ...options, headers });
  if (response.status === 401 && !url.includes('/api/auth/login')) {
    setStoredToken(null);
    if (typeof window !== 'undefined' && !url.includes('/api/auth/me')) {
      window.dispatchEvent(new CustomEvent('choreo-unauthorized'));
    }
  }
  return response;
}

export const api = {
  getToken(): string | null {
    return getStoredToken();
  },

  async getAuthStatus(): Promise<AuthStatus> {
    const res = await request('/api/auth/me');
    if (!res.ok) {
      return { authEnabled: true, authenticated: false };
    }
    return res.json();
  },

  async login(username: string, password: string): Promise<{ success: boolean; token: string; user: { username: string; role: string; mustChangePassword?: boolean } }> {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Authentication failed');
    }
    const data = await res.json();
    setStoredToken(data.token);
    return data;
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string; mustChangePassword: boolean }> {
    const res = await request('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to change password');
    }
    return res.json();
  },

  async logout(): Promise<void> {
    try {
      await request('/api/auth/logout', { method: 'POST' });
    } catch {}
    setStoredToken(null);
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
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to create node');
    }
    return res.json();
  },

  async updateNode(certname: string, data: Partial<PuppetNode>): Promise<PuppetNode> {
    const res = await request(`/api/nodes/${encodeURIComponent(certname)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error('Failed to update node');
    return res.json();
  },

  async deleteNode(certname: string): Promise<void> {
    const res = await request(`/api/nodes/${encodeURIComponent(certname)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('Failed to delete node');
  },

  async syncNodeFacts(certname: string): Promise<{ success: boolean; facts: any; count: number }> {
    const res = await request(`/api/nodes/${encodeURIComponent(certname)}/sync-facts`, {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Failed to sync node facts');
    return res.json();
  },

  async triggerNodeRun(certname: string, forcedOutcome?: string): Promise<{ message: string; status: string }> {
    request(`/api/nodes/${encodeURIComponent(certname)}/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ forcedOutcome: forcedOutcome || 'success' }),
    }).catch(err => {
      console.warn('Silent non-blocking run trigger:', err);
    });
    return { message: `Puppet agent triggered for ${certname}`, status: 'running' };
  },

  async triggerFleetRun(): Promise<{ message: string; status: string }> {
    const res = await request('/api/nodes/run-all', {
      method: 'POST',
    });
    if (!res.ok) throw new Error('Failed to trigger fleet run');
    return res.json();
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
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to submit Puppet report');
    }
    return res.json();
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
    if (!res.ok) throw new Error('Failed to create node group');
    return res.json();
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
