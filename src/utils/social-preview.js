const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,95}$/i;
const CRAWLER_RE = /facebookexternalhit|facebot|meta-externalagent|whatsapp|linkedinbot|twitterbot|slackbot|discordbot|telegrambot|pinterest|googlebot|bingbot|applebot|redditbot|skypeuripreview|embedly|tiktokbot|snapchat|vkshare/i;

export const RESTAURANT_PREVIEW_FIELDS = [
  'id', 'slug', 'name', 'description', 'cuisine_type', 'business_types',
  'address', 'state', 'logo_url', 'cover_image_url', 'is_open',
  'rating_avg', 'rating_count',
].join(',');

export function isSocialCrawler(userAgent = '') {
  return CRAWLER_RE.test(String(userAgent));
}

export function cleanSocialText(value, maxLength = 180) {
  const text = String(value ?? '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxLength) return text;
  return text.slice(0, Math.max(1, maxLength - 1)).replace(/\s+\S*$/, '') + '…';
}

export function escapeSocialHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeSocialImageUrl(value, origin) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048) return '';
  try {
    const url = new URL(value.trim(), origin);
    if (
      url.protocol !== 'https:' ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.hostname === 'localhost' ||
      /^(?:127\.|10\.|192\.168\.|169\.254\.)/.test(url.hostname)
    ) return '';
    return url.href;
  } catch {
    return '';
  }
}

function imageMimeType(value) {
  if (!value) return '';
  try {
    const path = new URL(value).pathname.toLowerCase();
    if (/\.jpe?g$/.test(path)) return 'image/jpeg';
    if (/\.png$/.test(path)) return 'image/png';
    if (/\.webp$/.test(path)) return 'image/webp';
    if (/\.avif$/.test(path)) return 'image/avif';
  } catch {}
  return '';
}

function safeOrigin(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    if (url.username || url.password) return '';
    return url.origin;
  } catch {
    return '';
  }
}

export function resolvePublicOrigin(req) {
  const configured = process.env.PUBLIC_SITE_URL;
  if (configured) {
    const trusted = safeOrigin(configured);
    if (trusted && (trusted.startsWith('https://') || process.env.NODE_ENV !== 'production')) return trusted;
  }

  const host = String(req?.get?.('host') || '').trim();
  if (!host || /[\s/@\\]/.test(host)) return '';
  const protocol = process.env.NODE_ENV === 'production' ? 'https' : (req.protocol || 'http');
  return safeOrigin(protocol + '://' + host);
}

export function buildRestaurantSocialMeta(restaurant, origin, canonicalPath) {
  const name = cleanSocialText(restaurant?.name || 'Restaurant', 100) || 'Restaurant';
  const cuisine = cleanSocialText(restaurant?.cuisine_type || '', 48);
  const location = cleanSocialText([restaurant?.address, restaurant?.state].filter(Boolean).join(', '), 68);
  const ratingCount = Math.max(0, Number(restaurant?.rating_count) || 0);
  const ratingValue = Number(restaurant?.rating_avg);
  const rating = ratingCount > 0 && Number.isFinite(ratingValue)
    ? ratingValue.toFixed(1) + '/5 (' + ratingCount.toLocaleString('en-NG') + ' reviews)'
    : '';
  const status = restaurant?.is_open === true
    ? 'Open now'
    : restaurant?.is_open === false
      ? 'Currently closed'
      : '';
  const descriptionText = cleanSocialText(restaurant?.description || '', 66);
  const description = cleanSocialText(
    [cuisine, location, status, rating, descriptionText, 'View the menu on Delixious'].filter(Boolean).join(' · '),
    180,
  );
  const canonical = new URL(canonicalPath, origin).href;
  const image = safeSocialImageUrl(restaurant?.cover_image_url, origin) ||
    safeSocialImageUrl(restaurant?.logo_url, origin);

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name,
    url: canonical,
    ...(description ? { description } : {}),
    ...(image ? { image } : {}),
    ...(cuisine ? { servesCuisine: cuisine } : {}),
    ...(restaurant?.address || restaurant?.state ? {
      address: {
        '@type': 'PostalAddress',
        ...(restaurant?.address ? { streetAddress: cleanSocialText(restaurant.address, 120) } : {}),
        ...(restaurant?.state ? { addressRegion: cleanSocialText(restaurant.state, 64) } : {}),
      },
    } : {}),
    ...(ratingCount > 0 && Number.isFinite(ratingValue) ? {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: Math.min(5, Math.max(0, ratingValue)),
        bestRating: 5,
        reviewCount: ratingCount,
      },
    } : {}),
  };

  return {
    title: name,
    description,
    canonical,
    image,
    imageAlt: image ? name + ' on Delixious' : '',
    imageType: imageMimeType(image),
    siteName: 'Delixious',
    type: 'website',
    robots: 'index, follow',
    name,
    structuredData,
  };
}

