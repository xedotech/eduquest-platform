// Supabase client for Cloudflare Workers

const IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const ORDER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*(\.(asc|desc))?$/;
const SELECT_RE = /^(\*|[a-zA-Z_][a-zA-Z0-9_]*(,[a-zA-Z_][a-zA-Z0-9_]*)*)$/;

function assertIdentifier(name, label = 'identifier') {
  if (typeof name !== 'string' || !IDENTIFIER_RE.test(name)) {
    throw new Error(`Invalid ${label}`);
  }
  return name;
}

function buildFilterParams(where) {
  const params = new URLSearchParams();
  if (where && typeof where === 'object') {
    for (const [key, value] of Object.entries(where)) {
      if (value === undefined) continue;
      assertIdentifier(key, 'filter column');
      params.append(key, `eq.${String(value)}`);
    }
  }
  return params;
}

export function extractBearerToken(request) {
  const authHeader = request?.headers?.get?.('Authorization');
  if (!authHeader || typeof authHeader !== 'string') {
    return null;
  }
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
  return match && match[1].trim() ? match[1].trim() : null;
}

export class SupabaseClient {
  constructor(url, key) {
    if (!url || !key) {
      throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be configured');
    }
    this.url = url.replace(/\/+$/, '');
    this.key = key;
    this.headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`,
      'apikey': key,
    };
  }

  async query(table, options = {}) {
    const safeTable = assertIdentifier(table, 'table name');
    const { select = '*', where, order, limit } = options;

    if (typeof select !== 'string' || !SELECT_RE.test(select.replace(/\s+/g, ''))) {
      throw new Error('Invalid select clause');
    }

    const params = buildFilterParams(where);
    params.set('select', select.replace(/\s+/g, ''));

    if (order !== undefined) {
      if (typeof order !== 'string' || !ORDER_RE.test(order)) {
        throw new Error('Invalid order clause');
      }
      params.set('order', order);
    }

    if (limit !== undefined) {
      const parsedLimit = Number(limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 1000) {
        throw new Error('Invalid limit clause');
      }
      params.set('limit', String(parsedLimit));
    }

    const endpoint = `${this.url}/rest/v1/${encodeURIComponent(safeTable)}?${params.toString()}`;
    const response = await fetch(endpoint, {
      headers: this.headers,
    });

    if (!response.ok) {
      throw new Error(`Supabase query failed: ${response.statusText}`);
    }

    return await response.json();
  }

  async insert(table, data) {
    const safeTable = assertIdentifier(table, 'table name');
    const endpoint = `${this.url}/rest/v1/${encodeURIComponent(safeTable)}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        ...this.headers,
        'Prefer': 'return=representation',
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      throw new Error(`Supabase insert failed: ${response.statusText}`);
    }

    return await response.json();
  }

  async update(table, data, where) {
    const safeTable = assertIdentifier(table, 'table name');
    const params = buildFilterParams(where);
    if (!params.toString()) {
      throw new Error('Update requires at least one filter condition');
    }

    const endpoint = `${this.url}/rest/v1/${encodeURIComponent(safeTable)}?${params.toString()}`;
    const response = await fetch(endpoint, {
      method: 'PATCH',
      headers: {
        ...this.headers,
        'Prefer': 'return=representation',
      },
      body: JSON.stringify(data),
    });

    if (!response.ok) {
      throw new Error(`Supabase update failed: ${response.statusText}`);
    }

    return await response.json();
  }

  async delete(table, where) {
    const safeTable = assertIdentifier(table, 'table name');
    const params = buildFilterParams(where);
    if (!params.toString()) {
      throw new Error('Delete requires at least one filter condition');
    }

    const endpoint = `${this.url}/rest/v1/${encodeURIComponent(safeTable)}?${params.toString()}`;
    const response = await fetch(endpoint, {
      method: 'DELETE',
      headers: this.headers,
    });

    if (!response.ok) {
      throw new Error(`Supabase delete failed: ${response.statusText}`);
    }

    return true;
  }

  async verifyJWT(token) {
    if (!token || typeof token !== 'string') {
      return null;
    }
    try {
      const response = await fetch(`${this.url}/auth/v1/user`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'apikey': this.key,
        },
      });

      if (!response.ok) {
        return null;
      }

      return await response.json();
    } catch (error) {
      console.error('JWT verification failed:', error);
      return null;
    }
  }
}

export function createSupabaseClient(env) {
  if (!env?.SUPABASE_URL || !env?.SUPABASE_ANON_KEY) {
    throw new Error('Supabase credentials are not configured in worker environment');
  }
  return new SupabaseClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY);
}
