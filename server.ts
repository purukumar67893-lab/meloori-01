import express from 'express';
import fs from 'fs';
import http from 'http';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { applyRouteSeoToHtml, createApiApp, IS_PROD, IS_VERCEL } from './server/app.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = await createApiApp();
  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: hmrDisabled ? false : { server: httpServer },
        hmr: !hmrDisabled,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        let code = result.code;
        if (hmrDisabled) {
          code = code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              'Promise.resolve();'
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;'
            );
        } else {
          code = code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            'Promise.resolve(transport.connect(createHMRHandler(handleMessage))).catch(() => {});'
          );
        }
        res.setHeader('Content-Type', 'application/javascript');
        return res.send(code);
      } catch {
        return next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    const distIndexHtmlPath = path.join(distPath, 'index.html');
    let cachedDistHtml: string | null = null;

    app.use(
      express.static(distPath, {
        index: false,
        etag: true,
        lastModified: true,
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (normalized.endsWith('/sw.js')) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          } else if (normalized.endsWith('/manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=3600');
          } else if (normalized.includes('/dist/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (/\.(?:svg|png|jpg|jpeg|webp|ico|woff2)$/i.test(normalized)) {
            res.setHeader('Cache-Control', 'public, max-age=604800');
          } else if (/(?:sitemap\.xml|robots\.txt|llms\.txt|ard\.json)$/i.test(normalized)) {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          }
        },
      })
    );

    app.get('/assets/*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.status(404).end();
    });

    app.get('*', (req, res) => {
      try {
        if (!cachedDistHtml && fs.existsSync(distIndexHtmlPath)) {
          cachedDistHtml = fs.readFileSync(distIndexHtmlPath, 'utf8');
        }
        if (!cachedDistHtml) {
          return res.status(503).send('Application build is unavailable.');
        }
        const html = applyRouteSeoToHtml(cachedDistHtml, req.path);
        const etag = `"${crypto.createHash('sha256').update(html).digest('hex').slice(0, 16)}"`;
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.setHeader('ETag', etag);
        if (req.headers['if-none-match'] === etag) {
          return res.status(304).end();
        }
        res.status(200);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(html);
      } catch {
        if (fs.existsSync(distIndexHtmlPath)) {
          res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          return res.sendFile(distIndexHtmlPath);
        }
        return res.status(500).send('Unable to load application.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Meloori server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    httpServer.close(() => {
      process.exit(0);
    });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

if (!IS_VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
