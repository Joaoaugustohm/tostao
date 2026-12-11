// Sincroniza contas e transações do Meu Pluggy (Open Finance) com o Supabase.
// Roda sozinho uma vez por dia (cron da Vercel) e também pelo botão "Bancos" do app.
const TC = require('../public/categorize.js');

const PLUGGY = 'https://api.pluggy.ai';
const env = (k) => {
  const v = process.env[k];
  if (!v) throw new HttpError(500, `Variável ${k} não configurada na Vercel`);
  return v.trim();
};
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function j(url, opts = {}) {
  const r = await fetch(url, opts);
  const text = await r.text();
  let body; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!r.ok) {
    const msg = (body && (body.message || body.msg || body.error_description || body.error)) || text || r.statusText;
    throw new HttpError(502, `${new URL(url).host} respondeu ${r.status}: ${String(msg).slice(0, 200)}`);
  }
  return body;
}

// ---------- Supabase (REST com a service role, só no servidor) ----------
function sb() {
  const url = env('SUPABASE_URL').replace(/\/$/, '');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  // Chave nova (sb_secret_...) vai só no header apikey; a antiga (JWT eyJ...) também no Authorization.
  const h = { apikey: key, 'Content-Type': 'application/json' };
  if (key.startsWith('eyJ')) h.Authorization = `Bearer ${key}`;
  return {
    async userFromToken(token) {
      return j(`${url}/auth/v1/user`, { headers: { apikey: env('SUPABASE_ANON_KEY'), Authorization: `Bearer ${token}` } });
    },
    async userByEmail(email) {
      for (let page = 1; page <= 10; page++) {
        const r = await j(`${url}/auth/v1/admin/users?page=${page}&per_page=100`, { headers: h });
        const users = r.users || [];
        const u = users.find((x) => (x.email || '').toLowerCase() === email.toLowerCase());
        if (u) return u;
        if (users.length < 100) break;
      }
      return null;
    },
    async deleteIds(uid, ids) {
      if (!ids.length) return 0;
      const list = ids.map((x) => `"${String(x).replace(/"/g, '')}"`).join(',');
      const r = await j(`${url}/rest/v1/transactions?user_id=eq.${uid}&id=in.(${encodeURIComponent(list)})`, { method: 'DELETE', headers: { ...h, Prefer: 'return=representation' } });
      return (r || []).length;
    },
    async existing(uid, from) {
      const out = [];
      for (let off = 0; off < 20000; off += 1000) {
        const r = await j(`${url}/rest/v1/transactions?user_id=eq.${uid}&date=gte.${from}&select=id,date,amount,account,description,inst,cat&order=id&limit=1000&offset=${off}`, { headers: h });
        out.push(...r);
        if (r.length < 1000) break;
      }
      return out;
    },
    async getSettings(uid) {
      const rows = await j(`${url}/rest/v1/settings?user_id=eq.${uid}&select=data`, { headers: h });
      return (rows[0] && rows[0].data) || {};
    },
    async saveSettings(uid, data) {
      await j(`${url}/rest/v1/settings?on_conflict=user_id`, {
        method: 'POST',
        headers: { ...h, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ user_id: uid, data, updated_at: new Date().toISOString() }),
      });
    },
    // Insere só transações novas; as que já existem (inclusive as que você editou) ficam como estão.
    async fixAmounts(uid, list) {
      const out = await j(`${url}/rest/v1/rpc/fix_amounts`, { method: 'POST', headers: h, body: JSON.stringify({ p_uid: uid, p: list }) });
      return Number(out) || 0;
    },
    async setBills(uid, list) {
      let n = 0;
      for (let i = 0; i < list.length; i += 1000) {
        const out = await j(`${url}/rest/v1/rpc/set_bills`, { method: 'POST', headers: h, body: JSON.stringify({ p_uid: uid, p: list.slice(i, i + 1000) }) });
        n += Number(out) || 0;
      }
      return n;
    },
    async insertNew(rows) {
      let n = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const out = await j(`${url}/rest/v1/transactions?on_conflict=user_id,id&select=id`, {
          method: 'POST',
          headers: { ...h, Prefer: 'resolution=ignore-duplicates,return=representation' },
          body: JSON.stringify(rows.slice(i, i + 500)),
        });
        n += Array.isArray(out) ? out.length : 0;
      }
      return n;
    },
  };
}

