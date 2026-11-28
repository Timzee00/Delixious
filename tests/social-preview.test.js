import { describe, expect, it } from 'vitest';
import {
  RESTAURANT_PREVIEW_FIELDS,
  buildRestaurantSocialMeta,
  buildBrandSocialCardSvg,
  buildRestaurantSocialCardSvg,
  buildBrandSocialMeta,
  buildUnavailableSocialMeta,
  cleanSocialText,
  isSocialCrawler,
  renderSocialPreviewHTML,
  resolveRestaurantSocialPreview,
  safeSocialImageUrl,
} from '../src/utils/social-preview.js';

const ORIGIN = 'https://delixious.example';
const RESTAURANT = {
  id: '1a2b3c4d-1234-4234-8234-123456789abc',
  slug: 'mama-kitchen-1a2b3c4d',
  name: 'Mama Kitchen',
  description: 'Fresh Nigerian meals prepared daily.',
  cuisine_type: 'Nigerian',
  business_types: ['restaurant'],
  address: '12 Allen Avenue, Ikeja',
  state: 'Lagos',
  logo_url: 'https://cdn.example.com/mama-logo.png',
  cover_image_url: 'https://cdn.example.com/mama-cover.webp',
  is_open: true,
  rating_avg: 4.7,
  rating_count: 42,
};

function createRestaurantDb({ data = RESTAURANT, error = null } = {}) {
  const calls = [];
  const query = {
    select(fields) { calls.push(['select', fields]); return query; },
    eq(field, value) { calls.push(['eq', field, value]); return query; },
    async maybeSingle() { return { data, error }; },
  };
  return { calls, from(table) { calls.push(['from', table]); return query; } };
}

