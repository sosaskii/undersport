-- Under Sport Chlef : comptes clients, commandes envoyées sur WhatsApp et fidélité.
-- Les points ne bougent que par les fonctions ci-dessous ; le magasin confirme les achats.

create table public.profils (
  id uuid primary key references auth.users(id) on delete cascade,
  nom text not null check (char_length(nom) between 2 and 60),
  telephone text not null unique check (telephone ~ '^0[5-7][0-9]{8}$'),
  wilaya text check (wilaya is null or char_length(wilaya) <= 40),
  role text not null default 'client' check (role in ('client','admin')),
  code_parrain text not null unique,
  parrain_id uuid references public.profils(id) on delete set null,
  cree_le timestamptz not null default now()
);

create table public.recompenses (
  id integer generated always as identity primary key,
  nom text not null,
  description text,
  cout integer not null check (cout > 0),
  type text not null check (type in ('bon','livraison','cadeau','remise')),
  actif boolean not null default true,
  ordre integer not null default 0
);

create table public.bons (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.profils(id) on delete cascade,
  recompense_id integer not null references public.recompenses(id),
  code text not null unique,
  libelle text not null,
  cout integer not null,
  statut text not null default 'disponible' check (statut in ('disponible','utilise','annule')),
  cree_le timestamptz not null default now(),
  utilise_le timestamptz
);
create index bons_client on public.bons (client_id, statut);

create table public.commandes (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.profils(id) on delete cascade,
  articles jsonb not null default '[]'::jsonb,
  total_estime integer not null default 0,
  a_confirmer integer not null default 0,
  reception text not null check (reception in ('livraison','retrait')),
  wilaya text,
  bon_id bigint references public.bons(id) on delete set null,
  statut text not null default 'envoyee' check (statut in ('envoyee','confirmee','annulee')),
  montant integer,
  points integer not null default 0,
  origine text not null default 'site' check (origine in ('site','magasin')),
  cree_le timestamptz not null default now(),
  traitee_le timestamptz
);
create index commandes_client on public.commandes (client_id, statut);
create index commandes_statut on public.commandes (statut, cree_le desc);

create table public.mouvements (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.profils(id) on delete cascade,
  points integer not null,
  motif text not null check (motif in ('achat','bienvenue','retour','parrainage','filleul','echange','annulation','ajustement')),
  commande_id bigint references public.commandes(id) on delete set null,
  libelle text,
  vu boolean not null default false,
  cree_le timestamptz not null default now()
);
create index mouvements_client on public.mouvements (client_id, cree_le desc);

create table public.paniers (
  client_id uuid primary key references public.profils(id) on delete cascade,
  contenu jsonb not null default '[]'::jsonb check (pg_column_size(contenu) < 20000),
  maj_le timestamptz not null default now()
);

create table public.inscriptions_ip (
  ip text not null,
  quand timestamptz not null default now()
);
create index inscriptions_ip_quand on public.inscriptions_ip (ip, quand desc);

-- Règles de fidélité : une seule source, lue par la base et par le site.
create function public.fidelite_regles() returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'da_par_point', 100, 'bienvenue', 20, 'retour', 15, 'retour_jours', 45, 'parrain', 40, 'filleul', 20,
    'niveaux', jsonb_build_array(
      jsonb_build_object('nom', 'Bronze', 'seuil', 0, 'mult', 1),
      jsonb_build_object('nom', 'Argent', 'seuil', 20000, 'mult', 1.2),
      jsonb_build_object('nom', 'Or', 'seuil', 60000, 'mult', 1.4)))
$$;

create function public._code(n integer) returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, n)
$$;

create function public._niveau(p_achats integer) returns jsonb
language sql immutable set search_path = '' as $$
  with n as (
    select e->>'nom' as nom, (e->>'seuil')::int as seuil, (e->>'mult')::numeric as mult
    from jsonb_array_elements(public.fidelite_regles()->'niveaux') as t(e))
  select jsonb_build_object('nom', c.nom, 'mult', c.mult, 'seuil', c.seuil,
    'suivant', (select jsonb_build_object('nom', s.nom, 'seuil', s.seuil, 'mult', s.mult)
                from n s where s.seuil > p_achats order by s.seuil limit 1))
  from n c where c.seuil <= p_achats order by c.seuil desc limit 1
$$;

