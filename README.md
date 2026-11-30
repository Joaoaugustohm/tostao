<p align="center">
  <img src="public/logo.png" alt="Tostão" width="96" height="96">
</p>

<h1 align="center">Tostão</h1>

<p align="center">
  Gestão financeira pessoal com captura automática via <strong>Open Finance</strong>.<br>
  Seus gastos entram sozinhos — você só acompanha.
</p>

<p align="center">
  <img alt="Vercel" src="https://img.shields.io/badge/deploy-Vercel-000?logo=vercel">
  <img alt="Supabase" src="https://img.shields.io/badge/dados-Supabase-3ECF8E?logo=supabase&logoColor=white">
  <img alt="Open Finance" src="https://img.shields.io/badge/Open%20Finance-Pluggy-5b2bd6">
  <img alt="Node" src="https://img.shields.io/badge/node-%E2%89%A518-339933?logo=node.js&logoColor=white">
  <img alt="Licença MIT" src="https://img.shields.io/badge/licen%C3%A7a-MIT-blue">
</p>

---

## Sumário

- [Visão geral](#visão-geral)
- [Funcionalidades](#funcionalidades)
- [Arquitetura](#arquitetura)
- [Stack](#stack)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Modelo de dados](#modelo-de-dados)
- [Pipeline de sincronização](#pipeline-de-sincronização)
- [Motor de categorização](#motor-de-categorização)
- [Faturas de cartão](#faturas-de-cartão)
- [Assistente com IA](#assistente-com-ia)
- [Segurança e privacidade](#segurança-e-privacidade)
- [Instalação](#instalação)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Operação](#operação)
- [Solução de problemas](#solução-de-problemas)
- [Limitações conhecidas](#limitações-conhecidas)
- [Roadmap](#roadmap)
- [Licença](#licença)

---

## Visão geral

O **Tostão** é um aplicativo web (PWA) de finanças pessoais pensado para um único usuário. O problema que ele resolve é simples: **registrar gastos manualmente não funciona a longo prazo**. Em vez de depender de disciplina, o Tostão se conecta aos bancos pelo **Open Finance Brasil** (através do [Meu Pluggy](https://meu.pluggy.ai), gratuito para uso pessoal) e importa contas, cartões e transações todos os dias, de forma automática.

Sobre esses dados, o app entrega:

- categorização automática e limpeza dos nomes dos estabelecimentos;
- separação entre gasto real e movimentação interna (transferências entre contas próprias, reservas, investimentos, pagamento de fatura);
- faturas de cartão conciliadas com os valores oficiais informados pelo banco;
- orçamentos por categoria, assinaturas recorrentes e parcelamentos;
- um assistente de IA que responde perguntas em linguagem natural consultando os dados reais.

Tudo roda em infraestrutura serverless de baixo custo (planos gratuitos da Vercel, Supabase, Pluggy e Groq).

---

## Funcionalidades

### Captura automática
- Sincronização diária agendada (cron) e manual, pelo botão **Bancos**.
- Contas correntes, contas de investimento e cartões de crédito de vários bancos (testado com Nubank, Mercado Pago e XP).
- Primeira carga com 12 meses de histórico; depois, janela incremental de 45 dias com deduplicação por ID.
- Compras internacionais gravadas pelo valor convertido em reais (`amountInAccountCurrency`).
- Importação manual de extratos em **OFX** e **CSV**.

### Organização
- 18 categorias, com regras por palavra-chave, pelo MCC e categoria do Pluggy e por regras aprendidas com o usuário ("usar sempre para este estabelecimento").
- Limpeza automática de nomes (`Ebn*Playstati 1/4` → `PlayStation`) e um modo assistido por IA para os casos restantes, sem alterar a descrição original.
- Detecção de **transferências entre contas próprias** pelo nome do titular (inclusive quando o banco corta o nome).
- Movimentações internas ficam fora de receitas e gastos: reserva do Mercado Pago, cofrinhos, rendimentos, operações em bolsa e pagamento de fatura.
- Lançamentos do banco excluídos pelo usuário não voltam na próxima sincronização.

### Visualização
- **Início:** saldo do mês, gasto acumulado contra o mês anterior, rosca por categoria com detalhe inline.
- **Cartões:** cartão visual com a cor escolhida, barra de limite (fatura atual, próximas e livre), histórico de faturas com detalhe por mês e compras parceladas recolhíveis.
- **Transações:** extrato por mês com busca, filtros por tipo, banco e categoria, e assinaturas e gastos fixos detectados automaticamente.
- **Orçamentos:** limites por categoria com progresso e alertas.
- **Perguntar:** chat com IA sobre os próprios dados.
- Tema escuro, layout responsivo (celular e desktop) e instalável na tela de início do iPhone.

---

## Arquitetura

```mermaid
flowchart LR
    subgraph Cliente
        A[PWA<br/>public/index.html]
    end

    subgraph Vercel
        B[/api/config/]
        C[/api/sync/<br/>Node · até 300 s/]
        D[/api/chat/<br/>Node · até 30 s/]
        E((Cron diário<br/>07:00 BRT))
    end

    subgraph Supabase
        F[(Postgres<br/>transactions · settings)]
        G[Auth]
    end

    H[Pluggy API<br/>Open Finance]
    I[LLM<br/>Groq · OpenAI-compatible]

    A -- login --> G
    A -- leitura/escrita com RLS --> F
    A -- JWT --> C
    A -- JWT --> D
    E -- CRON_SECRET --> C
    C -- contas, transações, faturas --> H
    C -- service_role --> F
    D -- tool calling --> I
```

**Princípios do desenho**

| Decisão | Motivo |
|---|---|
| Front-end em um único arquivo HTML, sem framework nem build | Zero dependências, deploy instantâneo, fácil de auditar. |
| Regras de categorização em um módulo UMD compartilhado | O mesmo código roda no navegador e na função serverless, sem divergência. |
| Sincronização no servidor, nunca no cliente | As credenciais do Pluggy e a chave `service_role` não chegam ao navegador. |
| As ferramentas da IA rodam no cliente | O modelo só recebe os dados que ele pede, agregados; a base inteira não é enviada. |
| Dados brutos preservados | Nomes "bonitos", categorias e ajustes são uma camada por cima; a descrição original do banco nunca é sobrescrita. |

---

## Stack

| Camada | Tecnologia | Uso |
|---|---|---|
| Front-end | HTML, CSS e JavaScript puros (ES2020) | SPA com renderização por template strings e gráficos SVG próprios (`ResizeObserver`). |
| Tipografia e ícones | Manrope, ícones SVG inline | Identidade visual leve, sem bibliotecas de ícones. |
| Cliente de dados | `@supabase/supabase-js` 2.45 (UMD, jsDelivr) | Autenticação e acesso ao Postgres com RLS. |
| Back-end | Vercel Serverless Functions (Node ≥ 18, região `gru1`) | `sync`, `chat` e `config`. |
| Agendamento | Vercel Cron | Sincronização diária às 10:00 UTC. |
| Banco de dados | Supabase (Postgres 17) | Tabelas `transactions` e `settings`, RLS e funções `security definer`. |
| Open Finance | Pluggy API (Meu Pluggy) | `/auth`, `/items`, `/accounts`, `/v2/transactions` (cursor), `/bills`, `/identity`. |
| IA | Groq (`openai/gpt-oss-120b`), compatível com OpenAI | Chat com *tool calling*, categorização e nomes assistidos. |
| PWA | Web App Manifest e `apple-touch-icon` | Instalação na tela de início do iOS e Android. |

---

## Estrutura do repositório

```
tostao/
├── api/
│   ├── config.js        # Entrega ao cliente a URL e a chave pública do Supabase
│   ├── sync.js          # Pipeline Open Finance → Supabase
│   └── chat.js          # Proxy do LLM (prompt de sistema e tool calling)
├── public/
│   ├── index.html       # Aplicação completa (UI, estado, gráficos, IA no cliente)
│   ├── categorize.js    # Motor de categorização e limpeza de nomes (browser e Node)
│   ├── manifest.webmanifest
│   ├── logo.png · icon-192.png · icon-512.png · apple-touch-icon.png
├── supabase.sql         # Esquema, RLS e funções do banco
├── vercel.json          # Funções, cron e cabeçalhos de segurança
├── LEIA-ME.md           # Guia de instalação passo a passo (não técnico)
└── LICENSE
```

---

## Modelo de dados

### `transactions`

| Coluna | Tipo | Descrição |
|---|---|---|
| `user_id` | `uuid` | Dono da linha (`auth.uid()`). Faz parte da PK. |
| `id` | `text` | `p<id-pluggy>` para dados do banco; outro prefixo para lançamentos manuais ou importados. |
| `date` | `date` | Data do lançamento. |
| `description` | `text` | Descrição original, já normalizada. |
| `amount` | `numeric(14,2)` | Em reais. Negativo = saída. |
| `account` | `text` | Nome amigável da conta (`Nubank cartão`, `XP conta 2`). |
| `cat` | `text` | Categoria. |
| `inst` | `jsonb` | Parcelamento `{ n, of }`. |
| `bill` | `text` | Fatura a que a compra pertence (`AAAA-MM` do vencimento), quando o banco informa. |
| `manual` | `boolean` | Editado pelo usuário: a sincronização não sobrescreve. |
| `source` | `text` | `pluggy`, `app` ou `import`. |

### `settings`

Um documento `jsonb` por usuário, com as preferências e os metadados que mudam pouco:

```jsonc
{
  "cards":     { "Nubank cartão": { "close": 2, "due": 9, "limit": 5000, "avail": 1200.00,
                                    "cur": 3800.00, "color": "roxo", "bills": { "2026-11": 1350.00 } } },
  "balances":  { "XP conta": 500.00 },
  "budgets":   { "Alimentação": 800 },
  "rules":     { "barbearia do ze": "Lazer" },      // categoria aprendida por estabelecimento
  "names":     { "Pg *Barbeariadoze": "Barbearia do Zé" },
  "owner":     { "first": "maria", "last": "souza", "all": ["maria","clara","souza"] },
  "ignored":   { "p3f2a...": 1 },              // excluídos pelo usuário
  "movedInv":  { "p...": { "orig": null } },        // movidos de fatura
  "lastSync":  "2026-11-30T10:00:12.000Z"
}
```

### Segurança no banco
- **RLS** em ambas as tabelas: `using (auth.uid() = user_id)`.
- `set_bills` e `fix_amounts` são `security definer`, com `EXECUTE` revogado de `anon` e `authenticated`: só o servidor, com `service_role`, consegue chamá-las.

---

## Pipeline de sincronização

`POST /api/sync` é executado pelo cron (autenticado por `CRON_SECRET`) ou pelo app (JWT do dono, validado contra `OWNER_EMAIL`).

```
1. Autentica na Pluggy (/auth)                     → retry em 502/503/504 e timeout
2. Para cada item em PLUGGY_ITEM_IDS (em paralelo):
   a. /items/{id}        status da conexão
   b. /accounts          contas e cartões, limite, disponível e saldo
   c. /bills             faturas fechadas: valor oficial e billId → mês
   d. /v2/transactions   paginação por cursor (500 por página)
3. Normaliza cada transação:
   - valor em BRL (amountInAccountCurrency em compras internacionais)
   - sinal (DEBIT negativo), descrição limpa, parcela, fatura (billId)
   - categoria pelo motor compartilhado (regras do usuário primeiro)
4. Grava:
   - insert ... on conflict do nothing   (nunca sobrescreve edições)
   - rpc set_bills / fix_amounts         (corrige linhas antigas)
   - settings: cartões, saldos, lastSync
```

Janela de busca: **365 dias** na primeira execução e **45 dias** depois. Os logs estruturados (`item`, `page`, `bills`, `card`, `fx`, `sync`) ficam nos *runtime logs* da Vercel.

---

## Motor de categorização

`public/categorize.js` é um módulo UMD (global `TC` no navegador e `require` no Node). Ordem de decisão em `catOf(desc, amount, hint, rules, owner)`:

1. **Regra do usuário** para o estabelecimento.
2. **Rendimentos** de reserva, cofrinho ou conta → `Rendimentos`.
3. **Investimentos** (bolsa, margem, corretagem, CDB, Tesouro…) → `Investimentos`.
4. **Movimentação interna** (reserva, cofrinho, caixinha) ou **transferência para o próprio titular** → `Entre contas`.
5. **Pagamento de fatura** → `Fatura do cartão`.
6. **Categoria/MCC do Pluggy** mapeados para as categorias do app.
7. **Palavras-chave** (iFood → Alimentação, Uber → Transporte…).
8. Fallback: `Receitas` (entrada) ou `Outros` (saída).

As categorias `Fatura do cartão`, `Entre contas`, `Rendimentos` e `Investimentos` **não entram** em receitas, gastos nem orçamentos. Estornos de compra abatem dos gastos em vez de contar como receita.

`prettyName(desc)` resolve marcas conhecidas e remove prefixos de adquirente (`Pg*`, `Ebn*`, `Mp*`…), sufixos de parcela, razão social (`LTDA`, `S.A.`) e caixa alta.

---

## Faturas de cartão

Separar compras por fatura parece trivial, mas o dia de fechamento muda de mês para mês, as parcelas vêm datadas no fechamento e cada banco informa dados diferentes. O Tostão concilia em camadas:

| Prioridade | Fonte | Uso |
|---|---|---|
| 1 | `billId` da transação (banco) | Atribuição exata da compra à fatura. |
| 2 | Movimento manual do usuário | "Mover para a próxima fatura". |
| 3 | Dia de fechamento + corte da última fatura fechada | Estimativa para a fatura aberta. |

- **Faturas fechadas** exibem o **valor oficial** do banco (`/bills`). Se o banco não detalhou todas as compras (caso do Mercado Pago), a diferença aparece como "Outros lançamentos (o banco não detalhou)".
- **Limite:** "Livre" vem do `availableCreditLimit`; "Próximas" é o total usado informado pelo banco menos a fatura atual.
- **Parcelamentos:** séries agrupadas por estabelecimento e número de parcelas, com tolerância de centavos (a 1ª parcela costuma vir arredondada), e projetadas apenas para faturas futuras.

---

## Assistente com IA

O chat usa **tool calling**: o modelo não recebe a base de dados, ele chama funções que rodam no navegador e devolvem só o necessário.

| Ferramenta | Retorna |
|---|---|
| `resumo_mes` | Receitas, gastos, categorias com orçamento e maiores estabelecimentos do mês. |
| `buscar_transacoes` | Busca por texto, categoria, conta e período (até 60 itens, com soma). |
| `parcelamentos` | Compras parceladas ativas: cartão, parcela atual, início, término e saldo. |
| `faturas_cartao` | Fatura aberta, histórico, parcelas futuras e limite por cartão. |

- Memória das últimas 5 perguntas, **incluindo os dados já consultados**, para perguntas de seguimento ("qual conta é essa?").
- Modelo padrão `openai/gpt-oss-120b` no Groq com `reasoning_effort: high`. Qualquer provedor compatível com a API da OpenAI funciona trocando `AI_BASE_URL`, `AI_MODEL` e `AI_API_KEY`.
- A mesma infraestrutura atende a categorização em lote ("Organizar Outros") e a limpeza de nomes, com nova tentativa automática quando o provedor limita a taxa (HTTP 429).

---

## Segurança e privacidade

- **Usuário único:** a sincronização e o chat só aceitam o JWT do e-mail definido em `OWNER_EMAIL`.
- **Segredos só no servidor:** `PLUGGY_CLIENT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` e `AI_API_KEY` ficam nas variáveis de ambiente da Vercel. O navegador recebe apenas a URL e a chave pública (anon) do Supabase.
- **Row Level Security** em todas as tabelas.
- **Cabeçalhos HTTP:** `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`.
- **Acesso aos bancos somente leitura**, via consentimento Open Finance regulado pelo Banco Central, revogável a qualquer momento no app do banco ou no Meu Pluggy.
- **IA:** as respostas das ferramentas são agregadas e truncadas. Escolha um provedor cuja política de dados você aceite: planos gratuitos de alguns provedores usam os dados enviados para treinamento.

---

## Instalação

> Um guia passo a passo, sem jargão, está em [`LEIA-ME.md`](LEIA-ME.md). Abaixo vai a versão resumida.

**Pré-requisitos:** contas gratuitas na [Vercel](https://vercel.com), no [Supabase](https://supabase.com), no [Meu Pluggy](https://meu.pluggy.ai) e no [Pluggy Dashboard](https://dashboard.pluggy.ai), e uma chave de LLM ([Groq](https://console.groq.com) é gratuito).

1. **Banco de dados:** crie um projeto no Supabase, rode `supabase.sql` no SQL Editor e crie seu usuário em *Authentication → Users*.
2. **Repositório:** faça um fork ou clone deste repositório no seu GitHub.
3. **Deploy:** importe o repositório na Vercel (região recomendada: `gru1`) e cadastre as [variáveis de ambiente](#variáveis-de-ambiente).
4. **Open Finance:** conecte seus bancos no Meu Pluggy, autorize a aplicação no Pluggy Dashboard e copie os *Item IDs* para `PLUGGY_ITEM_IDS`.
5. **Redeploy** e acesse a URL. No iPhone, use *Compartilhar → Adicionar à Tela de Início*.

Não há etapa de build: a Vercel publica `public/` como estático e `api/` como funções.

---

## Variáveis de ambiente

| Variável | Obrigatória | Descrição |
|---|:---:|---|
| `SUPABASE_URL` | ✅ | URL do projeto Supabase. |
| `SUPABASE_ANON_KEY` | ✅ | Chave pública (vai para o navegador). |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Chave secreta do servidor (`service_role` ou `sb_secret_…`). |
| `OWNER_EMAIL` | ✅ | E-mail do único usuário autorizado. |
| `CRON_SECRET` | ✅ | Segredo aleatório (≥ 32 caracteres) usado pelo cron da Vercel. |
| `PLUGGY_CLIENT_ID` | ✅ | Client ID da aplicação Pluggy. |
| `PLUGGY_CLIENT_SECRET` | ✅ | Client Secret da aplicação Pluggy. |
| `PLUGGY_ITEM_IDS` | ✅ | IDs das conexões, separados por vírgula. |
| `AI_API_KEY` | — | Chave do provedor de LLM. Sem ela, o chat fica desativado. |
| `AI_BASE_URL` | — | Padrão `https://api.groq.com/openai/v1`. |
| `AI_MODEL` | — | Padrão `openai/gpt-oss-120b`. |

---

## Operação

| Tarefa | Como |
|---|---|
| Forçar uma sincronização | Botão **Bancos** em Transações. |
| Reprocessar o último ano | `update settings set data = data - 'lastSync';` e depois **Bancos**. |
| Acompanhar a sincronização | Vercel → Project → *Logs* (filtre por `/api/sync`). |
| Renovar o consentimento de um banco | Refaça a conexão no Meu Pluggy (validade de 12 meses). Se o Item ID mudar, atualize `PLUGGY_ITEM_IDS`. |
| Trocar o modelo de IA | Altere `AI_*` na Vercel e faça Redeploy. |

**Limites dos planos gratuitos (referência):** o Meu Pluggy atualiza os dados do banco uma vez a cada 24 h; o Supabase pausa projetos inativos, mas o cron diário mantém o projeto ativo; o Groq limita a taxa de requisições por minuto.

---

## Solução de problemas

| Sintoma | Causa provável | Ação |
|---|---|---|
| "0 novas transações" com bancos conectados | Item IDs de outra aplicação Pluggy | Use as credenciais da mesma aplicação que autorizou os itens. |
| `client keys are invalid` | `PLUGGY_CLIENT_ID` ou `PLUGGY_CLIENT_SECRET` incorretos | Gere o par novamente e faça Redeploy. |
| `502`/`504` da Pluggy | Instabilidade do provedor | Já existe retry automático; tente de novo em alguns minutos. |
| Erro de RLS ao salvar ajustes | Chave pública no lugar da `service_role` | Confira `SUPABASE_SERVICE_ROLE_KEY`. |
| Fatura aberta diferente do app do banco | Lançamentos do dia ainda não enviados, ou compra na fatura errada | Aguarde a próxima atualização ou use "mover de fatura". |
| "IA ocupada" | Limite de taxa do provedor | O app tenta de novo sozinho; espere alguns segundos. |

---

## Limitações conhecidas

- **Defasagem de até 24 h:** o Meu Pluggy não atualiza em tempo real.
- **Cobertura varia por banco:** o Mercado Pago, por exemplo, só detalha compras feitas no Mercado Livre. O total da fatura fica correto pelo valor oficial, mas os itens não.
- **Fatura aberta é estimada:** o banco só informa o valor oficial depois do fechamento.
- **Um usuário por implantação**, por design.

---

## Roadmap

- [ ] Painel de investimentos (posições via `/investments`).
- [ ] Metas de economia.
- [ ] Notificações de orçamento estourado.
- [ ] Exportação para planilha.
- [ ] Testes automatizados para o motor de categorização.

---

## Licença

Distribuído sob a licença **MIT**. Veja [`LICENSE`](LICENSE).

<sub>Tostão não tem vínculo com bancos, com a Pluggy ou com provedores de IA. Os dados financeiros são acessados exclusivamente com o consentimento do titular, nos termos do Open Finance Brasil.</sub>
