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

        <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: '16px', color: 'var(--text-main)' }}>5. Fila de E-mails</h3>
        <p>
          A aba <b>Fila de E-mails</b> funciona como um log de auditoria unificado. Lá você pode verificar todos os e-mails disparados (Contratos, ITTs, Documentos e Esclarecimentos), quando foram enviados, para quem foram e se houve algum erro de servidor no momento do envio.
        </p>

        <h3 style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: '16px', color: 'var(--text-main)' }}>6. Configurações e Backup</h3>
        <p>
          Na aba <b>Configurações</b> (visível apenas para ADMIN), você pode:<br/>
          - Customizar o servidor de e-mail (SMTP) responsável pelos disparos.<br/>
          - Modificar os textos e variáveis usadas nos e-mails de alerta.<br/>
          - Fazer o <b>Download do Backup Completo</b>: Baixa todos os PDFs e o banco de dados em um arquivo .zip.<br/>
          - Restaurar Backup: Permite subir um backup gerado anteriormente para recuperar dados perdidos.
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
