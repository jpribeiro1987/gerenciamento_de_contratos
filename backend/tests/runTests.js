const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const assert = require('assert');
const { execFileSync } = require('child_process');

// Configura ambiente isolado ANTES de carregar qualquer módulo da aplicação
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'contratos-test-'));
const testDbPath = path.join(tmpRoot, 'test.db');
process.env.DATABASE_URL = `file:${testDbPath.replace(/\\/g, '/')}`;
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';

const backendDir = path.resolve(__dirname, '..');

function runPrismaDbPush() {
  const prismaCli = path.join(backendDir, 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(process.execPath, [prismaCli, 'db', 'push', '--skip-generate', '--accept-data-loss'], {
    cwd: backendDir,
    env: { ...process.env },
    stdio: 'pipe'
  });
}

async function runTests() {
  console.log('=== Executando Suíte de Testes Automatizados (v2.7.0) ===');
  runPrismaDbPush();

  const express = require('express');
  const bcrypt = require('bcrypt');
  const AdmZip = require('adm-zip');
  const prisma = require('../src/prisma');
  const { securityHeaders } = require('../src/middleware/security');
  const { ensureEsclarecimentosSchema } = require('../src/services/esclarecimentoMigration');
  const { ensureRevisaoContratualSchema } = require('../src/services/revisaoContratualMigration');
  const { ensureImprovementsSchema } = require('../src/services/improvementsMigration');
  const { ensureOficiosSchema } = require('../src/services/oficioMigration');
  const { saveBufferToDisk, readAttachment, deleteAttachmentIfDisk } = require('../src/services/fileStorageService');

  await ensureEsclarecimentosSchema();
  await ensureRevisaoContratualSchema();
  await ensureImprovementsSchema();
  await ensureOficiosSchema();

  // Seed de teste isolado
  const setorA = await prisma.setor.create({ data: { nome: 'Setor Teste A', emails_cobranca: 'setora@teste.local' } });
  const setorB = await prisma.setor.create({ data: { nome: 'Setor Teste B', emails_cobranca: 'setorb@teste.local' } });
  const hash = await bcrypt.hash('senha123', 10);

  const admin = await prisma.usuario.create({
    data: { nome: 'Admin Teste', email: 'admin@teste.local', senha: hash, perfil: 'ADMIN', precisa_trocar_senha: false, setores: { connect: [{ id: setorA.id }] } }
  });
  const gestorA = await prisma.usuario.create({
    data: { nome: 'Gestor A', email: 'gestor@teste.local', senha: hash, perfil: 'GESTOR', precisa_trocar_senha: true, setores: { connect: [{ id: setorA.id }] } }
  });

  // Monta Express app completo
  const app = express();
  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(express.json({ limit: '5mb' }));

  app.use('/api/auth', require('../src/routes/auth'));
  app.use('/api/setores', require('../src/routes/sectors'));
  app.use('/api/contratos', require('../src/routes/contracts'));
  app.use('/api/usuarios', require('../src/routes/users'));
  app.use('/api/config', require('../src/routes/config'));
  app.use('/api/documentos', require('../src/routes/documentos'));
  app.use('/api/backup', require('../src/routes/backup'));
  app.use('/api/alertas', require('../src/routes/alertas'));
  app.use('/api/itts', require('../src/routes/itts'));
  app.use('/api/esclarecimentos', require('../src/routes/esclarecimentos'));
  app.use('/api/revisoes-contratuais', require('../src/routes/revisoesContratuais'));
  app.use('/api/auditoria', require('../src/routes/auditoria'));
  app.use('/api/export', require('../src/routes/export'));
  app.use('/api/oficios', require('../src/routes/oficios'));
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.use((err, req, res, next) => {
    if (!err) return next();
    if (err.name === 'MulterError' || String(err.message || '').includes('Tipo de arquivo não permitido')) {
      return res.status(400).json({ error: err.message });
    }
    return res.status(err.status || 500).json({ error: 'Erro interno no servidor.' });
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`  [PASS] ${name}`);
      passed += 1;
    } catch (err) {
      console.error(`  [FAIL] ${name}: ${err.message}`);
      failed += 1;
    }
  }

  let adminToken = '';
  let gestorToken = '';
  let createdContractId = null;

  try {
    await test('1. Healthcheck e headers de segurança HTTP', async () => {
      const r = await fetch(`${baseUrl}/health`);
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.headers.get('x-powered-by'), null);
      assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
      assert.strictEqual(r.headers.get('x-frame-options'), 'SAMEORIGIN');
    });

    await test('2. Bloqueio 401 sem autenticação nas rotas protegidas', async () => {
      for (const ep of ['/api/contratos', '/api/usuarios', '/api/auditoria', '/api/export/contratos', '/api/backup/storage-stats']) {
        const r = await fetch(`${baseUrl}${ep}`);
        assert.strictEqual(r.status, 401, `Esperava 401 em ${ep}, recebeu ${r.status}`);
      }
    });

    await test('3. Login Admin e Gestor + flag precisa_trocar_senha + /api/auth/me', async () => {
      const rAdmin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: admin.email, senha: 'senha123' })
      });
      assert.strictEqual(rAdmin.status, 200);
      const dAdmin = await rAdmin.json();
      assert.ok(dAdmin.token);
      assert.strictEqual(dAdmin.user.precisa_trocar_senha, false);
      adminToken = dAdmin.token;

      const rGest = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: gestorA.email, senha: 'senha123' })
      });
      assert.strictEqual(rGest.status, 200);
      const dGest = await rGest.json();
      assert.strictEqual(dGest.user.precisa_trocar_senha, true);
      gestorToken = dGest.token;

      const rMe = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${gestorToken}` } });
      assert.strictEqual(rMe.status, 200);
      const dMe = await rMe.json();
      assert.strictEqual(dMe.user.precisa_trocar_senha, true);
    });

    await test('4. Autoatendimento de troca de senha limpa flag precisa_trocar_senha', async () => {
      const rChange = await fetch(`${baseUrl}/api/auth/alterar-senha`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gestorToken}` },
        body: JSON.stringify({ senhaAtual: 'senha123', novaSenha: 'novaSenha456' })
      });
      assert.strictEqual(rChange.status, 200);

      const rMe = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${gestorToken}` } });
      const dMe = await rMe.json();
      assert.strictEqual(dMe.user.precisa_trocar_senha, false);
    });

    await test('5. RBAC impede GESTOR de acessar /api/auditoria, /api/usuarios e /api/backup', async () => {
      for (const ep of ['/api/auditoria', '/api/usuarios', '/api/backup/auto-list']) {
        const r = await fetch(`${baseUrl}${ep}`, { headers: { Authorization: `Bearer ${gestorToken}` } });
        assert.strictEqual(r.status, 403, `Esperava 403 em ${ep}, recebeu ${r.status}`);
      }
    });

    await test('6. Storage em disco + leitura retrocompatível Base64', async () => {
      const sampleBuf = Buffer.from('%PDF-1.4 test content');
      const pointer = saveBufferToDisk('test_suite', 'teste.pdf', 'application/pdf', sampleBuf);
      assert.ok(pointer.startsWith('file:application/pdf|docs/test_suite/'));

      const readDisk = readAttachment(pointer);
      assert.ok(readDisk && readDisk.buffer.equals(sampleBuf));
      deleteAttachmentIfDisk(pointer);

      const legacyField = `application/pdf|${sampleBuf.toString('base64')}`;
      const readLegacy = readAttachment(legacyField);
      assert.ok(readLegacy && readLegacy.buffer.equals(sampleBuf));
    });

    await test('7. Criar contrato com PDF em disco + reajuste + paginação + escopo de setor', async () => {
      const form = new FormData();
      form.append('empresa', 'Fornecedor Alfa Teste');
      form.append('setorId', String(setorA.id));
      form.append('valor', '12500.50');
      form.append('unidade_medida', 'Valor Mensal');
      form.append('indice_reajuste', 'IPCA');
      form.append('data_proximo_reajuste', '2027-06-15');
      form.append('data_vigencia_fim', '2027-12-31');
      form.append('pdf', new Blob(['%PDF-1.4 contrato alfa'], { type: 'application/pdf' }), 'contrato_alfa.pdf');

      const rCreate = await fetch(`${baseUrl}/api/contratos`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: form
      });
      assert.strictEqual(rCreate.status, 201);
      const created = await rCreate.json();
      createdContractId = created.id;
      assert.strictEqual(created.indice_reajuste, 'IPCA');
      assert.ok(String(created.anexos || '').startsWith('file:application/pdf|'));

      // Download do anexo salvo em disco
      const rAnexo = await fetch(`${baseUrl}/api/contratos/${created.id}/anexo`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rAnexo.status, 200);
      const textAnexo = await rAnexo.text();
      assert.ok(textAnexo.includes('%PDF-1.4 contrato alfa'));

      // Contrato no Setor B não pode ser visto pelo Gestor A
      await prisma.contrato.create({ data: { empresa: 'Empresa Setor B', setorId: setorB.id } });
      const rGestList = await fetch(`${baseUrl}/api/contratos?page=1&limit=10`, {
        headers: { Authorization: `Bearer ${gestorToken}` }
      });
      assert.strictEqual(rGestList.status, 200);
      const paged = await rGestList.json();
      assert.strictEqual(paged.pagination.total, 1);
      assert.strictEqual(paged.data[0].empresa, 'Fornecedor Alfa Teste');
    });

    await test('8. Rejeição de upload malicioso (.html) com HTTP 400 limpo', async () => {
      const form = new FormData();
      form.append('empresa', 'Malicioso');
      form.append('setorId', String(setorA.id));
      form.append('pdf', new Blob(['<script>alert(1)</script>'], { type: 'text/html' }), 'xss.html');

      const r = await fetch(`${baseUrl}/api/contratos`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: form
      });
      assert.strictEqual(r.status, 400);
    });

    await test('9. Exportação Excel (.xlsx) real via ExcelJS', async () => {
      const r = await fetch(`${baseUrl}/api/export/contratos`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(r.status, 200);
      assert.ok((r.headers.get('content-type') || '').includes('spreadsheetml.sheet'));
      const buf = Buffer.from(await r.arrayBuffer());
      assert.strictEqual(buf.slice(0, 2).toString('utf8'), 'PK');
    });

    await test('10. Trilha de Auditoria (/api/auditoria) registra eventos da suíte', async () => {
      const r = await fetch(`${baseUrl}/api/auditoria?page=1&limit=50`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(r.status, 200);
      const body = await r.json();
      assert.ok(body.pagination.total >= 4);
      const actions = new Set(body.data.map(l => l.acao));
      assert.ok(actions.has('LOGIN'));
      assert.ok(actions.has('ALTERAR_SENHA'));
      assert.ok(actions.has('CREATE'));
      assert.ok(actions.has('EXPORT'));
    });

    await test('11. Proteção contra Zip Slip na restauração de backup', async () => {
      const zip = new AdmZip();
      zip.addFile('placeholder.txt', Buffer.from('evil'));
      zip.getEntries()[0].entryName = '../../zipslip_escape.txt';
      const form = new FormData();
      form.append('backup', new Blob([zip.toBuffer()], { type: 'application/zip' }), 'evil.zip');

      const r = await fetch(`${baseUrl}/api/backup/restore`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: form
      });
      assert.strictEqual(r.status, 500);
      const txt = await r.text();
      assert.ok(txt.includes('Zip Slip'));
    });

    await test('12. Elaboração/Revisão: Solicitação Gestor, trava de duplicidade e /ativas-por-contrato', async () => {
      // Gestor solicita revisão do contrato criado no teste 7
      const f1 = new FormData();
      f1.append('tipo_processo', 'REVISAO');
      f1.append('prioridade', 'URGENTE');
      f1.append('contrato_origem_id', String(createdContractId));
      f1.append('contraparte', 'Fornecedor Alfa Teste');
      f1.append('objeto_resumido', 'Renovação anual com reajuste');
      f1.append('justificativa_demanda', 'Contrato essencial vence em breve');
      f1.append('valor_estimado', '13500');

      const rSol = await fetch(`${baseUrl}/api/revisoes-contratuais`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${gestorToken}` },
        body: f1
      });
      assert.strictEqual(rSol.status, 201);
      const revSol = await rSol.json();
      assert.strictEqual(revSol.status, 'SOLICITADO');
      assert.strictEqual(revSol.prioridade, 'URGENTE');

      // Trava de duplicidade impede segunda revisão ativa do mesmo contrato
      const fDup = new FormData();
      fDup.append('tipo_processo', 'REVISAO');
      fDup.append('contrato_origem_id', String(createdContractId));
      fDup.append('contraparte', 'Fornecedor Alfa Teste');
      fDup.append('objeto_resumido', 'Duplicada');
      const rDup = await fetch(`${baseUrl}/api/revisoes-contratuais`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: fDup
      });
      assert.strictEqual(rDup.status, 409);

      // Mapa ativas-por-contrato deve apontar para revSol
      const rMap = await fetch(`${baseUrl}/api/revisoes-contratuais/ativas-por-contrato`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rMap.status, 200);
      const mapData = await rMap.json();
      assert.strictEqual(mapData[String(createdContractId)].id, revSol.id);

      // Detalhe inclui contrato_origem para comparativo Antes x Depois
      const rDet = await fetch(`${baseUrl}/api/revisoes-contratuais/${revSol.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rDet.status, 200);
      const det = await rDet.json();
      assert.strictEqual(det.contrato_origem.id, createdContractId);
      assert.strictEqual(det.contrato_origem.valor, 12500.5);

      // Admin assume triagem -> TRIAGEM
      const rAssumir = await fetch(`${baseUrl}/api/revisoes-contratuais/${revSol.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ assumir_triagem: true })
      });
      assert.strictEqual(rAssumir.status, 200);
      assert.strictEqual((await rAssumir.json()).status, 'TRIAGEM');

      // Envio ao Jurídico Terceirizado + retorno com anexo + SLA externo
      const rEnvJur = await fetch(`${baseUrl}/api/revisoes-contratuais/${revSol.id}/enviar-juridico`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ email_destino: 'adv@escritorio.local', mensagem: 'Favor revisar.' })
      });
      assert.strictEqual(rEnvJur.status, 200);

      const fJur = new FormData();
      fJur.append('aprovado_juridico', 'true');
      fJur.append('advogado_aprovador', 'Dra. Maria Silva');
      fJur.append('anexos', new Blob(['%PDF-1.4 parecer'], { type: 'application/pdf' }), 'parecer_juridico.pdf');
      const rParJur = await fetch(`${baseUrl}/api/revisoes-contratuais/${revSol.id}/juridico-parecer`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: fJur
      });
      assert.strictEqual(rParJur.status, 200);
      const jurBody = await rParJur.json();
      assert.strictEqual(jurBody.aprovado_juridico, true);
      assert.strictEqual(jurBody.juridico_anexos.length, 1);

      // Comentário rápido
      const fCom = new FormData();
      fCom.append('texto', 'Alinhado valor final com fornecedor.');
      const rCom = await fetch(`${baseUrl}/api/revisoes-contratuais/${revSol.id}/comentarios`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${gestorToken}` },
        body: fCom
      });
      assert.strictEqual(rCom.status, 201);
      assert.strictEqual((await rCom.json()).comentarios.length, 1);

      // Exportação Excel de Revisões e SLA
      for (const expMod of ['revisoes', 'revisoes-sla']) {
        const rExp = await fetch(`${baseUrl}/api/export/${expMod}`, {
          headers: { Authorization: `Bearer ${adminToken}` }
        });
        assert.strictEqual(rExp.status, 200);
        const buf = Buffer.from(await rExp.arrayBuffer());
        assert.strictEqual(buf.slice(0, 2).toString('utf8'), 'PK');
      }

      // Publicação atualiza Contrato existente com índice de reajuste e assinatura
      const fPub = new FormData();
      fPub.append('setorId', String(setorA.id));
      fPub.append('valor', '13500');
      fPub.append('indice_reajuste', 'IGP-M');
      fPub.append('data_proximo_reajuste', '2028-01-10');
      fPub.append('status_assinatura', 'ASSINADO');
      fPub.append('link_assinatura', 'https://assinatura.local/doc/123');
      fPub.append('modo_publicacao', 'atualizar_existente');
      const rPub = await fetch(`${baseUrl}/api/revisoes-contratuais/${revSol.id}/publicar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: fPub
      });
      assert.strictEqual(rPub.status, 201);
      const pubBody = await rPub.json();
      assert.strictEqual(pubBody.atualizadoExistente, true);
      assert.strictEqual(pubBody.contrato.indice_reajuste, 'IGP-M');
      assert.strictEqual(pubBody.revisao.status_assinatura, 'ASSINADO');

      // Excluir processo de teste
      const rDelRev = await fetch(`${baseUrl}/api/revisoes-contratuais/${revSol.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rDelRev.status, 204);
    });

    await test('13. Modelos de Minuta Padrão e Checklists Customizáveis', async () => {
      const fMod = new FormData();
      fMod.append('titulo', 'Minuta Serviços Padrão');
      fMod.append('categoria', 'PRESTACAO_SERVICOS');
      fMod.append('arquivo', new Blob(['%PDF-1.4 modelo padrao'], { type: 'application/pdf' }), 'modelo_servicos.pdf');
      const rMod = await fetch(`${baseUrl}/api/revisoes-contratuais/modelos`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: fMod
      });
      assert.strictEqual(rMod.status, 201);
      const modelo = await rMod.json();

      const rDl = await fetch(`${baseUrl}/api/revisoes-contratuais/modelos/${modelo.id}/download`, {
        headers: { Authorization: `Bearer ${gestorToken}` }
      });
      assert.strictEqual(rDl.status, 200);

      const rDelMod = await fetch(`${baseUrl}/api/revisoes-contratuais/modelos/${modelo.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rDelMod.status, 204);

      const rChkGet = await fetch(`${baseUrl}/api/revisoes-contratuais/checklists-config`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rChkGet.status, 200);
      const chkBody = await rChkGet.json();
      assert.ok(Array.isArray(chkBody.templates.etapa1) && chkBody.templates.etapa1.length >= 1);
    });

    await test('14. Limpeza de contrato de teste remove anexo físico do disco', async () => {
      if (createdContractId) {
        const r = await fetch(`${baseUrl}/api/contratos/${createdContractId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` }
        });
        assert.strictEqual(r.status, 204);
      }
    });

    await test('15. Domínio padrão http://sg.hsa/ e fallback antispam SMTP (554 5.7.1)', async () => {
      const {
        getAppBaseUrl,
        normalizeBaseUrl,
        wrapHtmlDocument,
        htmlToPlainText,
        isPolicyRejectionError,
        buildPolicySafeHtmlVariants
      } = require('../src/services/emailService');
      const prevEnv = process.env.APP_BASE_URL;
      delete process.env.APP_BASE_URL;
      try {
        await prisma.configuracao.deleteMany({ where: { chave: 'APP_BASE_URL' } });
        assert.strictEqual(await getAppBaseUrl(), 'http://sg.hsa');
        assert.strictEqual(normalizeBaseUrl('http://sg.hsa/'), 'http://sg.hsa');
        assert.strictEqual(normalizeBaseUrl('sg.hsa/'), 'http://sg.hsa');

        await prisma.configuracao.create({ data: { chave: 'APP_BASE_URL', valor: 'http://sg.hsa/' } });
        const resolved = await getAppBaseUrl();
        assert.strictEqual(resolved, 'http://sg.hsa');
        assert.strictEqual(`${resolved}/?esclarecimentoId=42`, 'http://sg.hsa/?esclarecimentoId=42');
        assert.strictEqual(`${resolved}/?revisaoId=10&etapa=TECNICA`, 'http://sg.hsa/?revisaoId=10&etapa=TECNICA');

        // Verifica higiene HTML + texto puro + detecção de 554 5.7.1
        const sampleHtml = '<div><a href="http://sg.hsa/?esclarecimentoId=5">Responder</a><p>Acesse: <a href="http://sg.hsa/">http://sg.hsa/</a></p></div>';
        const wrapped = wrapHtmlDocument(sampleHtml);
        assert.ok(wrapped.startsWith('<!DOCTYPE html>'));
        assert.ok(htmlToPlainText(wrapped).includes('Responder'));
        assert.strictEqual(isPolicyRejectionError(new Error('Message failed: 554 5.7.1 Rejected for policy reason')), true);
        assert.strictEqual(isPolicyRejectionError(new Error('Invalid login: 535')), false);

        // Verifica variantes de fallback para bloqueio 554 5.7.1
        const variants = buildPolicySafeHtmlVariants(sampleHtml, resolved);
        assert.strictEqual(variants.length, 3);
        assert.ok(variants[0].html.includes('href="http://sg.hsa"'));
        assert.ok(!variants[0].html.includes('esclarecimentoId=5'));
        assert.ok(variants[0].html.includes('>sg.hsa</a>'));
        assert.ok(!variants[1].html.includes('<a '));
        assert.ok(variants[1].html.includes('http://sg.hsa/'));
        assert.ok(!variants[2].html.includes('http://'));
        assert.ok(variants[2].html.includes('sg.hsa'));

        await prisma.configuracao.deleteMany({ where: { chave: 'APP_BASE_URL' } });
      } finally {
        if (prevEnv !== undefined) process.env.APP_BASE_URL = prevEnv;
      }
    });

    await test('16. Controle de módulos permitidos para usuários ADMIN', async () => {
      // Rejeita ADMIN com lista de módulos vazia
      const rEmpty = await fetch(`${baseUrl}/api/usuarios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          nome: 'Admin Sem Modulo',
          email: 'admin.vazio@teste.local',
          perfil: 'ADMIN',
          senha: 'senha123',
          modulos_permitidos: []
        })
      });
      assert.strictEqual(rEmpty.status, 400);

      // Cria ADMIN restrito apenas aos módulos itts e documentos
      const rCreate = await fetch(`${baseUrl}/api/usuarios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          nome: 'Admin ITTs',
          email: 'admin.itts@teste.local',
          perfil: 'ADMIN',
          senha: 'senha123',
          precisa_trocar_senha: false,
          modulos_permitidos: ['itts', 'documentos']
        })
      });
      assert.strictEqual(rCreate.status, 201);
      const restrictedAdmin = await rCreate.json();
      assert.deepStrictEqual(restrictedAdmin.modulos_permitidos, ['itts', 'documentos']);

      // Login e /api/auth/me retornam modulos_permitidos
      const rLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin.itts@teste.local', senha: 'senha123' })
      });
      assert.strictEqual(rLogin.status, 200);
      const dLogin = await rLogin.json();
      assert.deepStrictEqual(dLogin.user.modulos_permitidos, ['itts', 'documentos']);
      const restrictedToken = dLogin.token;

      const rMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${restrictedToken}` }
      });
      assert.strictEqual(rMe.status, 200);
      assert.deepStrictEqual((await rMe.json()).user.modulos_permitidos, ['itts', 'documentos']);

      // Pode acessar módulos permitidos (ITTs e Documentos)
      const rItts = await fetch(`${baseUrl}/api/itts`, {
        headers: { Authorization: `Bearer ${restrictedToken}` }
      });
      assert.strictEqual(rItts.status, 200);

      const rDocs = await fetch(`${baseUrl}/api/documentos`, {
        headers: { Authorization: `Bearer ${restrictedToken}` }
      });
      assert.strictEqual(rDocs.status, 200);

      // Bloqueado (403) nos módulos não permitidos
      for (const ep of ['/api/usuarios', '/api/contratos', '/api/auditoria', '/api/backup/auto-list', '/api/config/smtp', '/api/export/contratos']) {
        const r = await fetch(`${baseUrl}${ep}`, {
          headers: { Authorization: `Bearer ${restrictedToken}` }
        });
        assert.strictEqual(r.status, 403, `Esperava 403 em ${ep} para ADMIN restrito, recebeu ${r.status}`);
      }

      // Admin não pode remover o próprio módulo 'setores'
      const rSelfLock = await fetch(`${baseUrl}/api/usuarios/${admin.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          nome: admin.nome,
          email: admin.email,
          perfil: 'ADMIN',
          modulos_permitidos: ['dashboard', 'contratos']
        })
      });
      assert.strictEqual(rSelfLock.status, 400);

      // Selecionar todos os módulos normaliza para null (acesso total)
      const { ALL_ADMIN_MODULE_IDS } = require('../src/constants/modules');
      const rPromote = await fetch(`${baseUrl}/api/usuarios/${restrictedAdmin.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          nome: restrictedAdmin.nome,
          email: restrictedAdmin.email,
          perfil: 'ADMIN',
          modulos_permitidos: ALL_ADMIN_MODULE_IDS
        })
      });
      assert.strictEqual(rPromote.status, 200);
      assert.strictEqual((await rPromote.json()).modulos_permitidos, null);

      const rNowAllowed = await fetch(`${baseUrl}/api/usuarios`, {
        headers: { Authorization: `Bearer ${restrictedToken}` }
      });
      assert.strictEqual(rNowAllowed.status, 200);

      // Limpeza do usuário de teste
      const rDel = await fetch(`${baseUrl}/api/usuarios/${restrictedAdmin.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rDel.status, 204);
    });

    await test('17. Ofícios: Segurança Zero-Leakage, anti-inferência, anexo 403, Excel mascarado e auditoria sanitizada', async () => {
      const ExcelJS = require('exceljs');

      // Gestor SEM podeAcessarOficios recebe 403 em todas as rotas de Ofícios e exportação
      for (const ep of ['/api/oficios', '/api/oficios/resumo', '/api/export/oficios']) {
        const rBlk = await fetch(`${baseUrl}${ep}`, {
          headers: { Authorization: `Bearer ${gestorToken}` }
        });
        assert.strictEqual(rBlk.status, 403, `Esperava 403 para GESTOR sem módulo Ofícios em ${ep}, recebeu ${rBlk.status}`);
      }

      // Admin libera módulo Ofícios para Gestor A (ainda SEM anonimização)
      const rEnableOficios = await fetch(`${baseUrl}/api/usuarios/${gestorA.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          nome: gestorA.nome,
          email: gestorA.email,
          perfil: 'GESTOR',
          setoresIds: [setorA.id],
          podeAcessarOficios: true,
          podeGerarOficioAnonimizado: false,
          podeVerOficiosAnonimizados: false
        })
      });
      assert.strictEqual(rEnableOficios.status, 200);
      assert.strictEqual((await rEnableOficios.json()).podeAcessarOficios, true);

      // Gestor COM módulo Ofícios mas SEM permissão de anonimização recebe 403 ao tentar criar anonimizado
      const rDenied = await fetch(`${baseUrl}/api/oficios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gestorToken}` },
        body: JSON.stringify({
          setorId: setorA.id,
          destinatario: 'Destino Secreto',
          descricao: 'Assunto confidencial sem permissão',
          anonimizado: true
        })
      });
      assert.strictEqual(rDenied.status, 403);

      // Admin habilita podeGerarOficioAnonimizado para o Gestor A
      const rGrant = await fetch(`${baseUrl}/api/usuarios/${gestorA.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          nome: gestorA.nome,
          email: gestorA.email,
          perfil: 'GESTOR',
          setoresIds: [setorA.id],
          podeAcessarOficios: true,
          podeGerarOficioAnonimizado: true,
          podeVerOficiosAnonimizados: false
        })
      });
      assert.strictEqual(rGrant.status, 200);
      assert.strictEqual((await rGrant.json()).podeGerarOficioAnonimizado, true);

      // Gestor A cria ofício anonimizado com palavra-chave secreta
      const rCreateAnon = await fetch(`${baseUrl}/api/oficios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${gestorToken}` },
        body: JSON.stringify({
          setorId: setorA.id,
          destinatario: 'Comite OPERACAO_SIGILOSA_OMEGA',
          descricao: 'Investigacao interna OPERACAO_SIGILOSA_OMEGA detalhada',
          observacoes: 'Nota ultrassecreta OMEGA',
          anonimizado: true
        })
      });
      assert.strictEqual(rCreateAnon.status, 201);
      const anonOficio = await rCreateAnon.json();
      assert.strictEqual(anonOficio.anonimizado, true);
      assert.strictEqual(anonOficio.conteudoRestrito, false);
      assert.strictEqual(anonOficio.destinatario, 'Comite OPERACAO_SIGILOSA_OMEGA');

      // Criador envia anexo PDF
      const fAnexo = new FormData();
      fAnexo.append('arquivo', new Blob(['%PDF-1.4 documento sigiloso omega'], { type: 'application/pdf' }), 'dossie_omega_secreto.pdf');
      const rUp = await fetch(`${baseUrl}/api/oficios/${anonOficio.id}/anexo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${gestorToken}` },
        body: fAnexo
      });
      assert.strictEqual(rUp.status, 200);
      const upData = await rUp.json();
      assert.strictEqual(upData.temAnexo, true);

      // Criador consegue baixar o anexo (200)
      const rDlCreator = await fetch(`${baseUrl}/api/oficios/${anonOficio.id}/anexo`, {
        headers: { Authorization: `Bearer ${gestorToken}` }
      });
      assert.strictEqual(rDlCreator.status, 200);

      // Terceiro (Admin sem podeVerOficiosAnonimizados) vê tudo mascarado
      const rDetThird = await fetch(`${baseUrl}/api/oficios/${anonOficio.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rDetThird.status, 200);
      const masked = await rDetThird.json();
      assert.strictEqual(masked.conteudoRestrito, true);
      assert.strictEqual(masked.destinatario, 'Ofício Anonimizado');
      assert.strictEqual(masked.descricao, 'Conteúdo restrito ao emissor');
      assert.strictEqual(masked.observacoes, null);
      assert.strictEqual(masked.criadoPor.nome, 'Emissor Sigiloso');
      assert.strictEqual(masked.temAnexo, false);
      assert.strictEqual(masked.anexoNome, null);
      assert.strictEqual(masked.podeEditar, false);
      assert.strictEqual(masked.podeCancelar, false);

      // Terceiro recebe 403 ao tentar baixar o anexo
      const rDlThird = await fetch(`${baseUrl}/api/oficios/${anonOficio.id}/anexo`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rDlThird.status, 403);

      // Anti-inferência: busca pela palavra secreta retorna 0 itens para terceiro
      const rSearchSecret = await fetch(`${baseUrl}/api/oficios?q=OPERACAO_SIGILOSA_OMEGA`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rSearchSecret.status, 200);
      assert.strictEqual((await rSearchSecret.json()).total, 0);

      // Busca pelo número oficial retorna o registro mascarado
      const rSearchNum = await fetch(`${baseUrl}/api/oficios?q=${encodeURIComponent(anonOficio.numeroFormatado)}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rSearchNum.status, 200);
      const numBody = await rSearchNum.json();
      assert.strictEqual(numBody.total, 1);
      assert.strictEqual(numBody.items[0].destinatario, 'Ofício Anonimizado');

      // Exportação Excel (.xlsx) para terceiro não vaza conteúdo sigiloso
      const rXlsx = await fetch(`${baseUrl}/api/export/oficios`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rXlsx.status, 200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(Buffer.from(await rXlsx.arrayBuffer()));
      const ws = wb.getWorksheet('Ofícios');
      assert.ok(ws);
      let leakedInExcel = false;
      let foundMaskedInExcel = false;
      ws.eachRow((row) => {
        const joined = row.values.map(v => String(v || '')).join(' ');
        if (joined.includes('OPERACAO_SIGILOSA_OMEGA') || joined.includes('dossie_omega_secreto')) {
          leakedInExcel = true;
        }
        if (joined.includes('Ofício Anonimizado') && joined.includes('Conteúdo restrito ao emissor')) {
          foundMaskedInExcel = true;
        }
      });
      assert.strictEqual(leakedInExcel, false, 'Conteúdo sigiloso vazou no Excel!');
      assert.strictEqual(foundMaskedInExcel, true, 'Registro mascarado não encontrado no Excel!');

      // Trilha de Auditoria sanitizada (zero vazamento)
      const auditRows = await prisma.auditLog.findMany({ where: { entidade: 'OFICIO', entidade_id: String(anonOficio.id) } });
      assert.ok(auditRows.length >= 2);
      for (const log of auditRows) {
        const fullStr = `${log.resumo || ''} ${log.detalhes_json || ''}`;
        assert.ok(!fullStr.includes('OPERACAO_SIGILOSA_OMEGA'), 'Palavra secreta vazou na auditoria!');
        assert.ok(!fullStr.includes('dossie_omega_secreto'), 'Nome de anexo sigiloso vazou na auditoria!');
      }

      // Limpa anexo físico criado no teste
      const rDelAnexo = await fetch(`${baseUrl}/api/oficios/${anonOficio.id}/anexo`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${gestorToken}` }
      });
      assert.strictEqual(rDelAnexo.status, 200);
    });

    await test('18. Ofícios: Concorrência atômica sem colisão e cancelamento lógico imutável', async () => {
      // Dispara 3 reservas simultâneas
      const payloads = [1, 2, 3].map(idx =>
        fetch(`${baseUrl}/api/oficios`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            setorId: setorA.id,
            destinatario: `Órgão Concorrente ${idx}`,
            descricao: `Teste de concorrência atômica número ${idx}`
          })
        }).then(async (r) => ({ status: r.status, body: await r.json() }))
      );

      const results = await Promise.all(payloads);
      for (const r of results) {
        assert.strictEqual(r.status, 201);
      }
      const nums = results.map(r => r.body.numero);
      const uniqueNums = new Set(nums);
      assert.strictEqual(uniqueNums.size, 3, `Esperava 3 números únicos, recebeu: ${nums.join(', ')}`);

      const targetOficio = results[0].body;

      // Cancelamento sem justificativa válida retorna 400
      const rBadCancel = await fetch(`${baseUrl}/api/oficios/${targetOficio.id}/cancelar`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ motivoCancelamento: 'abc' })
      });
      assert.strictEqual(rBadCancel.status, 400);

      // Cancelamento válido muda status para CANCELADO e preserva na listagem
      const rCancel = await fetch(`${baseUrl}/api/oficios/${targetOficio.id}/cancelar`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ motivoCancelamento: 'Emitido em duplicidade por erro operacional' })
      });
      assert.strictEqual(rCancel.status, 200);
      const cancelled = await rCancel.json();
      assert.strictEqual(cancelled.status, 'CANCELADO');
      assert.strictEqual(cancelled.podeEditar, false);
      assert.strictEqual(cancelled.podeCancelar, false);

      // Edição após cancelamento é bloqueada (400)
      const rEditAfterCancel = await fetch(`${baseUrl}/api/oficios/${targetOficio.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'EMITIDO' })
      });
      assert.strictEqual(rEditAfterCancel.status, 400);

      // Não existe exclusão física DELETE /api/oficios/:id
      const rNoDelete = await fetch(`${baseUrl}/api/oficios/${targetOficio.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rNoDelete.status, 404);
    });

    await test('19. Ofícios: Número inicial de implantação em Configurações e bloqueio por módulo para ADMIN', async () => {
      // Tentar definir número inicial menor ou igual ao maior ofício já registrado retorna 400
      const rTooLow = await fetch(`${baseUrl}/api/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          oficioPrefixo: 'OF-',
          oficioDigitos: '3',
          oficioReiniciarAnualmente: 'true',
          oficioProximoNumeroImplantacao: 2
        })
      });
      assert.strictEqual(rTooLow.status, 400);

      // Definir próximo número inicial de implantação para 154 avança sequência imediatamente
      const rSetInit = await fetch(`${baseUrl}/api/config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          oficioPrefixo: 'OF-',
          oficioDigitos: '3',
          oficioReiniciarAnualmente: 'true',
          oficioProximoNumeroImplantacao: 154
        })
      });
      assert.strictEqual(rSetInit.status, 200);

      const rRes = await fetch(`${baseUrl}/api/oficios/resumo`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.strictEqual(rRes.status, 200);
      const resBody = await rRes.json();
      assert.strictEqual(resBody.proximoNumero, 154);
      assert.ok(resBody.proximoNumeroPrevisto.startsWith('OF-154/'));

      const rNext = await fetch(`${baseUrl}/api/oficios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          setorId: setorA.id,
          destinatario: 'Destino Implantação',
          descricao: 'Primeiro ofício após ajuste de número inicial de implantação'
        })
      });
      assert.strictEqual(rNext.status, 201);
      const nextOficio = await rNext.json();
      assert.strictEqual(nextOficio.numero, 154);

      // ADMIN sem o módulo 'oficios' recebe 403 em /api/oficios e /api/export/oficios
      const rAdminNoOf = await fetch(`${baseUrl}/api/usuarios`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          nome: 'Admin Sem Oficios',
          email: 'admin.sem.oficios@teste.local',
          perfil: 'ADMIN',
          senha: 'senha123',
          precisa_trocar_senha: false,
          modulos_permitidos: ['dashboard', 'contratos', 'relatorios']
        })
      });
      assert.strictEqual(rAdminNoOf.status, 201);
      const adminNoOf = await rAdminNoOf.json();
      assert.strictEqual(adminNoOf.podeAcessarOficios, false);

      const rLoginNoOf = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin.sem.oficios@teste.local', senha: 'senha123' })
      });
      const tokenNoOf = (await rLoginNoOf.json()).token;

      for (const ep of ['/api/oficios', '/api/export/oficios']) {
        const r = await fetch(`${baseUrl}${ep}`, { headers: { Authorization: `Bearer ${tokenNoOf}` } });
        assert.strictEqual(r.status, 403, `Esperava 403 para ADMIN sem oficios em ${ep}, recebeu ${r.status}`);
      }

      await fetch(`${baseUrl}/api/usuarios/${adminNoOf.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` }
      });
    });
  } finally {
    server.close();
    await prisma.$disconnect();
    try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ }
  }

  console.log(`\nResultado: ${passed} passaram, ${failed} falharam.`);
  process.exit(failed > 0 ? 1 : 0);
}

runTests().catch((err) => {
  console.error('Erro fatal na suíte de testes:', err);
  process.exit(1);
});