create function public._solde(p uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(points), 0)::int from public.mouvements where client_id = p
$$;

create function public._achats12(p uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(montant), 0)::int from public.commandes
  where client_id = p and statut = 'confirmee' and traitee_le > now() - interval '12 months'
$$;

create function public.est_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profils where id = (select auth.uid()) and role = 'admin')
$$;

-- Un profil par compte, créé avec le compte.
create function public.nouveau_profil() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nom text := btrim(coalesce(new.raw_user_meta_data->>'nom', ''));
  v_tel text := regexp_replace(coalesce(new.raw_user_meta_data->>'telephone', ''), '\D', '', 'g');
  v_parrain uuid;
  v_code text;
begin
  if v_tel ~ '^213[5-7][0-9]{8}$' then v_tel := '0' || substr(v_tel, 4); end if;
  if v_tel !~ '^0[5-7][0-9]{8}$' then raise exception 'telephone_invalide'; end if;
  if char_length(v_nom) < 2 then raise exception 'nom_invalide'; end if;
  select id into v_parrain from public.profils
  where code_parrain = upper(btrim(coalesce(new.raw_user_meta_data->>'parrain', '')));
  loop
    v_code := public._code(6);
    exit when not exists (select 1 from public.profils where code_parrain = v_code);
  end loop;
  insert into public.profils (id, nom, telephone, code_parrain, parrain_id)
  values (new.id, left(v_nom, 60), v_tel, v_code, v_parrain);
  return new;
end $$;

create trigger profil_a_la_creation after insert on auth.users
for each row execute function public.nouveau_profil();