export function buildUnavailableSocialMeta(origin, canonicalPath) {
  return {
    title: 'Restaurant not available',
    description: 'This food business is unavailable or is no longer publicly listed on Delixious.',
    canonical: new URL(canonicalPath, origin).href,
    image: '',
    imageAlt: '',
    imageType: '',
    siteName: 'Delixious',
    type: 'website',
    robots: 'noindex, nofollow',
    name: 'Restaurant not available',
    structuredData: null,
  };
}

export function buildFallbackSocialMeta(origin, canonicalPath = '/') {
  return {
    title: 'Discover restaurants on Delixious',
    description: 'Explore food businesses, view menus and find your next meal on Delixious.',
    canonical: new URL(canonicalPath, origin).href,
    image: '',
    imageAlt: '',
    imageType: '',
    siteName: 'Delixious',
    type: 'website',
    robots: 'noindex, nofollow',
    name: 'Discover Delixious',
    structuredData: null,
  };
}

export async function resolveRestaurantSocialPreview(db, identifier, origin) {
  const key = String(identifier || '').trim();
  if (!UUID_RE.test(key) && !SLUG_RE.test(key)) return null;

  let query = db
    .from('restaurants')
    .select(RESTAURANT_PREVIEW_FIELDS)
    .eq('approval_status', 'approved');

  query = UUID_RE.test(key) ? query.eq('id', key) : query.eq('slug', key);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const canonicalSlug = SLUG_RE.test(String(data.slug || '')) ? data.slug : key;
  return buildRestaurantSocialMeta(
    data,
    origin,
    '/restaurants/' + encodeURIComponent(canonicalSlug),
  );
}

export function renderSocialPreviewHTML(meta) {
  const tag = (name, value, attribute = 'property') => value
    ? '<meta ' + attribute + '="' + escapeSocialHtml(name) + '" content="' + escapeSocialHtml(value) + '">'
    : '';
  const tags = [
    '<!doctype html>',
    '<html lang="en-NG">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>' + escapeSocialHtml(meta.title + ' | Delixious') + '</title>',
    tag('description', meta.description, 'name'),
    '<link rel="canonical" href="' + escapeSocialHtml(meta.canonical) + '">',
    tag('robots', meta.robots || 'index, follow', 'name'),
    tag('og:site_name', meta.siteName || 'Delixious'),
    tag('og:type', meta.type || 'website'),
    tag('og:title', meta.title),
    tag('og:description', meta.description),
    tag('og:url', meta.canonical),
    tag('og:image', meta.image),
    tag('og:image:secure_url', meta.image),
    tag('og:image:type', meta.imageType),
    tag('og:image:alt', meta.imageAlt),
    tag('twitter:card', 'summary_large_image', 'name'),
    tag('twitter:title', meta.title, 'name'),
    tag('twitter:description', meta.description, 'name'),
    tag('twitter:image', meta.image, 'name'),
    tag('twitter:image:alt', meta.imageAlt, 'name'),
    tag('og:locale', 'en_NG'),
    meta.structuredData
      ? '<script type="application/ld+json">' + JSON.stringify(meta.structuredData).replace(/</g, '\\u003c') + '</script>'
      : '',
    '</head>',
    '<body>',
    '<main>',
    '<h1>' + escapeSocialHtml(meta.name || meta.title) + '</h1>',
    '<p>' + escapeSocialHtml(meta.description) + '</p>',
    '<a href="' + escapeSocialHtml(meta.canonical) + '">View menu and order on Delixious</a>',
    '</main>',
    '</body>',
    '</html>',
  ];
  return tags.filter(Boolean).join('\n');
}
