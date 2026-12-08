import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mocked before the app (and everything it imports) loads, so every module
// that does `import { supabaseAnon, supabaseAdmin } from '../config/supabase.js'`
// gets this mock instead of trying to reach a real Supabase project.
vi.mock('../src/config/supabase.js', () => ({
  supabaseAnon: {
    auth: {
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      refreshSession: vi.fn(),
    },
  },
  supabaseAdmin: {
    from: vi.fn(),
    auth: { getUser: vi.fn(), admin: { signOut: vi.fn() } },
  },
}));

import request from 'supertest';
import app from '../src/app.js';
import { supabaseAnon, supabaseAdmin } from '../src/config/supabase.js';

function mockLookups(tables) {
  supabaseAdmin.from.mockImplementation((table) => {
    const single = vi.fn().mockResolvedValue({ data: tables[table] ?? null });
    const eq = vi.fn().mockReturnValue({ single });
    const select = vi.fn().mockReturnValue({ eq, single });
    return { select };
  });
}

function mockProfileLookup(profile) {
  mockLookups({ profiles: profile });
}

describe('POST /api/auth/login (mocked Supabase)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sets httpOnly access/refresh cookies and a readable CSRF cookie on success', async () => {
    supabaseAnon.auth.signInWithPassword.mockResolvedValue({
      data: {
        user: { id: 'user-1', email: 'test@example.com' },
        session: { access_token: 'access-abc', refresh_token: 'refresh-abc', expires_in: 3600 },
      },
      error: null,
    });
    mockProfileLookup({ id: 'user-1', full_name: 'Test User', role: 'customer' });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test@example.com', password: 'password123' });

    expect(res.status).toBe(200);
    expect(res.body.profile.full_name).toBe('Test User');

    const cookies = res.headers['set-cookie'] || [];
    expect(cookies.some((c) => c.startsWith('access_token='))).toBe(true);
    expect(cookies.some((c) => c.startsWith('refresh_token='))).toBe(true);
    expect(cookies.some((c) => c.startsWith('csrf_token='))).toBe(true);

    // The access/refresh cookies must be httpOnly; the CSRF one deliberately is not.
    const accessCookie = cookies.find((c) => c.startsWith('access_token='));
    const csrfCookie = cookies.find((c) => c.startsWith('csrf_token='));
    expect(accessCookie.toLowerCase()).toContain('httponly');
    expect(csrfCookie.toLowerCase()).not.toContain('httponly');

    // Tokens themselves must never appear in the JSON body (the whole point of httpOnly cookies).
    expect(JSON.stringify(res.body)).not.toContain('access-abc');
    expect(JSON.stringify(res.body)).not.toContain('refresh-abc');
  });

  it('returns a generic error on bad credentials (never reveals whether the email exists)', async () => {
    supabaseAnon.auth.signInWithPassword.mockResolvedValue({
      data: null,
      error: { message: 'Invalid login credentials' },
    });

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test@example.com', password: 'wrongpass' });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Invalid email or password.');
  });
});