-- Le client enregistre sa commande au moment où il l'envoie sur WhatsApp.
create function public.creer_commande(p_articles jsonb, p_reception text, p_wilaya text default null, p_bon bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_total int := 0; v_ac int := 0; v_q int; v_p int; v_id bigint;
  e jsonb; v_propre jsonb := '[]'::jsonb;
begin
  if v_uid is null or not exists (select 1 from public.profils where id = v_uid) then raise exception 'non_connecte'; end if;
  if p_articles is null or jsonb_typeof(p_articles) <> 'array'
     or jsonb_array_length(p_articles) not between 1 and 30 then raise exception 'panier_invalide'; end if;
  if p_reception is null or p_reception not in ('livraison', 'retrait') then raise exception 'reception_invalide'; end if;
  if (select count(*) from public.commandes where client_id = v_uid and statut = 'envoyee') >= 5 then raise exception 'trop_de_commandes'; end if;
  for e in select * from jsonb_array_elements(p_articles) loop
    v_q := case when e->>'qte' ~ '^[0-9]{1,2}$' then least(greatest((e->>'qte')::int, 1), 20) else 1 end;
    v_p := case when e->>'prix' ~ '^[0-9]{1,7}$' then (e->>'prix')::int end;
    if v_p is null then v_ac := v_ac + v_q; else v_total := v_total + v_p * v_q; end if;
    v_propre := v_propre || jsonb_build_object(
      'id', left(coalesce(e->>'id', ''), 120), 'nom', left(coalesce(e->>'nom', ''), 120),
      'taille', left(coalesce(e->>'taille', ''), 40), 'qte', v_q, 'prix', v_p,
      'indicatif', coalesce(e->>'indicatif', '') = 'true');
  end loop;
  if p_bon is not null and not exists (
    select 1 from public.bons where id = p_bon and client_id = v_uid and statut = 'disponible') then raise exception 'bon_invalide'; end if;
  insert into public.commandes (client_id, articles, total_estime, a_confirmer, reception, wilaya, bon_id)
  values (v_uid, v_propre, v_total, v_ac, p_reception,
          case when p_reception = 'livraison' then left(p_wilaya, 40) end, p_bon)
  returning id into v_id;
  delete from public.paniers where client_id = v_uid;
  return jsonb_build_object('id', v_id);
end $$;

create function public.annuler_ma_commande(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.commandes set statut = 'annulee', traitee_le = now()
  where id = p_id and client_id = auth.uid() and statut = 'envoyee';
  if not found then raise exception 'commande_introuvable'; end if;
end $$;

-- Confirmation par le magasin : c'est elle qui crédite les points.
create function public._valider(p_commande bigint, p_montant integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := public.fidelite_regles();
  c public.commandes;
  v_mult numeric; v_pts int; v_bonus int := 0; v_prec timestamptz; v_parrain uuid; v_prenom text;
begin
  select * into c from public.commandes where id = p_commande for update;
  if not found then raise exception 'commande_introuvable'; end if;
  if c.statut <> 'envoyee' then raise exception 'deja_traitee'; end if;
  if p_montant is null or p_montant < 0 or p_montant > 2000000 then raise exception 'montant_invalide'; end if;
  perform 1 from public.profils where id = c.client_id for update;
  v_mult := (public._niveau(public._achats12(c.client_id))->>'mult')::numeric;
  v_pts := floor((p_montant / (r->>'da_par_point')::int) * v_mult);
  select max(traitee_le) into v_prec from public.commandes where client_id = c.client_id and statut = 'confirmee';
  update public.commandes set statut = 'confirmee', montant = p_montant, traitee_le = now() where id = p_commande;
  if v_pts > 0 then
    insert into public.mouvements (client_id, points, motif, commande_id, libelle)
    values (c.client_id, v_pts, 'achat', p_commande, 'Achat confirmé par le magasin');
  end if;
  if p_montant > 0 then
    if v_prec is null then
      v_bonus := (r->>'bienvenue')::int;
      insert into public.mouvements (client_id, points, motif, commande_id, libelle)
      values (c.client_id, v_bonus, 'bienvenue', p_commande, 'Bonus de bienvenue');
      select parrain_id, split_part(nom, ' ', 1) into v_parrain, v_prenom from public.profils where id = c.client_id;
      if v_parrain is not null then
        insert into public.mouvements (client_id, points, motif, commande_id, libelle)
        values (c.client_id, (r->>'filleul')::int, 'filleul', p_commande, 'Bonus de parrainage');
        v_bonus := v_bonus + (r->>'filleul')::int;
        insert into public.mouvements (client_id, points, motif, libelle)
        values (v_parrain, (r->>'parrain')::int, 'parrainage', 'Premier achat de ' || v_prenom);
      end if;
    elsif v_prec > now() - make_interval(days => (r->>'retour_jours')::int) then
      v_bonus := (r->>'retour')::int;
      insert into public.mouvements (client_id, points, motif, commande_id, libelle)
      values (c.client_id, v_bonus, 'retour', p_commande, 'Bonus de retour');
    end if;
  end if;
  if c.bon_id is not null then
    update public.bons set statut = 'utilise', utilise_le = now() where id = c.bon_id and statut = 'disponible';
  end if;
  update public.commandes set points = v_pts + v_bonus where id = p_commande;
  return jsonb_build_object('points', v_pts + v_bonus, 'solde', public._solde(c.client_id));
end $$;

create function public.confirmer_commande(p_id bigint, p_montant integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then raise exception 'reserve_magasin'; end if;
  return public._valider(p_id, p_montant);
end $$;

create function public.annuler_commande(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin() then raise exception 'reserve_magasin'; end if;
  update public.commandes set statut = 'annulee', traitee_le = now() where id = p_id and statut = 'envoyee';
  if not found then raise exception 'deja_traitee'; end if;
end $$;

create function public.ajouter_achat(p_telephone text, p_montant integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_client uuid; v_nom text; v_id bigint;
begin
  if not public.est_admin() then raise exception 'reserve_magasin'; end if;
  select id, nom into v_client, v_nom from public.profils where telephone = regexp_replace(coalesce(p_telephone, ''), '\D', '', 'g');
  if v_client is null then raise exception 'client_introuvable'; end if;
  if p_montant is null or p_montant <= 0 then raise exception 'montant_invalide'; end if;
  insert into public.commandes (client_id, total_estime, reception, origine)
  values (v_client, p_montant, 'retrait', 'magasin') returning id into v_id;
  return public._valider(v_id, p_montant) || jsonb_build_object('nom', v_nom, 'id', v_id);
end $$;

-- Échange de points contre un bon, et retour en arrière tant que le bon n'a pas servi.
create function public.echanger(p_recompense integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); r public.recompenses; v_code text; v_id bigint;
begin
  perform 1 from public.profils where id = v_uid for update;
  if not found then raise exception 'non_connecte'; end if;
  select * into r from public.recompenses where id = p_recompense and actif;
  if not found then raise exception 'recompense_introuvable'; end if;
  if public._solde(v_uid) < r.cout then raise exception 'points_insuffisants'; end if;
  if (select count(*) from public.bons where client_id = v_uid and statut = 'disponible') >= 5 then raise exception 'trop_de_bons'; end if;
  loop
    v_code := 'US-' || public._code(5);
    exit when not exists (select 1 from public.bons where code = v_code);
  end loop;
  insert into public.bons (client_id, recompense_id, code, libelle, cout)
  values (v_uid, r.id, v_code, r.nom, r.cout) returning id into v_id;
  insert into public.mouvements (client_id, points, motif, libelle, vu)
  values (v_uid, -r.cout, 'echange', r.nom, true);
  return jsonb_build_object('id', v_id, 'code', v_code, 'libelle', r.nom, 'solde', public._solde(v_uid));
end $$;

create function public.annuler_bon(p_id bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); b public.bons;
begin
  perform 1 from public.profils where id = v_uid for update;
  select * into b from public.bons where id = p_id and client_id = v_uid and statut = 'disponible' for update;
  if not found then raise exception 'bon_introuvable'; end if;
  if exists (select 1 from public.commandes where bon_id = b.id and statut = 'envoyee') then raise exception 'bon_dans_une_commande'; end if;
  update public.bons set statut = 'annule' where id = b.id;
  insert into public.mouvements (client_id, points, motif, libelle, vu)
  values (v_uid, b.cout, 'annulation', 'Bon annulé : ' || b.libelle, true);
  return jsonb_build_object('solde', public._solde(v_uid));
end $$;

create function public.utiliser_bon(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bons;
begin
  if not public.est_admin() then raise exception 'reserve_magasin'; end if;
  update public.bons set statut = 'utilise', utilise_le = now()
  where code = upper(btrim(p_code)) and statut = 'disponible' returning * into b;
  if not found then raise exception 'bon_introuvable'; end if;
  return jsonb_build_object('libelle', b.libelle, 'code', b.code);
end $$;

create function public.marquer_vus() returns void
language sql security definer set search_path = '' as $$
  update public.mouvements set vu = true where client_id = auth.uid() and not vu
$$;

-- Tout l'espace client en un appel.
create function public._fiche(p uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'profil', (select jsonb_build_object('nom', nom, 'telephone', telephone, 'wilaya', wilaya, 'role', role,
                                         'code_parrain', code_parrain, 'cree_le', cree_le)
               from public.profils where id = p),
    'solde', public._solde(p),
    'achats_12m', public._achats12(p),
    'niveau', public._niveau(public._achats12(p)),
    'nouveaux', (select coalesce(sum(points), 0) from public.mouvements where client_id = p and not vu and points > 0),
    'bons', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'code', code, 'libelle', libelle, 'cout', cout,
                                                          'statut', statut, 'cree_le', cree_le) order by cree_le desc)
                      from (select * from public.bons where client_id = p and statut <> 'annule'
                            order by cree_le desc limit 12) b), '[]'::jsonb),
    'commandes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'statut', statut, 'articles', articles,
                                                               'total_estime', total_estime, 'a_confirmer', a_confirmer,
                                                               'montant', montant, 'points', points, 'origine', origine,
                                                               'cree_le', cree_le) order by cree_le desc)
                           from (select * from public.commandes where client_id = p
                                 order by cree_le desc limit 15) c), '[]'::jsonb),
    'mouvements', coalesce((select jsonb_agg(jsonb_build_object('points', points, 'motif', motif, 'libelle', libelle,
                                                                'cree_le', cree_le, 'vu', vu) order by cree_le desc, id desc)
                            from (select * from public.mouvements where client_id = p
                                  order by cree_le desc, id desc limit 25) m), '[]'::jsonb))
