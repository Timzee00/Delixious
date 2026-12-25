import adminRoutes from './routes/admin.routes.js';
import walletRoutes from './routes/wallet.routes.js';
import onboardingRoutes from './routes/onboarding.routes.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import dotenv from 'dotenv';
import sharp from 'sharp';

import authRoutes from './routes/auth.routes.js';
import restaurantsRoutes from './routes/restaurants.routes.js';
import menuItemsRoutes from './routes/menu.routes.js';
import searchRoutes from './routes/search.routes.js';
import uploadRoutes from './routes/upload.routes.js';
import cartRoutes from './routes/cart.routes.js';
import ordersRoutes from './routes/orders.routes.js';
import paymentsRoutes from './routes/payments.routes.js';
import deliveryRoutes from './routes/delivery.routes.js';
import reviewsRoutes from './routes/reviews.routes.js';
import notificationsRoutes from './routes/notifications.routes.js';
import favoritesRoutes from './routes/favorites.routes.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { csrfProtection } from './middleware/csrf.js';
import { requestContext } from './middleware/requestContext.js';
import logger from './utils/logger.js';
import { supabaseAdmin } from './config/supabase.js';
import {
  isSocialCrawler,
  resolvePublicOrigin,
  resolveRestaurantSocialPreview,
  buildBrandSocialMeta,
  buildBrandSocialCardSvg,
  buildRestaurantSocialCardSvg,
  buildUnavailableSocialMeta,
  buildFallbackSocialMeta,
  renderSocialPreviewHTML,
} from './utils/social-preview.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
let brandSocialImagePromise = null;
const restaurantSocialImageCache = new Map();

async function getBrandSocialImage() {
  if (!brandSocialImagePromise) {
    brandSocialImagePromise = sharp(Buffer.from(buildBrandSocialCardSvg()))
      .png({ compressionLevel: 9 })
      .toBuffer()
      .catch((error) => {
        brandSocialImagePromise = null;
        throw error;
      });
  }
  return brandSocialImagePromise;
}

async function getRestaurantSocialImage(meta) {
  const key = [meta.canonical, meta.title, meta.description].join('|');
  const cached = restaurantSocialImageCache.get(key);
  if (cached) {
    restaurantSocialImageCache.delete(key);
    restaurantSocialImageCache.set(key, cached);
    return cached;
  }

  const imagePromise = sharp(Buffer.from(buildRestaurantSocialCardSvg(meta)))
    .png({ compressionLevel: 9 })
    .toBuffer();
  restaurantSocialImageCache.set(key, imagePromise);
  if (restaurantSocialImageCache.size > 64) {
    restaurantSocialImageCache.delete(restaurantSocialImageCache.keys().next().value);
  }
  imagePromise.catch(() => restaurantSocialImageCache.delete(key));
  return imagePromise;
}

app.set('trust proxy', 1);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: '2mb', verify: (req, res, buf) => { req.rawBody = buf; } }));
app.use(requestContext);
// Dynamic customer, order, account and payment responses must never be cached
// by an intermediate reverse proxy or shared CDN.
app.use('/api', (req, res, next) => {
  const pub=req.method==='GET'&&/^\/(restaurants|menu-items|search)(\/|$)/.test(req.path);
  res.set('Cache-Control', pub?'public, max-age=30, s-maxage=120, stale-while-revalidate=300':'private, no-store');
  next();
});
app.use(csrfProtection);

const limiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX) || 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again shortly.' },
});
app.use('/api', limiter);

app.get('/health', (req, res) => res.json({ status: 'ok', service:'delixious', version:process.env.npm_package_version||'1.0.0', uptime_seconds:Math.round(process.uptime()), timestamp: new Date().toISOString() }));
app.get('/api/health', async (req,res)=>{const started=Date.now();try{const {error}=await supabaseAdmin.from('restaurants').select('id',{count:'exact',head:true}).limit(1);res.status(error?503:200).json({status:error?'degraded':'ok',database:error?'unavailable':'ok',latency_ms:Date.now()-started,timestamp:new Date().toISOString()})}catch{res.status(503).json({status:'degraded',database:'unavailable',latency_ms:Date.now()-started})}});

const openapiDocument = JSON.parse(fs.readFileSync(path.join(__dirname, '../openapi.json'), 'utf-8'));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiDocument));

