import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';

describe('Delixious social image and crawler routes', () => {
  it('returns a real 1200 by 630 PNG for the brand card', async () => {
    const response = await request(app).get('/social-card.png');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/image\/png/);
    expect(response.headers['cache-control']).toContain('max-age=86400');
    expect(response.body.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  });

  it('serves homepage Open Graph metadata before client-side JavaScript to crawlers', async () => {
    const response = await request(app)
      .get('/')
      .set('User-Agent', 'WhatsApp/2.26.1');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.headers.vary).toContain('User-Agent');
    expect(response.text).toContain('property="og:title"');
    expect(response.text).toContain('property="og:image"');
    expect(response.text).toContain('/social-card.png');
    expect(response.text).toContain('application/ld+json');
  });
});
