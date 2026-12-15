import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

// Local development host only. Since Sprint 02 the QR endpoints live in the Cloudflare
// Worker (worker/, DL-018); the app calls it via VITE_QR_API_URL. Firebase identifiers come
// from the same git-ignored .env.local the Vite client reads (DL-010).
dotenv.config({ path: ['.env.local', '.env'] });

const PORT = 3000;
const TIMEZONE = 'Europe/Sarajevo';

function formatSarajevoTimeParts(date: Date): { dateKey: string; localTimeHHmm: string } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const dateKey = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = get('hour') === '24' ? '00' : get('hour');
  const localTimeHHmm = `${hour}:${get('minute')}`;
  return { dateKey, localTimeHHmm };
}

async function bootstrapServer(): Promise<void> {
  const app = express();
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Permissions-Policy', 'camera=(self)');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const now = new Date();
    const { dateKey, localTimeHHmm } = formatSarajevoTimeParts(now);
    res.json({ ok: true, serverTimestampIso: now.toISOString(), dateKey, localTimeHHmm, timezone: TIMEZONE });
  });

  if (process.env.NODE_ENV !== 'production') {
    if (!process.env.DISABLE_HMR) {
      process.env.DISABLE_HMR = 'true';
    }
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (process.env.DISABLE_HMR === 'true' && req.path === '/@vite/client') {
        const chunks: Buffer[] = [];
        const origWrite = res.write.bind(res);
        const origEnd = res.end.bind(res);
        res.write = ((chunk: unknown, ...args: unknown[]) => {
          if (chunk) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          }
          return true;
        }) as typeof res.write;
        res.end = ((chunk?: unknown, ...args: unknown[]) => {
          if (chunk) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
          }
          const raw = Buffer.concat(chunks).toString('utf8');
          const patched = raw
            .replace(
              'await wsTransport.connect(handlers);',
              '/* HMR WebSocket disabled in preview */ return;',
            )
            .replace(
              'else throw new SendBeforeConnectError("send was called before connect");',
              'else return;',
            )
            .replace(
              'wsTransport.send(data);',
              'void data;',
            );
          res.write = origWrite;
          res.end = origEnd;
          res.removeHeader('Content-Length');
          res.setHeader('Content-Length', Buffer.byteLength(patched, 'utf8'));
          return origEnd(patched);
        }) as typeof res.end;
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build nije pronađen.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`IDSS Attendance server pokrenut na portu ${PORT}`);
  });
}

bootstrapServer().catch((err) => {
  console.error('Greška pri pokretanju servera:', err);
  process.exit(1);
});
