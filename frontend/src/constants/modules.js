export const ADMIN_MODULES = [
  { id: 'dashboard', label: 'Dashboard', description: 'Painel de indicadores e visão geral' },
  { id: 'calendario', label: 'Calendário', description: 'Vencimentos e agenda de reajustes' },
  { id: 'contratos', label: 'Contratos', description: 'Cadastro, edição e aditivos de contratos' },
  { id: 'revisao_contratual', label: 'Elaboração e Revisão Contratual', description: 'Fluxo de minutas, pareceres e publicação' },
  { id: 'itts', label: 'Instruções (ITT)', description: 'Instruções Técnicas de Trabalho' },
  { id: 'documentos', label: 'CNDs & Documentos', description: 'Certidões, alvarás e documentos' },
  { id: 'oficios', label: 'Ofícios', description: 'Numeração centralizada e controle de ofícios' },
  { id: 'relatorios', label: 'Relatórios', description: 'Relatórios e exportação em Excel' },
  { id: 'esclarecimentos', label: 'Esclarecimentos', description: 'Solicitações e aprovação de esclarecimentos' },
  { id: 'setores', label: 'Setores & Usuários', description: 'Gestão de setores e permissões de usuários' },
  { id: 'configuracoes', label: 'Configurações', description: 'SMTP, alertas, backups, auditoria e checklists' },
  { id: 'sobre_sistema', label: 'Sobre o Sistema', description: 'Manual do usuário e versionamento' }
];

export const ALL_ADMIN_MODULE_IDS = ADMIN_MODULES.map(m => m.id);
export const ADMIN_MODULE_LABEL_MAP = Object.fromEntries(ADMIN_MODULES.map(m => [m.id, m.label]));

const GESTOR_MODULES = new Set([
  'dashboard',
  'calendario',
  'contratos',
  'revisao_contratual',
  'itts',
  'documentos',
  'oficios',
  'relatorios',
  'esclarecimentos',
  'sobre_sistema'
]);

const LEITURA_MODULES = new Set([
  'dashboard',
  'calendario',
  'contratos',
  'revisao_contratual',
  'itts',
  'documentos',
  'oficios',
  'relatorios',
  'sobre_sistema'
]);

export function hasModuleAccess(user, moduleId) {
  if (!user || !moduleId) return false;
  if (user.perfil === 'ADMIN') {
    if (user.modulos_permitidos === null || user.modulos_permitidos === undefined) {
      return true;
    }
    if (Array.isArray(user.modulos_permitidos)) {
      return user.modulos_permitidos.includes(moduleId);
    }
    return true;
  }
  if (user.perfil === 'GESTOR') {
    if (moduleId === 'oficios') {
      return Boolean(user.podeAcessarOficios);
    }
    return GESTOR_MODULES.has(moduleId);
  }
  if (user.perfil === 'LEITURA') {
    return LEITURA_MODULES.has(moduleId);
  }
  return false;
}

export function getFirstAllowedTab(user) {
  for (const mod of ADMIN_MODULES) {
    if (hasModuleAccess(user, mod.id)) {
      return mod.id;
    }
  }
  return 'sobre_sistema';
}
