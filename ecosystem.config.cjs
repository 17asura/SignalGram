/**
 * SignalGram — Configuração PM2 para Linux
 *
 * Uso rápido:
 *   1. npm install
 *   2. npm run build
 *   3. pm2 start ecosystem.config.cjs --only signalgram-web
 *      (ou `pm2 start ecosystem.config.cjs` para iniciar também o Worker Playwright)
 *   4. pm2 save && pm2 startup
 *
 * Nota sobre porta:
 *   Defina `PORT=3001` (ou outra porta livre) no ficheiro `.env` se a porta 3000
 *   já estiver ocupada por outra aplicação no PM2.
 */
const fs = require('node:fs');
const path = require('node:path');

const logsDir = path.join(__dirname, 'logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Carrega variáveis do ficheiro .env local (se existir) para sincronizar PORT entre Webapp e Worker
function readLocalDotEnv() {
  const envFile = path.join(__dirname, '.env');
  const vars = {};
  if (!fs.existsSync(envFile)) return vars;
  try {
    const lines = fs.readFileSync(envFile, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed
        .slice(eq + 1)
        .trim()
        .replace(/^["']|["']$/g, '');
      if (key) vars[key] = val;
    }
  } catch {
    // Ignore read errors
  }
  return vars;
}

const dotEnv = readLocalDotEnv();
const resolvedPort = Number(process.env.PORT || dotEnv.PORT || 3000);
const nodeMajor = Number(process.versions.node.split('.')[0]);
const useNativeTs = nodeMajor >= 22;

module.exports = {
  apps: [
    {
      name: 'signalgram-web',
      cwd: __dirname,
      script: 'server.ts',
      interpreter: 'node',
      ...(useNativeTs ? {} : { interpreter_args: '--import tsx' }),
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      wait_ready: true,
      listen_timeout: 12000,
      kill_timeout: 5000,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      error_file: path.join(logsDir, 'signalgram-web-error.log'),
      out_file: path.join(logsDir, 'signalgram-web-out.log'),
      merge_logs: true,
      env: {
        NODE_ENV: 'production',
        PORT: resolvedPort,
      },
      env_development: {
        NODE_ENV: 'development',
        PORT: resolvedPort,
      },
    },
    {
      name: 'signalgram-worker',
      cwd: path.join(__dirname, 'collectors', 'playwright-worker'),
      script: 'worker.js',
      args: '--daemon',
      interpreter: 'node',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '768M',
      restart_delay: 15000,
      kill_timeout: 10000,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      error_file: path.join(logsDir, 'signalgram-worker-error.log'),
      out_file: path.join(logsDir, 'signalgram-worker-out.log'),
      merge_logs: true,
      env: {
        NODE_ENV: 'production',
        SIGNALGRAM_BACKEND_URL:
          dotEnv.SIGNALGRAM_BACKEND_URL || `http://localhost:${resolvedPort}`,
        SIGNALGRAM_DAEMON: 'true',
        SIGNALGRAM_START_HOUR: '9',
        SIGNALGRAM_END_HOUR: '23',
      },
    },
  ],
};
