# Tostão — finanças pessoais com Open Finance

App só seu, hospedado na **Vercel**, com dados no **Supabase** e bancos conectados pelo **Meu Pluggy** (Open Finance gratuito para uso pessoal, até 5 conexões).

Todo dia, por volta das 7h, o servidor puxa sozinho as transações novas dos seus bancos. Você não precisa registrar nada.

```
iPhone (app na tela de início)
   │  login (só você)
   ▼
Vercel ── /api/sync ──► Pluggy (Open Finance)
   │        ▲ roda todo dia (cron) ou no botão "Bancos"
   ▼        │
Supabase (transações + ajustes, protegidos por RLS)
```

## O que tem na pasta

| Arquivo | Para que serve |
|---|---|
| `public/index.html` | O app (o mesmo visual que você aprovou) |
| `public/categorize.js` | Regras de categoria, usadas pelo app e pelo servidor |
| `api/sync.js` | Busca contas e transações no Pluggy e grava no Supabase |
| `api/chat.js` | Chat com IA (Groq grátis por padrão) para perguntar sobre seus gastos |
| `api/config.js` | Entrega ao app o endereço do Supabase e a chave pública |
| `vercel.json` | Agenda a sincronização diária e configura a API |
| `supabase.sql` | Cria as tabelas e as regras de segurança |

---

## Ordem sugerida

1. Primeiro Supabase e Vercel (passos 1 a 3).
2. Depois a Pluggy (passo 4). Segundo o guia oficial de uso pessoal, o Meu Pluggy é gratuito e **não expira junto com o teste** do painel. Mesmo assim, vale conectar todos os bancos de uma vez.
3. **A autorização de cada banco dura 1 ano.** Quando vencer, refaça a autorização no Meu Pluggy e no Demo. O item pode ganhar um ID novo: se ganhar, atualize `PLUGGY_ITEM_IDS` na Vercel e faça Redeploy.

---

## 1. Supabase (uns 10 min)

1. Em **supabase.com**, crie um projeto. A região **South America (São Paulo)** deixa o app mais rápido. Guarde a senha do banco.
2. Abra **SQL Editor → New query**, cole todo o conteúdo de `supabase.sql` e clique em **Run**. Deve aparecer "Success".
3. Crie seu usuário em **Authentication → Users → Add user → Create new user**. Use seu e-mail e uma senha forte e marque **Auto Confirm User**.
4. Feche o cadastro para outras pessoas: em **Authentication → Sign In / Providers**, desligue **Allow new users to sign up**.
5. Em **Project Settings → API** (ou **API Keys**), copie estes três valores:
   - **Project URL** → vai ser o `SUPABASE_URL`
   - **anon public** → vai ser o `SUPABASE_ANON_KEY`
   - **service_role** (secreta) → vai ser o `SUPABASE_SERVICE_ROLE_KEY`

> A `service_role` ignora as regras de segurança. Ela vai **só** nas variáveis da Vercel, nunca no código nem no GitHub.

## 2. GitHub

1. Crie um repositório **privado**, por exemplo `tostao`.
2. Clique em **Add file → Upload files**, arraste **o conteúdo** desta pasta (as pastas `api` e `public` e os arquivos soltos) e faça o commit.

## 3. Vercel

1. Clique em **Add New → Project**, importe o repositório e deixe **Framework Preset: Other**. Não mexa em build nem em output.
2. Antes de fazer o deploy, abra **Environment Variables** e cadastre:

| Nome | Valor |
|---|---|
| `SUPABASE_URL` | Project URL do Supabase |
| `SUPABASE_ANON_KEY` | chave anon public |
| `SUPABASE_SERVICE_ROLE_KEY` | chave service_role |
| `OWNER_EMAIL` | o e-mail do usuário que você criou no Supabase |
| `CRON_SECRET` | uma senha aleatória longa (veja abaixo) |
| `PLUGGY_CLIENT_ID` | (preenche no passo 4) |
| `PLUGGY_CLIENT_SECRET` | (preenche no passo 4) |
| `PLUGGY_ITEM_IDS` | (preenche no passo 4) |
| `AI_API_KEY` | chave do Groq, começa com `gsk_` (passo 3.5) |

   Para gerar o `CRON_SECRET`, rode no terminal `openssl rand -hex 32` ou use qualquer gerador de senhas com uns 40 caracteres. A Vercel usa esse valor para provar que foi ela quem chamou a sincronização diária.

3. Clique em **Deploy**. Abra o endereço `https://seu-projeto.vercel.app` e entre com seu e-mail e senha. Vão aparecer os dados de exemplo, e isso é normal.

## 3.5 Groq (chat com IA, grátis, uns 2 min)

1. Em **console.groq.com**, crie uma conta. Não precisa de cartão.
2. Vá em **API Keys → Create API Key**, dê um nome (tostao) e copie a chave `gsk_...`. Ela só aparece uma vez.
3. Na Vercel, coloque essa chave em `AI_API_KEY` e faça **Redeploy**. A aba **Perguntar** passa a funcionar.

