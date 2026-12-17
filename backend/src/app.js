const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const { securityHeaders } = require('./middleware/security');

dotenv.config();

const app = express();
app.disable('x-powered-by');
app.use(securityHeaders);

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Permite chamadas same-origin / servidor-servidor / proxy Nginx (sem header Origin)
    if (!origin) return callback(null, true);
    if (allowedOrigins.length > 0) {
      return callback(null, allowedOrigins.includes(origin));
    }
    // Permite localhost / rede local / domínio interno sg.hsa (HTTP/HTTPS em portas padrão ou Vite dev)
    if (/^https?:\/\/(localhost|127\.0\.0\.1|sg\.hsa|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origem não autorizada pela política de CORS.'));
  },
  credentials: true
}));
app.use(express.json({ limit: '5mb' }));

// Routes
const contractsRoutes = require('./routes/contracts');
const sectorsRoutes = require('./routes/sectors');
const configRoutes = require('./routes/config');
const documentosRoutes = require('./routes/documentos');
const backupRoutes = require('./routes/backup');
const usersRoutes = require('./routes/users');
const authRoutes = require('./routes/auth');
const alertasRoutes = require('./routes/alertas');
const ittsRouter = require('./routes/itts');
const esclarecimentosRoutes = require('./routes/esclarecimentos');
const revisoesContratuaisRoutes = require('./routes/revisoesContratuais');
const auditoriaRoutes = require('./routes/auditoria');
const exportRoutes = require('./routes/export');
const oficiosRoutes = require('./routes/oficios');

app.use('/api/auth', authRoutes);
app.use('/api/setores', sectorsRoutes);
app.use('/api/contratos', contractsRoutes);
app.use('/api/usuarios', usersRoutes);
app.use('/api/config', configRoutes);
app.use('/api/documentos', documentosRoutes);
app.use('/api/backup', backupRoutes);
app.use('/api/alertas', alertasRoutes);
app.use('/api/itts', ittsRouter);
app.use('/api/esclarecimentos', esclarecimentosRoutes);
app.use('/api/revisoes-contratuais', revisoesContratuaisRoutes);
app.use('/api/auditoria', auditoriaRoutes);
app.use('/api/export', exportRoutes);
app.use('/api/oficios', oficiosRoutes);

// Simple healthcheck
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Global error handler (evita vazamento de stack trace e converte erros de Multer/CORS em resposta limpa)
app.use((err, req, res, next) => {
  if (!err) return next();
  console.error('[ErrorHandler]', err.message);
  if (err.name === 'MulterError' || String(err.message || '').includes('Tipo de arquivo não permitido')) {
    return res.status(400).json({ error: err.message });
  }
  if (String(err.message || '').includes('CORS')) {
    return res.status(403).json({ error: 'Origem não autorizada.' });
  }
  return res.status(err.status || 500).json({ error: 'Erro interno no servidor.' });
});

const { initJobs } = require('./services/alertJob');
const { ensureEsclarecimentosSchema } = require('./services/esclarecimentoMigration');
const { ensureRevisaoContratualSchema } = require('./services/revisaoContratualMigration');
const { ensureImprovementsSchema } = require('./services/improvementsMigration');
const { ensureOficiosSchema } = require('./services/oficioMigration');
const PORT = process.env.PORT || 3000;

Promise.resolve()
  .then(() => ensureEsclarecimentosSchema())
  .then(() => ensureRevisaoContratualSchema())
  .then(() => ensureImprovementsSchema())
  .then(() => ensureOficiosSchema())
  .then(() => ittsRouter.consolidateIttAttachments())
  .then(() => initJobs())
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Backend server running on port ${PORT}`);
    });
  });
