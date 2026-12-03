import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { Server } from 'socket.io';
import { config } from './config.js';
import { store } from './store/index.js';
import { mountAuth } from './auth.js';
import { apiRouter } from './routes.js';
import { mountSocket } from './socket.js';
import { initRadios, bootAllRadios } from './radio/manager.js';

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: config.appUrl } });

app.disable('x-powered-by');

// Front em outro domínio (ex.: Vercel): libera a API só para o APP_URL. A sessão vai no header, sem cookies.
app.use('/api', (req, res, next) => {
  if (req.headers.origin === config.appUrl) {
    res.setHeader('Access-Control-Allow-Origin', config.appUrl);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

mountAuth(app);
app.use('/api', apiRouter());

// Em produção o próprio servidor entrega o front buildado (web/dist): uma URL só para web e desktop.
const webDist = path.resolve('../web/dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist, { maxAge: '1h', index: false }));
  app.get('*', (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
}

initRadios(io);
mountSocket(io);

server.listen(config.port, config.host, () => {
  console.log(`[server] http://127.0.0.1:${config.port}  (store: ${store.name})`);
  bootAllRadios().catch((e) => console.error('[radio] boot falhou:', e));
});