// ---------- Pluggy ----------
async function pluggyKey() {
  for (let tries = 0; ; tries++) {
    try {
      const r = await j(`${PLUGGY}/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: env('PLUGGY_CLIENT_ID'), clientSecret: env('PLUGGY_CLIENT_SECRET') }),
        signal: AbortSignal.timeout(30000),
      });
      return r.apiKey;
    } catch (e) {
      if (tries >= 2 || !(e.name === 'TimeoutError' || /respondeu 50[234]/.test(e.message || ''))) throw e;
      console.log('retry auth', e.message.slice(0, 60));
      await new Promise((ok) => setTimeout(ok, 3000));
    }
  }
}
const P = async (key, path) => {
  const t0 = Date.now();
  for (let tries = 0; ; tries++) {
    try {
      const r = await j(`${PLUGGY}${path}`, { headers: { 'X-API-KEY': key, Accept: 'application/json' }, signal: AbortSignal.timeout(90000) });
      if (path.startsWith('/v2/transactions')) console.log('page', JSON.stringify({ ms: Date.now() - t0, n: (r.results || []).length, next: !!r.next }));
      return r;
    } catch (e) {
      const retry = tries < 1 && (e.name === 'TimeoutError' || /respondeu 50[234]/.test(e.message || ''));
      if (!retry) throw e;
      console.log('retry', path.split('?')[0], e.message);
    }
  }
};

function bankLabel(accs) {
  const b = accs.find((a) => a.type === 'BANK') || accs[0] || {};
  const raw = String(b.marketingName || b.name || '');
  if (/nu pagamentos|nubank/i.test(raw)) return 'Nubank';
  if (/mercado ?pago/i.test(raw)) return 'Mercado Pago';
  const clean = raw.replace(/\s*-\s*institui[cç][aã]o.*$/i, '').replace(/\s*(S\.?\s?A\.?|LTDA)\b.*$/i, '').trim();
  return TC.titleCase(clean).slice(0, 24) || 'Banco';
}
// Nomes curtos e únicos: "Nubank conta", "Nubank cartão", "XP conta 2"...
function accountNames(accs) {
  const label = bankLabel(accs), used = {}, out = {};
  const cards = accs.filter((a) => a.type === 'CREDIT');
  for (const a of accs) {
    let base;
    if (a.type === 'CREDIT') base = cards.length > 1 ? `${label} ${TC.titleCase(String(a.marketingName || a.name || 'cartão'))}`.slice(0, 40) : `${label} cartão`;
    else base = `${label} conta`;
    used[base] = (used[base] || 0) + 1;
    out[a.id] = used[base] > 1 ? `${base} ${used[base]}` : base;
  }
  return out;
}
const day = (iso) => String(iso || '').slice(0, 10);

async function runSync(uid, days, refresh = false) { // itens do Meu Pluggy não aceitam atualização forçada (400)
  const db = sb();
  const settings = await db.getSettings(uid);
  const rules = settings.rules || {};
  let ownerName = settings.ownerName || '';
  const first = !settings.lastSync;
  const span = days || (first ? 365 : 45);
  const from = new Date(Date.now() - span * 864e5).toISOString().slice(0, 10);
  const to = new Date(Date.now() + 864e5).toISOString().slice(0, 10);

  const key = await pluggyKey();
  const items = env('PLUGGY_ITEM_IDS').split(',').map((s) => s.trim()).filter(Boolean);
  const cards = { ...(settings.cards || {}) };
  const balances = { ...(settings.balances || {}) };
  const rows = [];
  const billYm = {};
  const fxRows = [];
  const report = [];
  const banks = {};

  if (!ownerName) {
    for (const item of items) {
      try { const id = await P(key, `/identity?itemId=${encodeURIComponent(item)}`); if (id && id.fullName) { ownerName = id.fullName; break; } } catch (e) { console.log('identity', item, (e.message || '').slice(0, 80)); }
    }
  }
  const owner = TC.ownerFrom(ownerName);
  await Promise.all(items.map(async (item) => {
    // pede ao Pluggy para buscar dados novos se a última atualização tiver mais de 3 h, e espera terminar (até ~2 min)
    let it = null;
    try {
      const ip = `/items/${encodeURIComponent(item)}`;
      it = await P(key, ip);
      const log = (tag) => console.log(tag, JSON.stringify({ id: item, status: it.status, executionStatus: it.executionStatus, lastUpdatedAt: it.lastUpdatedAt, nextAutoSyncAt: it.nextAutoSyncAt, error: it.error && (it.error.code || it.error.message) }));
      log('item');
      const age = Date.now() - new Date(it.lastUpdatedAt || 0).getTime();
      if (refresh && age > 3 * 3600e3 && !/UPDATING|LOGIN_IN_PROGRESS/.test(it.status || '')) {
        await j(`${PLUGGY}${ip}`, { method: 'PATCH', headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(30000) });
        const t0 = Date.now();
        do { await new Promise((z) => setTimeout(z, 5000)); it = await P(key, ip); } while (/UPDATING|LOGIN_IN_PROGRESS|CREATED/.test(it.status || '') && Date.now() - t0 < 120000);
        log('item atualizado');
      }
    } catch (e) { console.log('item', item, 'erro ao atualizar:', (e.message || '').slice(0, 160)); }
    const accs = (await P(key, `/accounts?itemId=${encodeURIComponent(item)}`)).results || [];
    const names = accountNames(accs);
    if (it) { // quando o Pluggy atualizou esse banco pela última vez (o Assistente responde com isso)
      // no Meu Pluggy o conector se chama "MeuPluggy" para todos: o nome do banco vem das contas ("Nubank conta" → "Nubank")
      const an = accs.map((a) => String(names[a.id] || '').replace(/\s+(conta|cartão)$/i, '')).filter(Boolean);
      const bn = an[0] || (it.connector && it.connector.name) || item;
      banks[bn] = { atualizado: it.lastUpdatedAt || null, status: it.status || null, proxima: it.nextAutoSyncAt || null, erro: (it.error && (it.error.code || it.error.message)) || null, contas: accs.map((a) => names[a.id]) };
    }
    for (const acc of accs) {
      const name = names[acc.id];
      if ((settings.removedAcc || {})[name]) continue; // conta que você removeu no app
      const isCard = acc.type === 'CREDIT';
      if (isCard) {
        const cd = acc.creditData || {};
        const prev = cards[name] || {};
        const c = { close: prev.close || 1, due: prev.due || 10, limit: prev.limit || 0 };
        if (cd.balanceCloseDate) c.close = +day(cd.balanceCloseDate).slice(8, 10);
        if (cd.balanceDueDate) c.due = +day(cd.balanceDueDate).slice(8, 10);
        if (cd.creditLimit) c.limit = Number(cd.creditLimit);
        if (cd.availableCreditLimit != null) c.avail = Number(cd.availableCreditLimit); else delete c.avail;
        if (typeof acc.balance === 'number') c.cur = Math.round(acc.balance * 100) / 100;
        c.at = new Date().toISOString();
        console.log('card', name, JSON.stringify({ limit: cd.creditLimit, avail: cd.availableCreditLimit, balance: acc.balance, close: cd.balanceCloseDate, due: cd.balanceDueDate, min: cd.minimumPayment }));
        // faturas fechadas, direto do banco: valor oficial e a qual fatura cada compra pertence
        try {
          const b = await P(key, `/bills?accountId=${encodeURIComponent(acc.id)}`);
          const bills = {};
          for (const x of (b.results || [])) { if (!x.dueDate) continue; const ym = day(x.dueDate).slice(0, 7); billYm[x.id] = ym; bills[ym] = Math.round(Number(x.totalAmount || 0) * 100) / 100; }
          if (Object.keys(bills).length) c.bills = bills;
          console.log('bills', name, Object.keys(bills).length);
        } catch (e) { console.log('bills', name, 'erro:', (e.message || '').slice(0, 80)); if (prev.bills) c.bills = prev.bills; }
        c.color = prev.color || TC.bankColor(name);
        if (!c.color) delete c.color;
        cards[name] = c;
      } else if (typeof acc.balance === 'number') {
        balances[name] = acc.balance;
      }
      // GET /v2/transactions com paginação por cursor: "next" é a query string da próxima página.
      let next = `?accountId=${encodeURIComponent(acc.id)}&dateFrom=${from}&dateTo=${to}`, n = 0, guard = 0, last = null, pend = 0;
      while (next && guard++ < 80) {
        const path = next.startsWith('http') ? (() => { const u = new URL(next); return u.pathname + u.search; })() : `/v2/transactions${next.startsWith('?') ? next : '?' + next}`;
        const r = await P(key, path);
        for (const t of r.results || []) {
          // compra em moeda estrangeira: "amount" vem em dólar etc.; o valor em reais é amountInAccountCurrency
          const fx = t.amountInAccountCurrency != null && t.currencyCode && t.currencyCode !== 'BRL';
          if (fx) console.log('fx', JSON.stringify({ d: (t.description || '').slice(0, 30), amount: t.amount, cur: t.currencyCode, brl: t.amountInAccountCurrency }));
          let amt = Math.abs(Number(fx ? t.amountInAccountCurrency : t.amount) || 0);
          if (t.type === 'DEBIT') amt = -amt;
          amt = Math.round(amt * 100) / 100;
          const rawDesc = (t.merchant && t.merchant.name) || t.description || 'Sem descrição';
          const desc = TC.cleanDesc(rawDesc);
          const meta = t.creditCardMetadata || {};
          let inst = null;
          if (meta.totalInstallments > 1) inst = { n: meta.installmentNumber || 1, of: meta.totalInstallments };
          else inst = TC.instOf(t.description || '');
          rows.push({
            user_id: uid,
            id: 'p' + String(t.id).slice(0, 60),
            date: day(t.date),
            description: desc,
            amount: amt,
            account: name,
            cat: TC.catOf(desc, amt, t.category, rules, owner),
            inst,
            manual: false,
            source: 'pluggy',
            bill: (meta.billId && billYm[meta.billId]) || null,
          });
          if (fx) fxRows.push({ id: rows[rows.length - 1].id, amount: amt });
          n++;
          const dd = day(t.date); if (!last || dd > last) last = dd; if (t.status && t.status !== 'POSTED') pend++;
        }
        next = r.next || null;
      }
      report.push({ conta: name, transacoes: n, ultima: last, pendentes: pend });
    }
  }));

  console.log('sync', JSON.stringify({ desde: from, itens: items.length, contas: report, lidas: rows.length }));
  const ign = settings.ignored || {};
  // mesma transação vinda com outro ID (ex.: banco reconectado gera IDs novos): não duplica
  const nk = (r) => [r.account, r.date, Number(r.amount).toFixed(2), String(r.description).toLowerCase()].join('|');
  const have = new Map(), haveIds = new Set();
  let ex = [];
  try { ex = await db.existing(uid, from); } catch (e) { console.log('existing erro:', (e.message || '').slice(0, 120)); }
  for (const e of ex) { haveIds.add(e.id); have.set(nk(e), (have.get(nk(e)) || 0) + 1); }
  for (const r of rows) if (haveIds.has(r.id)) have.set(nk(r), (have.get(nk(r)) || 0) - 1); // essas já casam pelo ID
  // parcela de cartão que o banco mandou de novo com outra data e outro ID (ex.: 30/11 → 05/12):
  // fica a versão nova (data e fatura certas) e a antiga sai, mantendo a categoria escolhida
  const ik = (r) => r.inst && r.inst.of > 1 ? [r.account, Number(r.amount).toFixed(2), r.inst.n, r.inst.of, String(r.description).toLowerCase()].join('|') : null;
  const curIds = new Set(rows.map((r) => r.id)), oldInst = new Map();
  for (const e of ex) { const k = ik(e); if (k && !curIds.has(e.id) && !ign[e.id]) oldInst.set(k, e); }
  const redated = [];
  for (const r of rows) {
    if (haveIds.has(r.id) || ign[r.id]) continue;
    const k = ik(r), o = k && oldInst.get(k);
    if (o) { oldInst.delete(k); redated.push(o.id); if (o.cat) r.cat = o.cat; have.set(nk(o), (have.get(nk(o)) || 0) - 1); }
  }
  if (redated.length) { try { console.log('parcelas com nova data', await db.deleteIds(uid, redated)); } catch (e) { console.log('redate erro:', (e.message || '').slice(0, 120)); } }
  const seenNew = new Map();
  let dup = 0;
  const keep = rows.filter((r) => {
    if (ign[r.id]) return false;
    if (haveIds.has(r.id)) return true; // já existe com o mesmo ID: o insert ignora
    const k = nk(r), used = seenNew.get(k) || 0;
    if (used < (have.get(k) || 0)) { seenNew.set(k, used + 1); dup++; return false; }
    return true;
  });
  if (dup) console.log('duplicadas ignoradas', dup);
  const novas = keep.length ? await db.insertNew(keep) : 0;
  if (fxRows.length) { try { console.log('fx corrigidas', await db.fixAmounts(uid, fxRows)); } catch (e) { console.log('fixAmounts erro:', (e.message || '').slice(0, 120)); } }
  let faturadas = 0;
  try { faturadas = await db.setBills(uid, rows.filter(r => r.bill).map(r => ({ id: r.id, bill: r.bill }))); } catch (e) { console.log('setBills erro:', (e.message || '').slice(0, 120)); }
  console.log('faturas', JSON.stringify({ comFatura: rows.filter(r => r.bill).length, atualizadas: faturadas }));
  const now = new Date().toISOString();
  const fresh = await db.getSettings(uid); // relê para não apagar algo que o app salvou no meio do caminho
  await db.saveSettings(uid, { ...fresh, ownerName: ownerName || fresh.ownerName || '', owner, cards: { ...(fresh.cards || {}), ...cards }, balances, banks, lastSync: now, lastSyncNew: novas });
  return { ok: true, novas, lidas: rows.length, contas: report, desde: from, em: now };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const auth = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!auth) throw new HttpError(401, 'Sem autorização');
    const owner = env('OWNER_EMAIL').toLowerCase();
    let uid;
    if (process.env.CRON_SECRET && auth === process.env.CRON_SECRET.trim()) {
      const u = await sb().userByEmail(owner);
      if (!u) throw new HttpError(404, `Usuário ${owner} não existe no Supabase`);
      uid = u.id;
    } else {
      let u;
      try { u = await sb().userFromToken(auth); } catch { throw new HttpError(401, 'Sessão inválida, entre de novo'); }
      if (!u || (u.email || '').toLowerCase() !== owner) throw new HttpError(403, 'Este usuário não pode sincronizar');
      uid = u.id;
    }
    const days = Math.min(730, Math.max(0, parseInt((req.query && req.query.dias) || '0', 10) || 0));
    const out = await runSync(uid, days);
    res.status(200).json(out);
  } catch (e) {
    console.error(e);
    res.status(e.status || 500).json({ ok: false, error: e.message || 'Erro' });
  }
};
module.exports.runSync = runSync;
module.exports.accountNames = accountNames;