$$;

create function public.mon_compte() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists (select 1 from public.profils where id = v_uid) then raise exception 'non_connecte'; end if;
  return public._fiche(v_uid) || jsonb_build_object(
    'regles', public.fidelite_regles(),
    'recompenses', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nom', nom, 'description', description,
                                                                 'cout', cout, 'type', type) order by ordre, cout)
                             from public.recompenses where actif), '[]'::jsonb),
    'panier', (select contenu from public.paniers where client_id = v_uid));
end $$;

-- Page du magasin.
create function public.admin_commandes(p_statut text default 'envoyee', p_limite integer default 50) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin() then raise exception 'reserve_magasin'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'statut', c.statut, 'articles', c.articles, 'total_estime', c.total_estime, 'a_confirmer', c.a_confirmer,
      'reception', c.reception, 'wilaya', c.wilaya, 'montant', c.montant, 'points', c.points, 'origine', c.origine,
      'cree_le', c.cree_le, 'traitee_le', c.traitee_le,
      'client', jsonb_build_object('nom', p.nom, 'telephone', p.telephone,
                                   'niveau', public._niveau(public._achats12(p.id))->>'nom'),
      'bon', (select jsonb_build_object('code', b.code, 'libelle', b.libelle, 'statut', b.statut)
              from public.bons b where b.id = c.bon_id)) order by c.cree_le desc)
    from (select * from public.commandes where statut = p_statut
          order by cree_le desc limit least(greatest(p_limite, 1), 200)) c
    join public.profils p on p.id = c.client_id), '[]'::jsonb);
