import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// The browser talks only to this dev server (same origin), so the Spring services need no CORS changes.
//   /api/*    -> API Gateway (8080)
//   /agent/*  -> local Demo Control Agent (127.0.0.1:7070), prefix stripped
// When a target is down the proxy answers with a JSON body and an X-Proxy-Error header so the UI can
// tell "gateway process unreachable" apart from "gateway reachable but a downstream service is down".
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const gateway = env.GATEWAY_URL || 'http://localhost:8080';
  const agent = env.DEMO_AGENT_URL || 'http://127.0.0.1:7070';

  const onProxyError = (target) => (proxy) => {
    proxy.on('error', (err, _req, res) => {
      if (!res || res.headersSent || typeof res.writeHead !== 'function') return;
      res.writeHead(502, { 'Content-Type': 'application/json', 'X-Proxy-Error': target });
      res.end(JSON.stringify({ error: 'UPSTREAM_UNREACHABLE', target, code: err.code || err.message }));
    });
  };

  const viaGateway = { target: gateway, changeOrigin: true, configure: onProxyError('gateway') };
  const proxy = {
    // Swagger UI is served by the gateway (same paths nginx proxies in the Docker deployment).
    '/swagger-ui': viaGateway,
    '/v3/api-docs': viaGateway,
    '/webjars': viaGateway,
    '/api': {
      target: gateway,
      changeOrigin: true,
      configure: (p) => {
        onProxyError('gateway')(p);
        // The browser is same-origin with this server, so CORS does not apply. Drop the Origin header:
        // the gateway forwards it, and auth-service's own CORS policy (8080/8084 only) would answer 403.
        p.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'));
      },
    },
    '/agent': {
      target: agent,
      changeOrigin: true,
      rewrite: (p) => p.replace(/^\/agent/, ''),
      configure: onProxyError('agent'),
    },
  };

  return {
    plugins: [react()],
    server: { host: 'localhost', port: 5173, strictPort: true, proxy },
    preview: { host: 'localhost', port: 4173, strictPort: true, proxy },
  };
});