describe('Delixious restaurant social previews', () => {
  it('builds a branded 1200 by 630 homepage advertisement', () => {
    const meta = buildBrandSocialMeta(ORIGIN);
    const svg = buildBrandSocialCardSvg();

    expect(meta.image).toBe(ORIGIN + '/social-card.png');
    expect(meta.imageType).toBe('image/png');
    expect(meta.imageWidth).toBe(1200);
    expect(meta.imageHeight).toBe(630);
    expect(meta.description).toContain('Discover local restaurants');
    expect(svg).toContain('width="1200" height="630"');
    expect(svg).toContain('DELIXIOUS');
    expect(svg).toContain('Order local. Eat well.');
    expect(svg).toContain('EXPLORE DELIXIOUS');
  });

  it('identifies common social crawlers without changing normal browser requests', () => {
    expect(isSocialCrawler('WhatsApp/2.24.1')).toBe(true);
    expect(isSocialCrawler('facebookexternalhit/1.1')).toBe(true);
    expect(isSocialCrawler('LinkedInBot/1.0')).toBe(true);
    expect(isSocialCrawler('Mozilla/5.0 Chrome/130.0 Mobile Safari/537.36')).toBe(false);
    expect(isSocialCrawler('')).toBe(false);
  });

  it('builds an advert-like preview from the restaurant public profile', () => {
    const meta = buildRestaurantSocialMeta(RESTAURANT, ORIGIN, '/restaurants/mama-kitchen-1a2b3c4d');

    expect(meta.title).toBe('Mama Kitchen');
    expect(meta.description).toContain('Nigerian');
    expect(meta.description).toContain('12 Allen Avenue, Ikeja, Lagos');
    expect(meta.description).toContain('Open now');
    expect(meta.description).toContain('4.7/5 (42 reviews)');
    expect(meta.description).toContain('View the menu on Delixious');
    expect(meta.image).toBe(RESTAURANT.cover_image_url);
    expect(meta.imageType).toBe('image/webp');
    expect(meta.canonical).toBe(ORIGIN + '/restaurants/mama-kitchen-1a2b3c4d');
    expect(meta.structuredData['@type']).toBe('Restaurant');
    expect(meta.structuredData.aggregateRating.reviewCount).toBe(42);
  });

  it('creates a restaurant-specific branded image when no uploaded photo exists', () => {
    const restaurant = { ...RESTAURANT, cover_image_url: null, logo_url: null };
    const meta = buildRestaurantSocialMeta(restaurant, ORIGIN, '/restaurants/mama-kitchen');
    const svg = buildRestaurantSocialCardSvg(meta);

    expect(meta.image).toBe(ORIGIN + '/social-card/restaurants/mama-kitchen.png');
    expect(meta.imageType).toBe('image/png');
    expect(meta.imageWidth).toBe(1200);
    expect(meta.imageHeight).toBe(630);
    expect(svg).toContain('Mama Kitchen');
    expect(svg).toContain('VIEW MENU &amp; ORDER');
  });

  it('renders complete crawler metadata and Restaurant structured data in the first HTML', () => {
    const html = renderSocialPreviewHTML(
      buildRestaurantSocialMeta(RESTAURANT, ORIGIN, '/restaurants/mama-kitchen-1a2b3c4d'),
    );

    expect(html).toContain('property="og:title" content="Mama Kitchen"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('property="og:image" content="https://cdn.example.com/mama-cover.webp"');
    expect(html).toContain('property="og:image:type" content="image/webp"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('name="twitter:image:alt"');
    expect(html).toContain('application/ld+json');
    expect(html).toContain('"@type":"Restaurant"');
    expect(html).toContain('View menu and order on Delixious');
  });

  it('escapes hostile text and removes markup before publishing metadata', () => {
    const restaurant = {
      ...RESTAURANT,
      name: 'Mama <script>alert(1)</script> Kitchen & Sons',
      description: '<img src=x onerror=alert(1)>Fresh & safe',
    };
    const meta = buildRestaurantSocialMeta(restaurant, ORIGIN, '/restaurants/mama-kitchen');
    const html = renderSocialPreviewHTML(meta);

    expect(meta.title).toBe('Mama Kitchen & Sons');
    expect(meta.description).not.toContain('<img');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('Mama Kitchen &amp; Sons');
    expect(html).not.toContain('onerror=alert(1)');
  });

  it('uses the cover photo first and logo as a safe fallback', () => {
    const withoutCover = { ...RESTAURANT, cover_image_url: 'javascript:alert(1)' };
    expect(buildRestaurantSocialMeta(withoutCover, ORIGIN, '/restaurants/mama').image).toBe(RESTAURANT.logo_url);
  });

  it('rejects unsafe or insecure image URLs', () => {
    expect(safeSocialImageUrl('javascript:alert(1)', ORIGIN)).toBe('');
    expect(safeSocialImageUrl('http://cdn.example.com/photo.jpg', ORIGIN)).toBe('');
    expect(safeSocialImageUrl('https://user:pass@cdn.example.com/photo.jpg', ORIGIN)).toBe('');
    expect(safeSocialImageUrl('https://localhost/photo.jpg', ORIGIN)).toBe('');
    expect(safeSocialImageUrl('https://127.0.0.1/photo.jpg', ORIGIN)).toBe('');
    expect(safeSocialImageUrl('https://cdn.example.com/photo.jpg', ORIGIN)).toBe('https://cdn.example.com/photo.jpg');
  });

  it('queries only approved public restaurant fields and canonicalizes to its slug', async () => {
    const db = createRestaurantDb();
    const meta = await resolveRestaurantSocialPreview(db, RESTAURANT.id, ORIGIN);

    expect(db.calls).toContainEqual(['from', 'restaurants']);
    expect(db.calls).toContainEqual(['select', RESTAURANT_PREVIEW_FIELDS]);
    expect(db.calls).toContainEqual(['eq', 'approval_status', 'approved']);
    expect(db.calls).toContainEqual(['eq', 'id', RESTAURANT.id]);
    expect(meta.canonical).toBe(ORIGIN + '/restaurants/' + RESTAURANT.slug);
    expect(RESTAURANT_PREVIEW_FIELDS).not.toMatch(/owner_id|bank_|paystack|account_number/);
  });

  it('looks up readable restaurant slugs and hides unapproved or missing records', async () => {
    const db = createRestaurantDb();
    await resolveRestaurantSocialPreview(db, RESTAURANT.slug, ORIGIN);
    expect(db.calls).toContainEqual(['eq', 'slug', RESTAURANT.slug]);

    const missing = await resolveRestaurantSocialPreview(createRestaurantDb({ data: null }), RESTAURANT.slug, ORIGIN);
    expect(missing).toBeNull();
    expect(await resolveRestaurantSocialPreview(db, 'not a valid slug!', ORIGIN)).toBeNull();
  });

  it('marks unavailable restaurant links noindex and does not expose restaurant details', () => {
    const meta = buildUnavailableSocialMeta(ORIGIN, '/restaurants/removed-shop');
    expect(meta.robots).toBe('noindex, nofollow');
    expect(meta.image).toBe('');
    expect(meta.description).not.toContain(RESTAURANT.name);
  });

  it('cleans text without leaving broken HTML or unsafe tags', () => {
    expect(cleanSocialText(' <b>Hot</b>   food & tasty ', 180)).toBe('Hot food & tasty');
  });
});
