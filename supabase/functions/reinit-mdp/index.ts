// Under Sport Chlef : le magasin donne un mot de passe provisoire à un client qui a oublié le sien.
// Réservée aux comptes du magasin : la session de l'appelant est vérifiée ici, puis son rôle.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGINES = ['https://undersportchlef.cloud', 'https://www.undersportchlef.cloud'];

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
function provisoire(): string {
  const a = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const o = new Uint32Array(10);
  crypto.getRandomValues(o);
  return Array.from(o, (n) => a[n % a.length]).join('');
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(req) });
  if (req.method !== 'POST') return rep(req, 405, { erreur: 'methode' });
  const jeton = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jeton) return rep(req, 401, { erreur: 'non_connecte' });
  const { data: u, error: e1 } = await admin.auth.getUser(jeton);
  if (e1 || !u?.user) return rep(req, 401, { erreur: 'non_connecte' });
  const { data: moi } = await admin.from('profils').select('role').eq('id', u.user.id).maybeSingle();
  if (moi?.role !== 'admin') return rep(req, 403, { erreur: 'reserve_magasin' });
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch (_) { return rep(req, 400, { erreur: 'requete' }); }
  const tel = telephone(b?.telephone);
  if (!tel) return rep(req, 400, { erreur: 'telephone' });
  const { data: cible } = await admin.from('profils').select('id, nom, role').eq('telephone', tel).maybeSingle();
  if (!cible) return rep(req, 404, { erreur: 'client_introuvable' });
  if (cible.role === 'admin' && cible.id !== u.user.id) return rep(req, 403, { erreur: 'compte_magasin' });
  const mdp = provisoire();
  const { error } = await admin.auth.admin.updateUserById(cible.id, { password: mdp });
  if (error) {
    console.error('reinit-mdp', error.message);
    return rep(req, 500, { erreur: 'echec' });
  }
  return rep(req, 200, { ok: true, nom: cible.nom, mot_de_passe: mdp });
});