describe('POST /api/auth/refresh (mocked Supabase)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects a refresh attempt with no refresh_token cookie (even with a valid CSRF token)', async () => {
    const csrfToken = 'test-csrf-token';
    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('NO_SESSION');
  });

  it('rotates both auth cookies and preserves the CSRF token after a successful refresh', async () => {
    const csrfToken = 'c'.repeat(64);
    supabaseAnon.auth.refreshSession.mockResolvedValue({
      data: {
        user: { id: 'user-1', email: 'test@example.com' },
        session: {
          access_token: 'rotated-access-token',
          refresh_token: 'rotated-refresh-token',
          expires_in: 1800,
        },
      },
      error: null,
    });
    mockProfileLookup({ id: 'user-1', full_name: 'Test User', role: 'customer' });

    const res = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [`refresh_token=old-refresh-token`, `csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);

    expect(res.status).toBe(200);
    expect(supabaseAnon.auth.refreshSession).toHaveBeenCalledWith({ refresh_token: 'old-refresh-token' });
    const cookies = res.headers['set-cookie'] || [];
    expect(cookies.some((cookie) => cookie.startsWith('access_token=rotated-access-token'))).toBe(true);
    expect(cookies.some((cookie) => cookie.startsWith('refresh_token=rotated-refresh-token'))).toBe(true);
    expect(cookies.some((cookie) => cookie.startsWith(`csrf_token=${csrfToken}`))).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('rotated-access-token');
    expect(JSON.stringify(res.body)).not.toContain('rotated-refresh-token');
  });
});

describe('POST /api/auth/signup (mocked Supabase)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseAnon.auth.signUp.mockResolvedValue({
      data: { user: { id: 'user-1', email: 'test@example.com' }, session: null },
      error: null,
    });
  });

  it.each(['customer', 'restaurant_owner', 'delivery_agent'])('passes the public %s role to Supabase', async (role) => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'test@example.com', password: 'password123', full_name: 'Test User', role });

    expect(res.status).toBe(201);
    expect(supabaseAnon.auth.signUp).toHaveBeenCalledWith({
      email: 'test@example.com',
      password: 'password123',
      options: { data: { full_name: 'Test User', phone: undefined, role } },
    });
  });

  it('rejects admin signup before calling Supabase', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'test@example.com', password: 'password123', full_name: 'Test User', role: 'admin' });

    expect(res.status).toBe(400);
    expect(supabaseAnon.auth.signUp).not.toHaveBeenCalled();
  });
});

describe('authentication and role guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects requests without an access token', async () => {
    const res = await request(app).get('/api/auth/me');

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('NO_SESSION');
    expect(supabaseAdmin.auth.getUser).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid', { message: 'Invalid token' }],
    ['expired', { message: 'JWT expired' }],
  ])('rejects an %s access token', async (_label, error) => {
    supabaseAdmin.auth.getUser.mockResolvedValue({ data: { user: null }, error });

    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer invalid-token');

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('TOKEN_EXPIRED');
    expect(supabaseAdmin.from).not.toHaveBeenCalled();
  });

  it('rejects a valid token when its profile is missing', async () => {
    supabaseAdmin.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockProfileLookup(null);

    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('PROFILE_NOT_FOUND');
  });

  it('blocks suspended users before role-protected handlers run', async () => {
    supabaseAdmin.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockProfileLookup({ id: 'user-1', role: 'delivery_agent', is_suspended: true });

    const res = await request(app).get('/api/delivery/service-area').set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('denies a customer access to a delivery-agent endpoint', async () => {
    supabaseAdmin.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockProfileLookup({ id: 'user-1', role: 'customer', is_suspended: false });

    const res = await request(app).get('/api/delivery/service-area').set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/permission/i);
  });
});

describe('restaurant ownership authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['owner', 'user-1', 'restaurant_owner', 400],
    ['non-owner', 'user-2', 'customer', 403],
    ['admin', 'admin-1', 'admin', 400],
  ])('applies ownership checks for the %s', async (_label, userId, role, expectedStatus) => {
    supabaseAdmin.auth.getUser.mockResolvedValue({ data: { user: { id: userId } }, error: null });
    mockLookups({
      profiles: { id: userId, role, is_suspended: false },
      restaurants: { id: 'restaurant-1', owner_id: 'user-1' },
    });

    const res = await request(app)
      .put('/api/restaurants/restaurant-1')
      .set('Authorization', 'Bearer valid-token')
      .set('Cookie', [`csrf_token=${'e'.repeat(64)}`])
      .set('X-CSRF-Token', 'e'.repeat(64))
      .send({ name: 42 });

    expect(res.status).toBe(expectedStatus);
    if (expectedStatus === 403) {
      expect(res.body.error).toMatch(/own this restaurant/i);
    } else {
      expect(res.body.issues).toBeDefined();
    }
  });

  it('blocks menu-item updates when the authenticated user does not own its restaurant', async () => {
    supabaseAdmin.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-2' } }, error: null });
    mockLookups({
      profiles: { id: 'user-2', role: 'restaurant_owner', is_suspended: false },
      menu_items: { id: 'item-1', restaurants: { owner_id: 'user-1' } },
    });

    const res = await request(app)
      .patch('/api/menu-items/item-1/toggle-availability')
      .set('Authorization', 'Bearer valid-token')
      .set('Cookie', [`csrf_token=${'f'.repeat(64)}`])
      .set('X-CSRF-Token', 'f'.repeat(64));

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/own this menu item/i);
  });
});

describe('POST /api/auth/logout (mocked Supabase)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseAdmin.auth.admin.signOut.mockResolvedValue({ error: null });
  });

  it('revokes the access-token session and clears authentication cookies', async () => {
    const csrfToken = 'd'.repeat(64);

    const res = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', ['access_token=access-to-revoke', `csrf_token=${csrfToken}`])
      .set('X-CSRF-Token', csrfToken);

    expect(res.status).toBe(200);
    expect(supabaseAdmin.auth.admin.signOut).toHaveBeenCalledWith('access-to-revoke');
    const cookies = res.headers['set-cookie'] || [];
    expect(cookies.some((cookie) => cookie.startsWith('access_token=;'))).toBe(true);
    expect(cookies.some((cookie) => cookie.startsWith('refresh_token=;'))).toBe(true);
    expect(cookies.some((cookie) => cookie.startsWith('csrf_token=;'))).toBe(true);
  });
});

describe('admin endpoint authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['customer', 403],
    ['admin', 200],
  ])('enforces admin-only stats access for %s role', async (role, expectedStatus) => {
    supabaseAdmin.auth.getUser.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockLookups({
      profiles: { id: 'user-1', role, is_suspended: false },
      admin_stats: { total_users: 3 },
    });

    const res = await request(app).get('/api/admin/stats').set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(expectedStatus);
    if (expectedStatus === 403) {
      expect(supabaseAdmin.from).not.toHaveBeenCalledWith('admin_stats');
    } else {
      expect(res.body.stats).toEqual({ total_users: 3 });
    }
  });
});

describe('customer order access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['customer', 'customer-1', 200],
    ['another customer', 'customer-2', 403],
  ])('restricts order details to the %s', async (_label, userId, expectedStatus) => {
    supabaseAdmin.auth.getUser.mockResolvedValue({ data: { user: { id: userId } }, error: null });
    mockLookups({
      profiles: { id: userId, role: 'customer', is_suspended: false },
      orders: {
        id: 'order-1',
        user_id: 'customer-1',
        restaurants: { owner_id: 'restaurant-owner-1' },
      },
    });

    const res = await request(app).get('/api/orders/order-1').set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(expectedStatus);
    if (expectedStatus === 403) {
      expect(res.body.error).toMatch(/access to this order/i);
    } else {
      expect(res.body.order.user_id).toBe(userId);
    }
  });
});

describe('delivery-agent status ownership', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['assigned agent', 'rider-1', 'delivery_agent', 400],
    ['unassigned customer', 'customer-1', 'customer', 403],
  ])('checks the %s before allowing a delivery status update', async (_label, userId, role, expectedStatus) => {
    supabaseAdmin.auth.getUser.mockResolvedValue({ data: { user: { id: userId } }, error: null });
    mockLookups({
      profiles: { id: userId, role, is_suspended: false },
      delivery_tracking: { order_id: 'order-1', delivery_agent_id: 'rider-1', status: 'assigned' },
    });

    const res = await request(app)
      .patch('/api/delivery/order-1/status')
      .set('Authorization', 'Bearer valid-token')
      .set('Cookie', [`csrf_token=${'g'.repeat(64)}`])
      .set('X-CSRF-Token', 'g'.repeat(64))
      .send({ status: 'delivered' });

    expect(res.status).toBe(expectedStatus);
    if (expectedStatus === 403) {
      expect(res.body.error).toMatch(/assigned delivery agent/i);
    } else {
      expect(res.body.error).toMatch(/cannot move delivery/i);
    }
  });
});