app.use('/api/auth', authRoutes);
app.use('/api/restaurants', restaurantsRoutes);
app.use('/api/menu-items', menuItemsRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/favorites', favoritesRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/onboarding', onboardingRoutes);

// Branded, shareable PNGs are rendered on demand from trusted SVG templates.
// No user-supplied image URL is fetched or embedded by these handlers.
app.get('/social-card.png', async (req, res, next) => {
  try {
    const image = await getBrandSocialImage();
    return res.status(200).set({
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400, s-maxage=604800',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    }).send(image);
  } catch (error) {
    logger.warn('Delixious brand social image failed', {
      message: String(error?.message || 'unavailable').slice(0, 120),
    });
    return next(error);
  }
});

app.get('/social-card/restaurants/:slug.png', async (req, res, next) => {
  const origin = resolvePublicOrigin(req);
  if (!origin) return res.status(400).type('text/plain').send('Invalid public origin');

  try {
    const meta = await resolveRestaurantSocialPreview(supabaseAdmin, req.params.slug, origin);
    if (!meta) {
      return res.status(404).set({
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
        'X-Content-Type-Options': 'nosniff',
      }).type('text/plain').send('Restaurant not found');
    }

    const image = await getRestaurantSocialImage(meta);
    return res.status(200).set({
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=600, s-maxage=1800, stale-while-revalidate=86400',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    }).send(image);
  } catch (error) {
    logger.warn('Delixious restaurant social image failed', {
      path: req.path,
      message: String(error?.message || 'unavailable').slice(0, 120),
    });
    return next(error);
  }
});

// The homepage gets an independent brand preview. Regular visitors still
// receive the normal SPA; crawlers receive metadata before any JavaScript.
app.get('/', (req, res, next) => {
  if (!isSocialCrawler(req.get('user-agent') || '')) return next();
  const origin = resolvePublicOrigin(req);
  if (!origin) return next();
  const meta = buildBrandSocialMeta(origin);
  return res.status(200).set({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'public, max-age=60, s-maxage=300',
    'Vary': 'User-Agent',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'index, follow',
  }).send(renderSocialPreviewHTML(meta));
});

// Social crawlers need complete metadata in the first HTML response. React
// updates the page after JavaScript loads, which is too late for many preview
// bots. Ordinary visitors continue to the existing SPA without a redirect.
app.get('/restaurants/:id', async (req, res, next) => {
  if (!isSocialCrawler(req.get('user-agent') || '')) return next();

  const origin = resolvePublicOrigin(req);
  if (!origin) return next();

  const canonicalPath = req.path;
  const commonHeaders = {
    'Content-Type': 'text/html; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    Vary: 'User-Agent',
  };

  try {
    const meta = await resolveRestaurantSocialPreview(supabaseAdmin, req.params.id, origin);
    if (!meta) {
      const unavailable = buildUnavailableSocialMeta(origin, canonicalPath);
      return res.status(404).set({
        ...commonHeaders,
        'Cache-Control': 'public, max-age=30, s-maxage=60',
        'X-Robots-Tag': 'noindex, nofollow',
      }).send(renderSocialPreviewHTML(unavailable));
    }

    return res.status(200).set({
      ...commonHeaders,
      'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
      'X-Robots-Tag': 'index, follow',
    }).send(renderSocialPreviewHTML(meta));
  } catch (error) {
    logger.warn('Restaurant social preview lookup failed', {
      path: req.path,
      message: String(error?.message || 'unavailable').slice(0, 120),
    });
    const fallback = buildFallbackSocialMeta(origin, canonicalPath);
    return res.status(200).set({
      ...commonHeaders,
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    }).send(renderSocialPreviewHTML(fallback));
  }
});

// Production deployment: Render serves the React/Vite frontend from this
// same Express service. This keeps browser auth cookies and API requests on
// one origin while retaining the existing /api routes.
const frontendDist = path.resolve(__dirname, '../frontend/dist');
const frontendIndex = path.join(frontendDist, 'index.html');
if (fs.existsSync(frontendIndex)) {
  app.use(express.static(frontendDist, { index: false }));
  app.get('*', (req, res, next) => {
    if (req.path === '/health' || req.path.startsWith('/api/')) return next();
    return res.sendFile(frontendIndex);
  });
} else {
  logger.warn(`Frontend build not found at ${frontendDist}; API-only mode is active.`);
}

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
