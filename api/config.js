// Entrega ao navegador só a URL do Supabase e a chave pública (anon).
// A chave anon é feita para ficar no navegador: quem protege os dados são as regras RLS do banco.
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    url: process.env.SUPABASE_URL || '',
    anon: process.env.SUPABASE_ANON_KEY || '',
    ai: !!(process.env.AI_API_KEY || '').trim(),
  });
};