end $$;

create function public.admin_client(p_telephone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_client uuid;
begin
  if not public.est_admin() then raise exception 'reserve_magasin'; end if;
  select id into v_client from public.profils where telephone = regexp_replace(coalesce(p_telephone, ''), '\D', '', 'g');
  if v_client is null then raise exception 'client_introuvable'; end if;
  return public._fiche(v_client);
end $$;

-- Accès : lecture de ses propres lignes, le magasin lit tout, les écritures passent par les fonctions.
alter table public.profils enable row level security;
alter table public.recompenses enable row level security;
alter table public.bons enable row level security;
alter table public.commandes enable row level security;
alter table public.mouvements enable row level security;
alter table public.paniers enable row level security;
alter table public.inscriptions_ip enable row level security;

revoke all on public.profils, public.recompenses, public.bons, public.commandes, public.mouvements,
  public.paniers, public.inscriptions_ip from anon, authenticated;
grant select on public.profils, public.bons, public.commandes, public.mouvements to authenticated;
grant update (nom, wilaya) on public.profils to authenticated;
grant select on public.recompenses to anon, authenticated;
grant insert, update, delete on public.recompenses to authenticated;
grant select, insert, update, delete on public.paniers to authenticated;

create policy profils_lecture on public.profils for select to authenticated
  using (id = (select auth.uid()) or public.est_admin());
create policy profils_maj on public.profils for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy bons_lecture on public.bons for select to authenticated
  using (client_id = (select auth.uid()) or public.est_admin());
create policy commandes_lecture on public.commandes for select to authenticated
  using (client_id = (select auth.uid()) or public.est_admin());
create policy mouvements_lecture on public.mouvements for select to authenticated
  using (client_id = (select auth.uid()) or public.est_admin());
create policy recompenses_lecture on public.recompenses for select to anon, authenticated
  using (actif or public.est_admin());
create policy recompenses_magasin on public.recompenses for all to authenticated
  using (public.est_admin()) with check (public.est_admin());
create policy paniers_proprietaire on public.paniers for all to authenticated
  using (client_id = (select auth.uid())) with check (client_id = (select auth.uid()));

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.fidelite_regles() to anon, authenticated;
grant execute on function public.est_admin() to anon, authenticated;
grant execute on function
  public.creer_commande(jsonb, text, text, bigint), public.annuler_ma_commande(bigint),
  public.echanger(integer), public.annuler_bon(bigint), public.marquer_vus(), public.mon_compte(),
  public.confirmer_commande(bigint, integer), public.annuler_commande(bigint),
  public.ajouter_achat(text, integer), public.utiliser_bon(text),
  public.admin_commandes(text, integer), public.admin_client(text)
  to authenticated;

-- Récompenses de départ : environ 2,5 DA par point, soit 2,5 à 3,5 % des achats selon le niveau.
insert into public.recompenses (nom, description, cout, type, ordre) values
  ('Bon de 250 DA', 'À déduire de votre prochain achat.', 100, 'bon', 1),
  ('Bon de 500 DA', 'À déduire de votre prochain achat.', 200, 'bon', 2),
  ('Livraison offerte', 'Jusqu''à 600 DA de frais de livraison offerts.', 240, 'livraison', 3),
  ('Petit cadeau', 'Un accessoire offert par le magasin avec votre commande.', 300, 'cadeau', 4),
  ('Remise de 10 %', 'Sur un article, jusqu''à 1 500 DA de remise.', 600, 'remise', 5);
