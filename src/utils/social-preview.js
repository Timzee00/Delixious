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

function renderSocialCardSvg({ eyebrow, title, description, action }) {
  const safeEyebrow = escapeSocialHtml(cleanSocialText(eyebrow, 52));
  const safeTitle = escapeSocialHtml(cleanSocialText(title, 48));
  const safeDescription = escapeSocialHtml(cleanSocialText(description, 112));
  const safeAction = escapeSocialHtml(cleanSocialText(action, 42));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs>
      <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#152f30"/>
        <stop offset="1" stop-color="#071a1b"/>
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#ef6d4e"/>
        <stop offset="1" stop-color="#f4a261"/>
      </linearGradient>
      <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
        <path d="M48 0H0V48" fill="none" stroke="#ffffff" stroke-opacity=".045" stroke-width="1"/>
      </pattern>
    </defs>
    <rect width="1200" height="630" fill="url(#background)"/>
    <rect width="1200" height="630" fill="url(#grid)"/>
    <circle cx="1060" cy="100" r="230" fill="#f4a261" fill-opacity=".09"/>
    <circle cx="1100" cy="110" r="155" fill="none" stroke="#f4a261" stroke-opacity=".23" stroke-width="2"/>
    <circle cx="1100" cy="110" r="115" fill="none" stroke="#ffffff" stroke-opacity=".18" stroke-width="2"/>
    <g transform="translate(930 58)" fill="none" stroke="#f4a261" stroke-width="12">
      <circle cx="112" cy="112" r="71"/>
      <circle cx="112" cy="112" r="48" stroke="#ffffff" stroke-opacity=".9" stroke-width="5"/>
      <path d="M17 12v71m-17-71v34m34-34v34m-17 37v61m168-132v132m-17-132v47m-17-47v47" stroke-linecap="round"/>
    </g>
    <rect x="68" y="66" width="1064" height="498" rx="34" fill="#ffffff" fill-opacity=".055" stroke="#ffffff" stroke-opacity=".12"/>
    <rect x="108" y="112" width="8" height="40" rx="4" fill="url(#accent)"/>
    <text x="140" y="143" fill="#f7b27c" font-family="Arial,Helvetica,sans-serif" font-size="27" font-weight="700" letter-spacing="5">DELIXIOUS</text>
    <text x="108" y="255" fill="#ffffff" font-family="Arial,Helvetica,sans-serif" font-size="58" font-weight="700">${safeTitle}</text>
    <text x="110" y="320" fill="#dce8e3" font-family="Arial,Helvetica,sans-serif" font-size="27">${safeEyebrow}</text>
    <text x="110" y="386" fill="#c2d2ca" font-family="Arial,Helvetica,sans-serif" font-size="23">${safeDescription}</text>
    <rect x="108" y="449" width="330" height="68" rx="15" fill="url(#accent)"/>
    <text x="273" y="492" text-anchor="middle" fill="#142829" font-family="Arial,Helvetica,sans-serif" font-size="23" font-weight="700">${safeAction}</text>
    <text x="108" y="544" fill="#9fb8ad" font-family="Arial,Helvetica,sans-serif" font-size="17" letter-spacing="2">DISCOVER LOCAL FOOD. ORDER WITH EASE.</text>
  </svg>`;
}

export function buildBrandSocialCardSvg() {
  return renderSocialCardSvg({
    eyebrow: 'DISCOVER LOCAL RESTAURANTS, MENUS AND DELIVERY',
    title: 'Order local. Eat well.',
    description: 'Find nearby food spots, browse menus and enjoy convenient delivery.',
    action: 'EXPLORE DELIXIOUS',
  });
}

export function buildRestaurantSocialCardSvg(meta) {
  return renderSocialCardSvg({
    eyebrow: 'A LOCAL FOOD SPOT ON DELIXIOUS',
    title: meta?.title || 'Discover this restaurant',
    description: meta?.description || 'View the menu and order on Delixious.',
    action: 'VIEW MENU & ORDER',
  });
}

export function buildBrandSocialMeta(origin) {
  const canonical = new URL('/', origin).href;
  const image = new URL('/social-card.png', origin).href;
  const title = 'Delixious | Order local. Eat well.';
  const description = 'Discover local restaurants, browse menus and order your favourites with convenient delivery on Delixious.';
  return {
    title,
    description,
    canonical,
    image,
    imageAlt: 'Delixious — discover local restaurants and order food',
    imageType: 'image/png',
    imageWidth: 1200,
    imageHeight: 630,
    siteName: 'Delixious',
    type: 'website',
    robots: 'index, follow',
    name: 'Delixious',
    structuredData: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: 'Delixious',
      url: canonical,
      description,
    },
  };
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
  const uploadedImage = safeSocialImageUrl(restaurant?.cover_image_url, origin) ||
    safeSocialImageUrl(restaurant?.logo_url, origin);
  const slug = canonicalPath.split('/').filter(Boolean).pop() || 'restaurant';
  const image = uploadedImage || new URL('/social-card/restaurants/' + encodeURIComponent(slug) + '.png', origin).href;

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name,
    url: canonical,
    ...(description ? { description } : {}),
    ...(uploadedImage ? { image: uploadedImage } : {}),
    ...(cuisine ? { servesCuisine: cuisine } : {}),
    ...(restaurant?.address || restaurant?.state ? {
      address: {
        '@type': 'PostalAddress',
        ...(restaurant?.address ? { streetAddress: cleanSocialText(restaurant.address, 120) } : {}),
        ...(restaurant?.state ? { addressRegion: cleanSocialText(restaurant.state, 64) } : {}),
        addressCountry: 'NG',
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
    imageAlt: name + ' on Delixious',
    imageType: imageMimeType(image) || 'image/png',
    ...(!uploadedImage ? { imageWidth: 1200, imageHeight: 630 } : {}),
    siteName: 'Delixious',
    type: 'website',
    robots: 'index, follow',
    name,
    structuredData,
  };
}

export function buildUnavailableSocialMeta(origin, canonicalPath) {
  const brand = buildBrandSocialMeta(origin);
  return {
    title: 'Restaurant not available',
    description: 'This food business is unavailable or is no longer publicly listed on Delixious.',
    canonical: new URL(canonicalPath, origin).href,
    image: brand.image,
    imageAlt: brand.imageAlt,
    imageType: brand.imageType,
    imageWidth: brand.imageWidth,
    imageHeight: brand.imageHeight,
    siteName: 'Delixious',
    type: 'website',
    robots: 'noindex, nofollow',
    name: 'Restaurant not available',
    structuredData: null,
  };
}

export function buildFallbackSocialMeta(origin, canonicalPath = '/') {
  const brand = buildBrandSocialMeta(origin);
  return {
    ...brand,
    canonical: new URL(canonicalPath, origin).href,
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
    tag('og:image:width', meta.imageWidth),
    tag('og:image:height', meta.imageHeight),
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
