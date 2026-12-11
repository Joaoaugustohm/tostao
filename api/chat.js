// Chat com IA (Groq por padrão; qualquer API no formato OpenAI funciona).
// O app manda a conversa e a lista de ferramentas; quando o modelo pede uma ferramenta,
// o próprio app consulta os seus dados e devolve só o resultado. A chave fica só aqui no servidor.
const SYSTEM = 'Você é o assistente financeiro pessoal do app Tostão. Responda em português do Brasil, curto e direto, com valores em R$ no formato brasileiro (ex.: R$ 1.234,56). Use as ferramentas para consultar os dados antes de citar qualquer número e nunca invente valores. Dê dicas práticas quando fizer sentido, sem recomendar investimentos específicos.';

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

async function verifyOwner(token) {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: process.env.SUPABASE_ANON_KEY || '', Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new HttpError(401, 'Sessão inválida, entre de novo');
  const u = await r.json();
  const owner = (process.env.OWNER_EMAIL || '').trim().toLowerCase();
  if (!owner || (u.email || '').toLowerCase() !== owner) throw new HttpError(403, 'Usuário sem permissão');
}

function cleanMessages(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(-40).map((m) => {
    if (m.role === 'tool') return { role: 'tool', tool_call_id: String(m.tool_call_id || ''), content: String(m.content || '').slice(0, 12000) };
    if (m.role === 'assistant') {
      const out = { role: 'assistant', content: m.content == null ? '' : String(m.content).slice(0, 8000) };
      if (Array.isArray(m.tool_calls) && m.tool_calls.length) out.tool_calls = m.tool_calls;
      return out;
    }
    return { role: 'user', content: String(m.content || '').slice(0, 8000) };
  });
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Use POST');
    const key = (process.env.AI_API_KEY || '').trim();
    if (!key) throw new HttpError(503, 'Chat desligado: falta a variável AI_API_KEY na Vercel');
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) throw new HttpError(401, 'Sem autorização');
    await verifyOwner(token);

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const tools = (Array.isArray(body.tools) ? body.tools : []).slice(0, 10).map((t) => ({
      type: 'function',
      function: { name: String(t.name), description: String(t.description || ''), parameters: t.inputSchema || { type: 'object', properties: {} } },
    }));
    const base = (process.env.AI_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
    const model = (process.env.AI_MODEL || 'openai/gpt-oss-120b').trim();
    const fallback = (process.env.AI_FALLBACK_MODEL || 'openai/gpt-oss-20b').trim();
    const msgs = [{ role: 'system', content: SYSTEM }, ...cleanMessages(body.messages)];
    const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const call = async (mdl, temp) => {
      const payload = { model: mdl, temperature: temp, messages: msgs };
      if (/gpt-oss/.test(mdl)) payload.reasoning_effort = 'medium';
      if (tools.length) { payload.tools = tools; payload.tool_choice = 'auto'; }
      const r = await fetch(`${base}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify(payload) });
      const text = await r.text();
      let jj; try { jj = JSON.parse(text); } catch { jj = null; }
      const msg = (jj && jj.error && (jj.error.message || jj.error)) || text.slice(0, 200);
      const wait = Number(r.headers.get('retry-after')) || Number((String(msg).match(/try again in ([\d.]+)s/) || [])[1]) || 4;
      return { ok: r.ok, status: r.status, j: jj, msg: String(msg), wait };
    };
    // a IA às vezes erra o formato da ferramenta (400) ou bate no limite por minuto (429): tenta de novo,
    // esperando o tempo que ela pede, e no fim cai para um modelo menor com limite separado
    let out, used = model;
    const plan = [[model, 0.3], [model, 0.1], [model, 0.1], [fallback, 0.2], [fallback, 0.1]];
    const t0 = Date.now();
    for (const [mdl, temp] of plan) {
      if (mdl === fallback && fallback === model) continue;
      out = await call(mdl, temp); used = mdl;
      if (out.ok) break;
      const toolFmt = out.status === 400 && /tool|parse|json/i.test(out.msg);
      if (!(out.status === 429 || toolFmt || out.status >= 500)) break;
      console.log('chat retry', mdl, out.status, out.msg.slice(0, 120));
      if (out.status === 429 && mdl === model) { const w = Math.min(out.wait, 8) * 1000; if (Date.now() - t0 + w < 18000) await sleep(w); }
    }
    if (!out.ok) throw new HttpError(out.status === 429 ? 429 : 502, out.status === 429 ? 'Limite gratuito da IA atingido, tente daqui a pouco' : `IA respondeu ${out.status}: ${out.msg}`);
    const j = out.j;
    const m = (j && j.choices && j.choices[0] && j.choices[0].message) || {};
    const message = { role: 'assistant', content: m.content || '' };
    if (Array.isArray(m.tool_calls) && m.tool_calls.length) message.tool_calls = m.tool_calls.map((tc) => ({ id: tc.id, type: 'function', function: { name: tc.function.name, arguments: tc.function.arguments || '{}' } }));
    res.status(200).json({ message, model: used });
  } catch (e) {
    console.error(e);
    res.status(e.status || 500).json({ error: e.message || 'Erro' });
  }
};
