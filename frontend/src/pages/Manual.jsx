import React from 'react';
import { BookOpen } from 'lucide-react';

const Manual = () => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <header>
        <h1 style={{ fontSize: '1.8rem', fontWeight: 600 }}>Manual do Sistema</h1>
        <p style={{ color: 'var(--text-muted)', marginTop: '8px' }}>
          Guia de uso e boas práticas para administradores.
        </p>
      </header>

      <section className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '16px', lineHeight: '1.6' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--primary)', marginBottom: '8px' }}>
          <BookOpen size={24} />
          <h2 style={{ fontSize: '1.4rem', fontWeight: 600 }}>Bem-vindo ao Gerenciador</h2>
        </div>
        
        <p>Este sistema foi desenvolvido para gerenciar Contratos, Instruções Técnicas de Trabalho (ITTs) e Documentos (CNDs) de forma automatizada. Ele monitora prazos e envia alertas de vencimento por e-mail para os responsáveis.</p>

        <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: '16px', color: 'var(--text-main)' }}>1. Setores e Usuários</h3>
        <p>
          Antes de cadastrar contratos, certifique-se de configurar a estrutura da empresa na aba <b>Setores & Usuários</b>.<br/>
          - <b>Setores:</b> Você pode cadastrar os setores e definir "E-mails extras p/ cobrança" (e-mails que receberão alertas daquele setor mesmo sem estarem vinculados a uma conta).<br/>
          - <b>Usuários:</b> Crie contas de acesso (ADMIN, GESTOR ou LEITURA) e vincule os usuários a um ou mais setores. O Gestor só enxerga os itens do setor dele.
        </p>

        <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: '16px', color: 'var(--text-main)' }}>2. Contratos, ITTs e Documentos</h3>
        <p>
          As abas de gerenciamento funcionam de forma semelhante. Você pode adicionar um novo item e vincular um arquivo em PDF.<br/>
          - <b>Aditivos e Atualizações:</b> Contratos e Documentos suportam aditivos/renovações com histórico. Já nas <b>ITTs</b>, não há versionamento: ao editar e enviar um novo arquivo, a versão anterior é substituída e apenas a última versão enviada fica salva.<br/>
          - <b>Download:</b> Clique no ícone de documento azul na tabela para baixar ou visualizar o PDF da última versão. Se não houver arquivo, o botão não será exibido.<br/>
          - <b>Alerta Manual:</b> O ícone de carta amarela dispara um e-mail de alerta na hora para o setor responsável, informando o vencimento.
        </p>

        <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: '16px', color: 'var(--text-main)' }}>3. Alertas Automáticos</h3>
        <p>
          O sistema conta com um "robô" que roda todos os dias automaticamente no horário configurado.<br/>
          - <b>Contratos e CNDs/Documentos:</b> Verifica o prazo definido no campo "Dias p/ Alerta". Dentro do prazo, altera o status para "A VENCER" e dispara alertas diários aos destinatários configurados; após o vencimento, altera para "VENCIDO" e mantém lembretes diários até regularização.<br/>
          - <b>Instruções Técnicas (ITTs):</b> Envia notificações aos <b>90 e 60 dias</b> antes da revisão/vencimento. A partir de <b>30 dias antes do vencimento</b> (inclusive após vencida), a cobrança passa a ser enviada <b>diariamente</b> de forma contínua até que a situação seja regularizada.<br/>
          - <b>Pedidos de Esclarecimento:</b> Enquanto houver esclarecimento aberto com o Gestor, o sistema envia cobranças diárias automáticas com link direto para resposta.
        </p>

        <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: '16px', color: 'var(--text-main)' }}>4. Pedido de Esclarecimento, Aprovação/Reprovação e Relatórios</h3>
        <p>
          Disponível nos módulos de <b>Contratos</b>, <b>Instruções (ITT)</b> e <b>CNDs & Documentos</b>:<br/>
          - <b>Abertura (ADMIN):</b> Clique no ícone de pedido de esclarecimento na tabela ou altere o status do item para <b>Em Esclarecimento</b>. Informe a descrição obrigatória e anexe documentos ou cole prints diretamente com <b>Ctrl+V</b>. O status anterior fica salvo para restauração automática e o primeiro e-mail é disparado na hora.<br/>
          - <b>Pop-up Persistente e Resposta (GESTOR):</b> Enquanto houver pendências vinculadas ao Gestor, um card fixo no canto inferior direito permanece visível em todas as telas (pode ser minimizado, mas nunca fechado definitivamente até responder). O Gestor pode <b>Salvar Resposta Parcial</b> (mantendo aberto e com cobranças) ou <b>Enviar Resposta para Aprovação</b> (pausa as cobranças e retira do pop-up até avaliação).<br/>
          - <b>Avaliação (ADMIN):</b> Itens respondidos ficam em <b>Aguardando Aprovação</b> (com contador no menu <b>Esclarecimentos</b>). Ao <b>Aprovar</b>, o sistema restaura o status anterior, encerra definitivamente as cobranças e avisa o Gestor por e-mail e por notificação na tela. Ao <b>Reprovar</b>, o Admin registra uma nova descrição detalhada com anexos/prints, devolve o item como pendência ativa para o Gestor e retoma as cobranças diárias.<br/>
          - <b>Relatórios Gerenciais (Esclarecimentos):</b> Mensura todo o trâmite com filtros por período, módulo, setor e status, exibindo KPIs de quantidade, taxa de aprovação na 1ª tentativa, reprovações/rodadas, tempo médio de resposta do Gestor, tempo de análise do Admin, ciclo total, aging, volume de cobranças, gráficos, exportação em CSV e impressão.
        </p>

        <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: '16px', color: 'var(--text-main)' }}>5. Elaboração e Revisão Contratual (Pré-Assinatura e Publicação)</h3>
        <p>
          A aba <b>Elaboração e Revisão Contratual</b> conduz o fluxo colaborativo de elaboração de novos contratos ou revisão de contratos já cadastrados antes da assinatura e publicação (com visualização em <b>Lista</b> ou <b>Quadro Kanban</b> e classificação de <b>Prioridade</b>):<br/>
          - <b>Solicitação pelo Gestor & Atalho em Contratos:</b> Gestores podem clicar em <b>Solicitar Contrato / Revisão</b> (entrando em <b>Solicitado</b> para triagem do Setor de Contratos), e na aba <b>Contratos</b> há o botão direto <b>Iniciar Revisão</b> com badge ativo e trava contra revisões duplicadas.<br/>
          - <b>Etapa 1 — Triagem & Modelos de Minuta:</b> O Admin pode usar um <b>Modelo de Minuta Padrão</b> da biblioteca (anexado automaticamente como v1), validar o checklist customizável, comparar <b>Antes × Depois</b> (variação de valor em R$ e % nas revisões) e disparar para análise paralela.<br/>
          - <b>Etapas 2 e 3 — Análise Paralela & Comentários Rápidos:</b> <b>Área Técnica</b> e <b>Financeiro/Compras</b> emitem pareceres (<b>Aprovado</b>, <b>Aprovado com Ressalvas</b> ou <b>Reprovado</b>) com anexos/prints via <b>Ctrl+V</b>, e podem usar a aba <b>Comentários</b> para alinhamentos rápidos sem precisar reprovar a etapa.<br/>
          - <b>Etapa 4 — Jurídico Terceirizado, Assinatura e Publicação:</b> Encaminhe a última minuta diretamente por e-mail ao escritório jurídico terceirizado (com contagem de <b>SLA externo</b>), anexe o parecer/print do advogado, acompanhe o <b>Status e Link de Assinatura</b>, configure o <b>Índice/Data de Reajuste</b> e publique automaticamente na aba <b>Contratos</b>.<br/>
          - <b>SLA, Escalonamento, Dossiê e Excel:</b> O painel de <b>Indicadores & SLA por Área</b> mede Técnica, Financeiro e Jurídico Terceirizado, permite exportar em <b>Excel (.xlsx)</b>, gera <b>Dossiê/Ata imprimível completo</b> e escalona automaticamente com cópia ao Admin quando um prazo ultrapassar 3 dias de atraso.
        </p>

        <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: '16px', color: 'var(--text-main)' }}>6. Calendário Unificado, Reajustes e Projeção Financeira</h3>
        <p>
          - <b>Calendário Unificado:</b> A aba <b>Calendário</b> exibe em grade mensal todos os vencimentos de Contratos, Reajustes Contratuais, ITTs, CNDs/Documentos e Prazos de Elaboração/Revisão Contratual, com filtros por tipo e visualização diária.<br/>
          - <b>Reajustes e Projeção Financeira:</b> Ao cadastrar ou editar um contrato, informe o <b>Índice de Reajuste</b> (IPCA, IGP-M, INPC, Fixo) e a <b>Data do Próximo Reajuste</b> para receber alertas automáticos (30, 15, 7 e 0 dias antes) e acompanhar o card de próximos reajustes e a <b>Projeção Financeira de 12 Meses</b> no Dashboard (com filtro por setor).<br/>
          - <b>Filtros Combinados, Paginação e Excel (.xlsx):</b> Nas telas de Contratos, ITTs, Documentos e Relatórios, combine filtros por Status, Setor, Tipo e Busca, navegue por páginas e exporte planilhas formatadas em <b>Excel (.xlsx)</b>.
        </p>

        <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: '16px', color: 'var(--text-main)' }}>7. Autoatendimento de Senha, Auditoria, Backup Automático e Armazenamento</h3>
        <p>
          - <b>Alterar Senha:</b> Qualquer usuário autenticado pode alterar sua própria senha pelo botão <b>Alterar Senha</b> no menu lateral. Ao criar um usuário ou redefinir senha pelo Admin, é possível exigir a troca obrigatória no próximo acesso.<br/>
          - <b>Configurações, Fila de E-mails e Auditoria (ADMIN):</b> Dentro da aba <b>Configurações</b> estão reunidos o servidor SMTP, templates de e-mail, <b>Fila de E-mails</b>, <b>Trilha de Auditoria Geral</b> (com registro de logins, criações, edições, exclusões, backups e exportações) e <b>Backup Automático Agendado</b> com política de retenção.<br/>
          - <b>Armazenamento de Anexos em Disco:</b> Novos anexos são gravados diretamente no disco (<code>uploads/</code>), mantendo o banco SQLite leve. Em <b>Configurações → Armazenamento de Anexos</b>, o Administrador pode migrar com segurança os anexos Base64 legados para o disco e compactar o <code>dev.db</code>.
        </p>

        <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: '16px', color: 'var(--text-main)' }}>8. Numeração Centralizada de Ofícios e Anonimização (Sigilo)</h3>
        <p>
          O módulo <b>Ofícios</b> centraliza a geração atômica e sequencial de numeração oficial (ex.: <code>OF-001/2026</code>), evitando duplicidades e mantendo histórico auditável:<br/>
          - <b>Reserva de Numeração:</b> Ao reservar um número, informe o setor solicitante, o destinatário ("para onde será o ofício") e uma breve descrição. O número gerado é exibido em destaque com atalho para cópia rápida e envio de anexo (<code>PDF</code>, <code>DOC</code> ou <code>DOCX</code>).<br/>
          - <b>Emissão e Cancelamento Lógico:</b> O ofício nasce como <b>RESERVADO</b> e pode ser atualizado para <b>EMITIDO</b> com data de envio e protocolo externo. Por integridade sequencial, ofícios <b>nunca são excluídos fisicamente</b> — apenas cancelados logicamente mediante justificativa obrigatória.<br/>
          - <b>Ofícios Anonimizados (Sigilosos):</b> Usuários habilitados em <b>Setores & Usuários</b> podem gerar ofícios anonimizados. O número continua reservado na sequência oficial, mas destinatário, descrição, observações, emissor, anexo e detalhes da auditoria permanecem ocultos para terceiros em telas, buscas, downloads e exportações Excel.<br/>
          - <b>Parâmetros:</b> Em <b>Configurações → Numeração de Ofícios</b>, o Administrador pode personalizar prefixo, quantidade de dígitos, número inicial, reinício anual e ocultação do setor em ofícios sigilosos.
        </p>

      </section>

      <section className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderLeft: '4px solid var(--primary)', marginTop: '8px' }}>
        <h4 style={{ fontSize: '1.1rem', color: 'var(--text-main)', margin: 0, fontWeight: 600 }}>Sobre o Desenvolvedor</h4>
        <p style={{ margin: 0, color: 'var(--text-main)', fontSize: '1.05rem' }}><strong>João Paulo Ribeiro da Silveira</strong></p>
        <p style={{ margin: 0, color: 'var(--text-muted)' }}>Bacharel em Administração | Analista de Sistemas</p>
        <p style={{ margin: 0, color: 'var(--text-muted)' }}>Registro Técnico: CRT-MG 08683250660</p>
      </section>
    </div>
  );
};

export default Manual;
