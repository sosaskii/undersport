// Under Sport Chlef : création d'un compte client par numéro de téléphone et mot de passe.
// Publique (pas de session à l'inscription) : entrées vérifiées, tentatives limitées par adresse IP.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGINES = ['https://undersportchlef.cloud', 'https://www.undersportchlef.cloud'];
const DOMAINE = 'clients.undersportchlef.cloud';

function cleSecrete(): string {
  try {
    const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    if (typeof k.default === 'string') return k.default;
    const v = Object.values(k)[0];
    if (typeof v === 'string') return v;
  } catch (_) { /* ancien format de clé */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}
const admin = createClient(Deno.env.get('SUPABASE_URL')!, cleSecrete(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

function cors(req: Request): Record<string, string> {
  const o = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGINES.includes(o) ? o : ORIGINES[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}
function rep(req: Request, status: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } });
}
function telephone(v: unknown): string | null {
  let t = String(v ?? '').replace(/\D/g, '');
  if (/^00213[5-7]\d{8}$/.test(t)) t = '0' + t.slice(5);
  else if (/^213[5-7]\d{8}$/.test(t)) t = '0' + t.slice(3);
  else if (/^[5-7]\d{8}$/.test(t)) t = '0' + t;
  return /^0[5-7]\d{8}$/.test(t) ? t : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return rep(req, 405, { erreur: 'methode' });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch (_) { return rep(req, 400, { erreur: 'requete' }); }
  const tel = telephone(b?.telephone);
  const nom = String(b?.nom ?? '').trim().replace(/\s+/g, ' ');
  const mdp = String(b?.mot_de_passe ?? '');
  const parrain = String(b?.parrain ?? '').trim().toUpperCase().slice(0, 12);
  if (!tel) return rep(req, 400, { erreur: 'telephone' });
  if (nom.length < 2 || nom.length > 60) return rep(req, 400, { erreur: 'nom' });
  if (mdp.length < 8 || mdp.length > 72) return rep(req, 400, { erreur: 'mot_de_passe' });

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'inconnue';
  const depuis = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await admin.from('inscriptions_ip').select('*', { count: 'exact', head: true }).eq('ip', ip).gte('quand', depuis);
  if ((count ?? 0) >= 6) return rep(req, 429, { erreur: 'trop_de_tentatives' });

  const { data: deja } = await admin.from('profils').select('id').eq('telephone', tel).maybeSingle();
  if (deja) return rep(req, 409, { erreur: 'deja_inscrit' });
  if (parrain) {
    const { data: p } = await admin.from('profils').select('id').eq('code_parrain', parrain).maybeSingle();
    if (!p) return rep(req, 400, { erreur: 'parrain' });
  }
  await admin.from('inscriptions_ip').insert({ ip });
  const { error } = await admin.auth.admin.createUser({
    email: `${tel}@${DOMAINE}`, password: mdp, email_confirm: true,
    user_metadata: { nom, telephone: tel, parrain },
  });
  if (error) {
    const m = (error.message ?? '').toLowerCase();
    if (/already|exist|duplicate|registered/.test(m)) return rep(req, 409, { erreur: 'deja_inscrit' });
    if (/password/.test(m)) return rep(req, 400, { erreur: 'mot_de_passe' });
    console.error('inscription', error.message);
    return rep(req, 500, { erreur: 'inscription' });
  }
  return rep(req, 200, { ok: true });
});
