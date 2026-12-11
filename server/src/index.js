import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ZodError } from 'zod';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, validateProductionConfig } from './config.js';
import router from './routes.js';
import { errorHandler, notFound, ApiError } from './errors.js';
import { applySchema } from './schema.js';
import { oauthAuthorizationServerMetadata, oauthProtectedResourceMetadata } from './workbuddy.js';
import { initializeAtsLibrary } from './ats-repository.js';

const app = express();
// Public traffic reaches the API through local/private Nginx hops. Trust only those
// proxy ranges so req.ip resolves to the original client for rate limiting and audit logs.
app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal']);
const dirname = path.dirname(fileURLToPath(import.meta.url));
const staticDir = path.resolve(dirname, '../../out');

validateProductionConfig();

app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      scriptSrc: ["'self'", "'sha256-xtqNUUEOB5KZhpl+v7DuLaWnTc+LftgXGgzCSiQahU0='"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://static.readdy.ai', 'https://thirdwx.qlogo.cn', 'https://wx.qlogo.cn'],
      connectSrc: ["'self'"],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
    },
  },
  hsts: process.env.NODE_ENV === 'production' ? undefined : false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: false,
  originAgentCluster: false,
}));
const allowedOrigins = config.corsOrigin.split(',').map((origin) => origin.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || config.corsOrigin === '*' || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new ApiError(403, '请求来源不被允许'));
  },
  credentials: true,
}));
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: false }));

app.get('/.well-known/oauth-protected-resource', oauthProtectedResourceMetadata);
app.get('/.well-known/oauth-authorization-server', oauthAuthorizationServerMetadata);
app.use('/api', router);
app.use(express.static(staticDir));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    next();
    return;
  }
  res.sendFile(path.join(staticDir, 'index.html'));
});
app.use(notFound);

app.use((error, req, res, next) => {
  if (error instanceof ZodError) {
    errorHandler(new ApiError(400, '请求参数不正确', error.flatten()), req, res, next);
    return;
  }
  errorHandler(error, req, res, next);
});

try {
  await applySchema();
  await initializeAtsLibrary();
} catch (error) {
  if (process.env.NODE_ENV === 'production') throw error;
  console.warn('[api] database unavailable, starting with limited local dev mode:', error.message);
}

app.listen(config.port, () => {
  console.log(`[api] listening on http://0.0.0.0:${config.port}`);
});
