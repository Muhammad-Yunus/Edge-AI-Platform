import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { initializeDatabase } from './src/db/init.ts';
import { setupRealtimeServers } from './src/server/realtime.ts';
import { registerApiRoutes } from './src/server/routes.ts';

async function startServer() {
  const port = Number(process.env.APP_PORT || 3000);
  const app = express();
  const httpServer = http.createServer(app);

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  void initializeDatabase();
  await setupRealtimeServers(httpServer);
  registerApiRoutes(app, port);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Edge AI Platform server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Edge AI Platform server:', err);
  process.exit(1);
});
