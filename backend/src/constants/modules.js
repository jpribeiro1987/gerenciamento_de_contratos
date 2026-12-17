const ADMIN_MODULES = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'calendario', label: 'Calendário' },
  { id: 'contratos', label: 'Contratos' },
  { id: 'revisao_contratual', label: 'Elaboração e Revisão Contratual' },
  { id: 'itts', label: 'Instruções (ITT)' },
  { id: 'documentos', label: 'CNDs & Documentos' },
  { id: 'oficios', label: 'Ofícios' },
  { id: 'relatorios', label: 'Relatórios' },
  { id: 'esclarecimentos', label: 'Esclarecimentos' },
  { id: 'setores', label: 'Setores & Usuários' },
  { id: 'configuracoes', label: 'Configurações' },
  { id: 'sobre_sistema', label: 'Sobre o Sistema' }
];

const ALL_ADMIN_MODULE_IDS = ADMIN_MODULES.map(m => m.id);
const ADMIN_MODULE_ID_SET = new Set(ALL_ADMIN_MODULE_IDS);
const ADMIN_MODULE_LABEL_MAP = Object.fromEntries(ADMIN_MODULES.map(m => [m.id, m.label]));

/**
 * Converte o valor salvo no banco (JSON string ou null) para array de IDs válidos ou null (acesso total).
 */
function parseAllowedModules(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  const normalized = [...new Set(parsed.map(m => String(m || '').trim()).filter(m => ADMIN_MODULE_ID_SET.has(m)))];
  if (normalized.length === 0) return [];
  if (normalized.length === ALL_ADMIN_MODULE_IDS.length) return null;
  return normalized;
}

/**
 * Valida e serializa os módulos recebidos do frontend para persistência no SQLite.
 * Retorna { error } em caso de entrada inválida, ou { value: string | null, modules: string[] | null }.
 * - Para perfis diferentes de ADMIN, sempre retorna value: null.
 * - Quando todos os módulos estão selecionados (ou omitido), retorna value: null (acesso total).
 */
function normalizeModulesForPersistence(perfil, input) {
  if (perfil !== 'ADMIN') {
    return { value: null, modules: null };
  }
  if (input === null || input === undefined) {
    return { value: null, modules: null };
  }
  if (!Array.isArray(input)) {
    return { error: 'Lista de módulos permitidos inválida.' };
  }
  const normalized = [...new Set(input.map(m => String(m || '').trim()).filter(m => ADMIN_MODULE_ID_SET.has(m)))];
  if (normalized.length === 0) {
    return { error: 'Selecione pelo menos um módulo para o usuário Administrador.' };
  }
  if (normalized.length === ALL_ADMIN_MODULE_IDS.length) {
    return { value: null, modules: null };
  }
  return { value: JSON.stringify(normalized), modules: normalized };
}

/**
 * Verifica se um usuário ADMIN possui acesso a pelo menos um dos módulos informados.
 * Usuários não-ADMIN retornam true (controle de perfil é feito por requireRoles).
 * ADMIN com modulos_permitidos === null possui acesso total.
 */
function userHasAdminModule(user, ...moduleIds) {
  if (!user) return false;
  if (user.perfil !== 'ADMIN') return true;
  if (user.modulos_permitidos === null || user.modulos_permitidos === undefined) return true;
  if (!Array.isArray(user.modulos_permitidos)) return true;
  return moduleIds.some(id => user.modulos_permitidos.includes(id));
}

function userCanAccessOficios(user) {
  if (!user) return false;
  if (user.perfil === 'ADMIN') {
    return userHasAdminModule(user, 'oficios');
  }
  if (user.perfil === 'GESTOR') {
    return Boolean(user.podeAcessarOficios);
  }
  return true; // LEITURA mantém visualização global
}

function formatModulesSummary(modules) {
  if (modules === null || modules === undefined) return 'Todos os módulos';
  if (!Array.isArray(modules) || modules.length === 0) return 'Nenhum módulo';
  return modules.map(id => ADMIN_MODULE_LABEL_MAP[id] || id).join(', ');
}

module.exports = {
  ADMIN_MODULES,
  ALL_ADMIN_MODULE_IDS,
  ADMIN_MODULE_ID_SET,
  ADMIN_MODULE_LABEL_MAP,
  parseAllowedModules,
  normalizeModulesForPersistence,
  userHasAdminModule,
  userCanAccessOficios,
  formatModulesSummary
};
