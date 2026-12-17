# Guia de Instalação e Implantação Local (Ubuntu Server)

Este guia descreve os passos necessários para hospedar o **Sistema de Gestão de Contratos** em um servidor Linux (Ubuntu/Debian) utilizando o Docker.

## 1. Instalando as Dependências (Docker e Git)

Acesse o terminal do seu servidor Ubuntu (via SSH) e execute os comandos abaixo para garantir que o sistema está atualizado e instalar o Git, Docker e o Docker Compose.

**Passo 1.1: Atualizar pacotes e instalar o Git**
```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl
```

**Passo 1.2: Instalar o Docker**
```bash
curl -fsSL https://get.docker.com -o get-docker.sh
sudo sh get-docker.sh
```

**Passo 1.3: Adicionar seu usuário ao grupo do Docker (Opcional, mas recomendado)**
Para rodar comandos docker sem precisar digitar `sudo` toda vez:
```bash
sudo usermod -aG docker $USER
```
*(Após rodar esse comando, você precisará sair da sessão SSH e entrar novamente para ter efeito, ou rodar `newgrp docker`)*.

**Passo 1.4: Instalar o Docker Compose**
```bash
sudo apt install -y docker-compose-plugin
```
Para garantir que está tudo certo, rode: `docker compose version`. Se a versão aparecer na tela, você está pronto!

---

## 2. Passo a Passo de Implantação

**Passo 2.1: Baixar o projeto no Servidor**
Vá para a pasta onde deseja salvar a aplicação (ex: `/var/www` ou `/opt`) e clone o repositório do Github:
```bash
cd /opt
sudo git clone https://github.com/jpribeiro1987/gerenciamento_de_contratos.git
cd gerenciamento_de_contratos
```

**Passo 2.2: Configurar Variáveis de Ambiente (`.env`)**
Copie o arquivo de exemplo `.env.example` para `.env` na raiz do projeto e gere uma chave `JWT_SECRET` forte:
```bash
cp .env.example .env
# Gerar chave aleatória forte (copie o resultado para JWT_SECRET no .env):
openssl rand -hex 48
```
Defina também `CORS_ORIGIN` e `APP_BASE_URL` com a URL real de acesso (ex: `https://contratos.suaempresa.com.br` ou `http://192.168.0.50`).

**Passo 2.3: Construir e Iniciar os Contêineres**
Rode o comando do Docker Compose na raiz do projeto (onde está o arquivo `docker-compose.yml`):
```bash
sudo docker compose up --build -d
```
*O que isso faz?* 
- `--build`: Vai baixar a linguagem Node, gerar a versão otimizada do React e preparar o ambiente isolado do Nginx.
- `-d`: Vai rodar o sistema em segundo plano de forma "desacoplada" do seu terminal.
- A porta `3000` do backend fica isolada apenas na rede interna Docker; todo tráfego passa pelo proxy Nginx (`/api/`).

**Passo 2.4: Habilitar HTTPS / TLS (Recomendado para Produção)**
Para criptografar credenciais, tokens JWT e documentos em trânsito, recomenda-se publicar o sistema atrás de um proxy reverso com HTTPS (ex: **Caddy** ou **Nginx + Certbot**):
- Um modelo pronto está disponível em `Caddyfile.example` na raiz do repositório.
- Com domínio corporativo apontado para o servidor, o Caddy emite e renova certificados Let's Encrypt automaticamente; em intranet sem domínio público, utilize a diretiva `tls internal`.

**Passo 2.5: Liberar o Firewall (Caso esteja ativo)**
Se o Ubuntu estiver rodando o firewall padrão (UFW), libere as portas 80 (e 443 se usar HTTPS):
```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

**Passo 2.6: Acessar a Aplicação**
- Na rede da sua empresa, descubra o IP local do servidor Ubuntu usando o comando:
```bash
ip a
```
- Digite esse endereço de IP no navegador de outra máquina. Exemplo: `http://192.168.0.50` (ou `https://contratos.suaempresa.com.br` se configurado com HTTPS).

---

## 3. Manutenção, Persistência e Backups Automáticos

O banco de dados SQLite (`dev.db`), os anexos em disco (`/uploads`) e os backups automáticos agendados (`/backups`) foram configurados via volumes persistentes no `docker-compose.yml`:
- `/opt/gerenciamento_de_contratos/backend/prisma` (Banco SQLite)
- `/opt/gerenciamento_de_contratos/backend/uploads` (PDFs, documentos e anexos salvos em disco)
- `/opt/gerenciamento_de_contratos/backend/backups` (Backups automáticos diários com retenção configurável em **Configurações**)

