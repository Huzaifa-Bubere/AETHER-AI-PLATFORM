import { Router } from 'express';
import http from 'http';
import { getPreviewByToken } from '../services/workspace.service';

/**
 * Token-scoped preview proxy.
 *
 * The browser iframe cannot send the Authorization header, so a short random
 * token identifies one workspace preview. The preview app is served under an
 * opaque-origin sandbox in the UI, and this proxy never forwards AETHER
 * cookies, Authorization headers, or Set-Cookie headers.
 */
const router = Router();

function proxy(req: any, res: any) {
  const token = String(req.params.token || '');
  const session = getPreviewByToken(token);
  if (!session) {
    res.status(404).json({ success: false, error: 'Preview is not running or the token is invalid' });
    return;
  }
  const suffix = req.params.previewPath ? `/${String(req.params.previewPath)}` : '';
  const targetPath = `${suffix}${req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''}` || '/';
  const headers: Record<string, any> = {};
  for (const [key, value] of Object.entries(req.headers || {})) {
    const lower = key.toLowerCase();
    if (['host', 'cookie', 'authorization', 'connection', 'content-length', 'accept-encoding'].includes(lower)) continue;
    headers[key] = value;
  }
  headers.host = `127.0.0.1:${session.port}`;
  const proxyReq = http.request(
    {
      host: '127.0.0.1',
      port: session.port,
      path: targetPath.startsWith('/') ? targetPath : `/${targetPath}`,
      method: req.method,
      headers,
      timeout: 20000,
    },
    (proxyRes) => {
      const outHeaders: Record<string, any> = {};
      for (const [key, value] of Object.entries(proxyRes.headers || {})) {
        const lower = key.toLowerCase();
        if (['set-cookie', 'content-security-policy', 'x-frame-options', 'transfer-encoding', 'connection'].includes(lower)) continue;
        outHeaders[key] = value;
      }
      outHeaders['cache-control'] = 'no-store';
      outHeaders['x-content-type-options'] = 'nosniff';
      outHeaders['content-security-policy'] = "default-src 'self' 'unsafe-inline' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'self' http://localhost:5175 http://localhost:5174 http://localhost:3000";
      res.writeHead(proxyRes.statusCode || 502, outHeaders);
      proxyRes.pipe(res);
    },
  );
  proxyReq.on('timeout', () => {
    proxyReq.destroy(new Error('Preview request timed out'));
  });
  proxyReq.on('error', (err) => {
    if (!res.headersSent) res.status(502).json({ success: false, error: `Preview unavailable: ${err.message}` });
    else res.end();
  });
  if (req.method === 'GET' || req.method === 'HEAD') proxyReq.end();
  else req.pipe(proxyReq);
}

router.all('/:token', proxy);
router.all('/:token/*previewPath', proxy);

export default router;