Opcional, para trocar de modelo ou de serviço sem mexer no código:
- `AI_MODEL`: o padrão é `openai/gpt-oss-120b`
- `AI_BASE_URL`: o padrão é `https://api.groq.com/openai/v1`. Para usar o Nemotron da NVIDIA, por exemplo, troque para `https://integrate.api.nvidia.com/v1`, use a chave `nvapi-...` em `AI_API_KEY` e o nome do modelo em `AI_MODEL`.

A IA não recebe seu extrato inteiro: ela pede ao app só os totais e as buscas de que precisa para cada resposta.

## 4. Pluggy (Open Finance)

1. Em **meu.pluggy.ai**, crie sua conta e conecte seus bancos (até 5). É lá que você autoriza o Open Finance de cada banco.
2. Entre em **dashboard.pluggy.ai** com **a mesma conta**.
3. Crie uma **aplicação** e copie o **Client ID** e o **Client Secret**.
4. Se você usa seleção personalizada de conectores, ligue o **MeuPluggy** em **Customization → Connectors**, na aba **Direct Connectors**, grupo **Personal**. Depois vá em **Applications → sua aplicação → Demo**, clique em **Connect Account**, escolha **MeuPluggy** (e não o seu banco nem o Sandbox) e entre com sua conta do Meu Pluggy. Cada banco vira um "item".
5. Em **Connected Items**, na página Demo, copie o **itemId** de cada um. O Client Secret só aparece uma vez: se perder, gere outro na página da aplicação.
6. Volte na Vercel (**Settings → Environment Variables**) e preencha:
   - `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET`
   - `PLUGGY_ITEM_IDS` com os IDs separados por vírgula, por exemplo `a1b2...,c3d4...`
7. Em **Deployments**, abra o menu **⋯** do último deploy e clique em **Redeploy**. As variáveis só valem depois disso.
8. No app, vá em **Transações** e toque em **Bancos**. A primeira sincronização traz os **últimos 12 meses**. As seguintes trazem os 45 dias mais recentes e só adicionam o que for novo.

## 5. No iPhone

Abra o endereço no **Safari**, toque em **Compartilhar → Adicionar à Tela de Início**. O app abre em tela cheia, com ícone próprio, e você continua logado.

---

## Como funciona no dia a dia

- **Os bancos atualizam 1 vez por dia** no Meu Pluggy (não dá pra forçar). O botão Bancos busca o que já chegou lá.
- **Automático:** a Vercel chama `/api/sync` todo dia às 10h UTC (7h em Brasília). No plano grátis ela pode atrasar até uma hora. O Meu Pluggy também atualiza os bancos uma vez por dia.
- **Na hora:** o botão **Bancos** em Transações sincroniza na mesma hora e mostra quando foi a última vez.
- **Suas edições ficam:** categoria trocada, regra "usar sempre", transação excluída… A sincronização só **adiciona** transações novas e nunca sobrescreve o que você mudou.
- **Excluiu sem querer?** Se apagar uma transação que veio do banco, ela volta na próxima sincronização (enquanto estiver dentro dos últimos 45 dias).
- **Dinheiro vivo:** use **+ Lançar gasto**. Bancos que não estão no Meu Pluggy entram por **Importar extrato** (OFX ou CSV).
- **Supabase não vai pausar:** no plano grátis, o projeto pausa depois de uma semana sem uso. Como a sincronização grava no banco todo dia, isso não deve acontecer.

## Se algo der errado

| O que aparece | O que fazer |
|---|---|
| "Não consegui conectar ao servidor" | Faltam `SUPABASE_URL` ou `SUPABASE_ANON_KEY` na Vercel, ou não teve Redeploy depois de adicionar |
| "E-mail ou senha incorretos" | Confira o usuário em Supabase → Authentication → Users (precisa estar confirmado) |
| "Este usuário não pode sincronizar" | O `OWNER_EMAIL` é diferente do e-mail que você usa para entrar |
| "Variável PLUGGY_… não configurada" | Preencha a variável e faça Redeploy |
| "api.pluggy.ai respondeu 401/403" | Client ID ou Secret errados, ou a aplicação não tem acesso ao conector MeuPluggy |
| Chat diz "Limite gratuito da IA atingido" | O plano grátis do Groq tem limite por minuto e por dia. Espere um pouco |
| "api.pluggy.ai respondeu 404" | Algum Item ID está errado, ou tem espaço sobrando |
| Sincronização diária não roda | Na Vercel, veja **Settings → Cron Jobs** e confira se o `CRON_SECRET` está definido |

Para ver detalhes de um erro: na Vercel, abra **Logs**, filtre por `/api/sync` e copie a mensagem. Se quiser, mande para o Claude.

## Segurança

- O cadastro fica fechado (passo 1.4). O login é só seu e o `OWNER_EMAIL` é o único que pode sincronizar.
- O banco tem RLS: mesmo com a chave pública, ninguém lê linhas que não são suas.
- As chaves secretas (service_role, Pluggy e CRON_SECRET) ficam só nas variáveis da Vercel.
- O Meu Pluggy dá acesso **somente de leitura**. Nada consegue movimentar seu dinheiro.
