import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

/**
 * In production this same process serves the built SPA as well as the API.
 *
 * That is not tidiness, it is a requirement: apps/web/src/lib/api.ts fetches
 * the RELATIVE path `/api/...`, so the browser resolves it against whichever
 * host served the page. A frontend on app.example.org would call
 * app.example.org/api and never reach a backend on api.example.org.
 *
 * Sharing one origin also makes the refresh cookie first-party with no CORS in
 * the picture at all — the Safari/iOS trouble described in the README stops
 * existing rather than being worked around.
 */
const WEB_DIST = join(__dirname, '..', '..', 'web', 'dist');

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  /**
   * Cloud Run terminates TLS at its front end and forwards plain HTTP, so every
   * request arrives from the proxy. Without this, ThrottlerGuard sees one
   * client IP for the entire world and the 5-logins-per-minute limit on
   * /api/auth/login would lock out all thirty catechists at once.
   */
  app.set('trust proxy', 1);

  app.use(
    helmet({
      /**
       * The SPA styles itself through React `style={{...}}` props in ~170
       * places, plus one inline <style> in index.html. Helmet's default
       * `style-src 'self'` drops every one of them, and the app renders as a
       * white page of stacked unstyled text. This is invisible in development
       * because Vite serves the frontend from its own origin.
       *
       * Scripts stay locked to 'self': vite-plugin-pwa emits registerSW.js as a
       * real file rather than an inline script, so nothing needs loosening
       * there. `blob:` covers the QR scanner's worker and camera preview.
       */
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'style-src': ["'self'", "'unsafe-inline'"],
          'img-src': ["'self'", 'data:', 'blob:'],
          'worker-src': ["'self'", 'blob:'],
          'media-src': ["'self'", 'blob:'],
          'connect-src': ["'self'"],
        },
      },
      /** Buys nothing here, and breaks the camera preview on some Android builds. */
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(cookieParser());
  app.setGlobalPrefix('api');

  /**
   * Only reachable when someone deliberately points a different origin at this
   * API. The normal path is same-origin, where CORS never comes into play.
   */
  app.enableCors({
    origin: (process.env.CORS_ORIGIN ?? '').split(',').filter(Boolean),
    credentials: true,
  });

  if (existsSync(WEB_DIST)) {
    app.useStaticAssets(WEB_DIST, {
      index: false,
      setHeaders(res: Response, filePath: string) {
        // Vite fingerprints everything under /assets, so those can be pinned
        // forever. sw.js and the manifest must NOT be: a stale service worker
        // keeps handing last month's bundle to a phone that never asked for it.
        const fingerprinted = filePath.includes(`${sep}assets${sep}`);
        res.setHeader(
          'Cache-Control',
          fingerprinted ? 'public, max-age=31536000, immutable' : 'no-cache',
        );
      },
    });

    /**
     * SPA fallback. Plain middleware, so it runs before Nest's router — hence
     * the explicit /api passthrough. Everything else is a client-side route and
     * has to return index.html, or reloading the page on one of those URLs 404s.
     *
     * TWO SHELLS, NOT ONE. /ph is the parent portal and gets ph.html; it is a
     * separate Vite entry, not a route inside the catechist app, and serving
     * it index.html would drop a parent who scanned a QR code straight into
     * App.tsx — whose very first act on iOS Safari is to refuse to render
     * anything but "add this app to your Home Screen". The full reasoning is
     * in ph.html.
     *
     * `/ph` with no code is included deliberately: that is where the portal
     * sends itself after spending the code out of the URL, so a reload has to
     * land somewhere real.
     */
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();

      const isParentPortal =
        req.path === '/ph' || req.path.startsWith('/ph/');
      res.sendFile(join(WEB_DIST, isParentPortal ? 'ph.html' : 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');
  console.log(`API listening at http://localhost:${port}/api`);
}

void bootstrap();