Se você precisar reiniciar o servidor ou derrubar os contêineres:
```bash
sudo docker compose down
sudo docker compose up -d
```
Os dados **não** serão perdidos.

---

## 4. Atualizando o Sistema em um Servidor Local Existente

Siga o passo a passo abaixo sempre que houver uma nova versão no GitHub (incluindo a atualização para a **v2.9.0**):

**Passo 4.1: Fazer Backup Preventivo (Obrigatório)**
1. Antes de mexer no servidor, acesse o sistema pelo navegador como **Administrador**, vá em **Configurações → Backup Completo** e baixe o `.zip` para sua máquina.
2. No terminal do servidor (SSH), faça também uma cópia local de segurança do banco e dos anexos:
```bash
cd /opt/gerenciamento_de_contratos
mkdir -p ~/backup_pre_update
sudo cp -a backend/prisma/dev.db* ~/backup_pre_update/ 2>/dev/null || true
sudo cp -a backend/uploads ~/backup_pre_update/ 2>/dev/null || true
```

**Passo 4.2: Baixar as Atualizações do GitHub**
```bash
cd /opt/gerenciamento_de_contratos
sudo git fetch origin
sudo git pull origin main
```
*(Caso o `git pull` acuse conflito por arquivos temporários ou banco antigo alterado localmente, faça backup antes e verifique com `git status`.)*

**Passo 4.3: Configurar o arquivo `.env` (Obrigatório para quem vem da v2.5.0 ou anterior)**
A partir da v2.6.1, a chave `JWT_SECRET` foi removida do `docker-compose.yml` por segurança e passou a ser lida do arquivo `.env` na raiz do projeto. Se o `.env` ainda não existir no servidor, crie-o agora:
```bash
cd /opt/gerenciamento_de_contratos
if [ ! -f .env ]; then
  sudo cp .env.example .env
  echo "Chave sugerida para JWT_SECRET:"
  openssl rand -hex 48
fi
sudo nano .env
```
Preencha no `.env`:
- `JWT_SECRET=` *(cole a chave gerada pelo `openssl rand -hex 48`)*
- `CORS_ORIGIN=` *(opcional; ex: `http://192.168.0.50` ou `https://contratos.suaempresa.com.br`)*
- `APP_BASE_URL=` *(recomendado para links nos e-mails; ex: `http://192.168.0.50`)*

**Passo 4.4: Garantir Pastas de Volumes Persistentes**
```bash
sudo mkdir -p backend/prisma backend/uploads backend/backups
```

**Passo 4.5: Reconstruir e Subir os Contêineres**
```bash
sudo docker compose up --build -d
```
Na inicialização, o backend executa automaticamente o `prisma db push` e todas as migrações incrementais do SQLite (sem perda de dados).

**Passo 4.6: Verificar Status e Logs**
```bash
sudo docker compose ps
sudo docker compose logs --tail=60 backend
```
Confirme nos logs as mensagens:
- `[Migration] Schema de Esclarecimentos verificado/pronto.`
- `[Migration] Schema de Revisão Contratual verificado/pronto.`
- `[Migration] Schema de Melhorias (Auditoria, Senha e Reajustes) verificado/pronto.`
- `[Migration] Schema de Ofícios verificado/pronto.`
- `Backend server running on port 3000`

**Passo 4.7: Conferência Pós-Atualização no Navegador**
1. Recarregue a página (`Ctrl + F5`) e faça login novamente (caso tenha alterado `JWT_SECRET`).
2. Confirme em **Sobre o Sistema → Versionamento** se a versão atual aparece como **v2.9.0**.
3. *(Opcional, recomendado)* Em **Configurações → Numeração de Ofícios**:
   - Defina o **Prefixo**, **Dígitos** e o **Número Inicial do Ofício (Implantação)** para continuar a sequência oficial da instituição.
4. *(Opcional)* Em **Setores & Usuários**:
   - Configure quais **Gestores** e **Administradores** têm acesso ao módulo de **Ofícios** e quais podem gerar/visualizar ofícios anonimizados (sigilosos), além dos módulos permitidos por usuário `ADMIN`.
5. *(Opcional, recomendado)* Em **Configurações**:
   - Configure o **Backup Automático Agendado** (salvo em `backend/backups`).
   - Execute a ferramenta de **Migração de Anexos Base64 para Disco** para reduzir o tamanho do `dev.db`.
   - Configure o **E-mail Padrão do Jurídico** e os **Checklists** do módulo de Elaboração e Revisão Contratual.
