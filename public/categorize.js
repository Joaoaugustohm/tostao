/* Tostão — categorização compartilhada entre o app (navegador) e o servidor (api/sync.js). */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.TC=factory()})(typeof self!=='undefined'?self:this,function(){
const CATN=['Alimentação','Mercado','Transporte','Moradia','Contas','Saúde','Lazer','Compras','Assinaturas','Educação','Viagem','Transferências','Receitas','Fatura do cartão','Entre contas','Rendimentos','Outros'];
const KW=[
 [/pagamento (de )?fatura|pgto\.? fatura|pagamento recebido|pag fatura/i,'Fatura do cartão'],
 [/sal[aá]rio|pr[oó].?labore|rendimento|dividendo|reembolso/i,'Receitas'],
 [/amazon|mercado ?livre|mercadolivre|shopee|magalu|magazine luiza|americanas|renner|zara|riachuelo|shein|aliexpress|centauro|leroy|kabum|c&a|dell|brastemp|samsung|casas bahia|fast shop|apple store/i,'Compras'],
 [/netflix|spotify|disney|hbo|prime video|youtube|apple\.com|icloud|google one|openai|chatgpt|claude\.ai|anthropic|deezer|globoplay|paramount/i,'Assinaturas'],
 [/ifood|rappi|restaur|lanchon|pizz|burger|padaria|caf[eé]|mc ?donald|outback|sushi|churrasc|starbucks|z[eé] delivery/i,'Alimentação'],
 [/supermerc|mercado|carrefour|p[aã]o de a[cç]|assa[ií]|atacad|hortifruti|sams club|dia %|oba /i,'Mercado'],
 [/uber|99 ?app|99pop|99 tecnologia|cabify|posto|shell|ipiranga|petrobras|combust|estacionam|sem parar|conectcar|metr[oô]|bilhete [uú]nico/i,'Transporte'],
 [/aluguel|condom[ií]nio|iptu|quinto ?andar/i,'Moradia'],
 [/enel|sabesp|cemig|copel|light s\.?a|vivo|claro|tim s\.?a|oi fibra|internet|energia el|comg[aá]s|naturgy/i,'Contas'],
 [/drogaria|droga ?raia|drogasil|farm[aá]cia|pague menos|hospital|cl[ií]nica|unimed|amil|sulam[eé]rica|laborat|dentist|smart ?fit|academia|bluefit/i,'Saúde'],
 [/cinema|cinemark|ingresso|sympla|steam|playstation|xbox|nintendo|teatro/i,'Lazer'],
 [/escola|faculdade|universidade|curso|udemy|alura|livraria/i,'Educação'],
 [/latam|gol linhas|azul linhas|airbnb|booking|hotel|decolar|123milhas/i,'Viagem'],
 [/pix|transfer[eê]ncia|\bted\b|\bdoc\b/i,'Transferências']];
const PG=[[/credit card payment|card payment|pagamento de cart/i,'Fatura do cartão'],[/salary|income|interest|dividend|refund|reimburse/i,'Receitas'],[/grocer|supermarket/i,'Mercado'],[/food|eating|restaurant|delivery|bakery/i,'Alimentação'],[/taxi|ride|gas station|fuel|transport|parking|toll/i,'Transporte'],[/rent|housing|condominium/i,'Moradia'],[/utilit|electric|water|telecom|internet|mobile|phone/i,'Contas'],[/health|pharma|gym|wellness|fitness|dentist|hospital/i,'Saúde'],[/leisure|entertainment|games|cinema|ticket|sport/i,'Lazer'],[/shopping|clothing|electronic|houseware|bookstore|department/i,'Compras'],[/digital service|streaming|software/i,'Assinaturas'],[/education|school|universit|course/i,'Educação'],[/travel|airline|accommodation|hotel|airport/i,'Viagem'],[/transfer|pix|\bted\b|\bdoc\b/i,'Transferências']];
const normKey=d=>String(d).toLowerCase().replace(/\d+\s*\/\s*\d+/g,'').replace(/parcela|parc\.?/g,'').replace(/[^a-zà-ú ]/g,' ').replace(/\s+/g,' ').trim().slice(0,28);
const titleCase=s=>s.replace(/\b([A-ZÀ-Ú][A-ZÀ-Ú0-9&'.]*)\b/g,w=>/^(LTDA|S\.A\.|SA|ME|EPP|CIA|BB|XP|C6)$/.test(w)?w:/^(DA|DE|DO|DAS|DOS|E)$/.test(w)?w.toLowerCase():w[0]+w.slice(1).toLowerCase());
function cleanDesc(d){
  d=String(d||'').replace(/\s+/g,' ').trim();let m;
  if(m=d.match(/^Transfer[eê]ncia enviada pelo Pix\s*-\s*([^-]+?)\s*(?:-|$)/i))return 'Pix para '+titleCase(m[1]);
  if(m=d.match(/^Transfer[eê]ncia recebida pelo Pix\s*-\s*([^-]+?)\s*(?:-|$)/i))return 'Pix de '+titleCase(m[1]);
  if(m=d.match(/^Transfer[eê]ncia (enviada|recebida)\s*-\s*([^-]+?)\s*(?:-|$)/i))return (m[1].toLowerCase()==='enviada'?'Transferência para ':'Transferência de ')+titleCase(m[2]);
  if(m=d.match(/^Compra no d[eé]bito(?: via NuPay)?\s*-\s*(.+)$/i))return titleCase(m[1]);
  if(m=d.match(/^Pagamento de boleto efetuado\s*-\s*(.+)$/i))return 'Boleto '+titleCase(m[1]);
  if(m=d.match(/^Reembolso recebido pelo Pix\s*-\s*([^-]+?)\s*(?:-|$)/i))return 'Reembolso de '+titleCase(m[1]);
  return d.length>80?d.slice(0,80)+'…':d;
}
const BANKC=[[/nubank|\bnu\b/i,'roxo'],[/inter\b/i,'laranja'],[/ita[uú]/i,'laranja'],[/santander|bradesco/i,'vermelho'],[/c6/i,'preto'],[/\bbb\b|banco do brasil|ourocard/i,'dourado'],[/caixa/i,'azul'],[/picpay|sicredi|sicoob/i,'verde'],[/mercado ?pago/i,'ciano'],[/xp\b|btg|rico/i,'preto'],[/neon/i,'ciano'],[/will/i,'dourado']];
const bankColor=n=>{for(const [re,c] of BANKC)if(re.test(n))return c;return undefined};
const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
// Movimentos entre contas suas: reserva/cofrinho do Mercado Pago e Pix/TED para o seu próprio nome.
const INTERNAL=/^reserva$|dinheiro reservado|dinheiro retirado|guardar troco|cofrinho|caixinha|porquinho|aplica[cç][aã]o (em|no|na)|transfer[eê]ncia entre contas|mesma titularidade/i;
function isSelf(desc,owner){
  if(!owner||!owner.first||!owner.last)return false;
  const d=fold(desc);
  if(!/pix|transfer|ted\b|doc\b|recebid|enviad/.test(d))return false;
  const w=d.split(/[^a-z]+/);
  return w.includes(owner.first)&&w.includes(owner.last);
}
function ownerFrom(name){const t=fold(name).split(/[^a-z]+/).filter(x=>x.length>1&&!/^(da|de|do|das|dos)$/.test(x));return t.length>=2?{first:t[0],last:t[t.length-1]}:null}
function catOf(desc,amount,hint,rules,owner){
  const k=normKey(desc);
  if(rules&&rules[k])return rules[k];
  if(/^rendimentos?\b|rendimento (da|do|de) (reserva|cofrinho|caixinha|conta)/i.test(String(desc).trim()))return 'Rendimentos';
  if(INTERNAL.test(String(desc).trim())||isSelf(desc,owner))return 'Entre contas';
  if(hint){for(const [re,c] of PG)if(re.test(hint))return c}
  for(const [re,c] of KW)if(re.test(desc))return c;
  return amount>0?'Receitas':'Outros';
}
function instOf(desc){const m=String(desc).match(/(?:parcela\s*)?(\d{1,2})\s*\/\s*(\d{1,2})\s*$/i)||String(desc).match(/parcela\s*(\d{1,2})\s*de\s*(\d{1,2})/i);if(m&&+m[1]>=1&&+m[2]>1&&+m[1]<=+m[2])return{n:+m[1],of:+m[2]};return null}
return{CATN,KW,PG,normKey,titleCase,cleanDesc,bankColor,catOf,instOf,ownerFrom,isSelf,fold};
});
