import { afterEach, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { supabaseAdmin } from '../src/config/supabase.js';

afterEach(() => vi.restoreAllMocks());

describe('GET /health', () => {
  it('returns an ok status', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('reports readiness only after a bounded Supabase query succeeds', async () => {
    const abortSignal = vi.fn().mockResolvedValue({ error: null });
    const limit = vi.fn().mockReturnValue({ abortSignal });
    const select = vi.fn().mockReturnValue({ limit });
    const from = vi.spyOn(supabaseAdmin, 'from').mockReturnValue({ select });

    const res = await request(app).get('/health/ready');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ready' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(from).toHaveBeenCalledWith('profiles');
    expect(select).toHaveBeenCalledWith('id');
    expect(limit).toHaveBeenCalledWith(1);
    expect(abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  it('exposes readiness through the same-origin API proxy path', async () => {
    vi.spyOn(supabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          abortSignal: vi.fn().mockResolvedValue({ error: null }),
        }),
      }),
    });

    const res = await request(app).get('/api/health/ready');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
  });

  it('returns a generic 503 when Supabase readiness fails', async () => {
    const limit = vi.fn().mockReturnValue({
      abortSignal: vi.fn().mockResolvedValue({ error: new Error('private database detail') }),
    });
    vi.spyOn(supabaseAdmin, 'from').mockReturnValue({
      select: vi.fn().mockReturnValue({ limit }),
    });

    const res = await request(app).get('/health/ready');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'not_ready' });
    expect(res.text).not.toContain('private database detail');
  });
});

describe('credentialed CORS', () => {
  it('allows the configured frontend origin and credentials', async () => {
    const res = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');

    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('does not grant a different origin credentialed access', async () => {
    const res = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://untrusted.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(res.headers['access-control-allow-origin']).not.toBe('https://untrusted.example');
  });
});

describe('unknown routes', () => {
  it('returns a 404 with a helpful message', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toMatch(/not found/i);
  });
});

describe('request validation', () => {
  it('rejects signup with an invalid email before touching the database', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ email: 'not-an-email', password: 'password123', full_name: 'Test User' });
    expect(res.status).toBe(400);
    expect(res.body.issues).toBeDefined();
  });

  it('rejects login missing a password', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'a@b.com' });
    expect(res.status).toBe(400);
  });

  it('rejects a search query under 2 characters', async () => {
    const res = await request(app).get('/api/search').query({ q: 'a' });
    expect(res.status).toBe(400);
  });
});

describe('authentication guard', () => {
  it('rejects unauthenticated access to the cart with a distinct code', async () => {
    const res = await request(app).get('/api/cart');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('NO_SESSION');
  });
});

describe('CSRF protection', () => {
  it('blocks a mutating request with no CSRF token, independent of auth', async () => {
    const res = await request(app)
      .post('/api/cart/items')
      .send({ menu_item_id: '123e4567-e89b-12d3-a456-426614174000' });
    expect(res.status).toBe(403);
  });
});

describe('API documentation', () => {
  it('serves the Swagger UI at /api/docs', async () => {
    const res = await request(app).get('/api/docs/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger-ui');
  });
});
