/* Under Sport Chlef : comptes clients et fidélité.
   S'ajoute à boutique.js (window.USC). Les comptes, les commandes et les points sont gardés chez Supabase ;
   sa bibliothèque (vendor/supabase.js) n'est chargée que pour un client connecté ou quand on ouvre « Mon compte ».
   Les règles de points sont celles de la base : elles arrivent avec le compte, les valeurs ci-dessous servent avant la connexion. */
(function () {
  'use strict';
  var USC = window.USC, nav = document.querySelector('.tete nav'), btPanier = document.getElementById('bt-panier');
  if (!USC || !nav || !btPanier || !window.HTMLDialogElement || !window.Promise) return;

  var URL_SB = 'https://qipavdbvzbfgvvhogylj.supabase.co';
  var CLE_SB = 'sb_publishable_SY0_NWBNb5QOY8hs9wIdSQ_bOWf3EuZ'; /* clé publique, prévue pour figurer dans la page */
  var DOMAINE = 'clients.undersportchlef.cloud', SITE = 'https://undersportchlef.cloud/';
  var K_SESSION = 'usc-session', K_APERCU = 'usc-compte', K_PARRAIN = 'usc-parrain', K_DEJA = 'usc-deja';
  var REGLES = {
    da_par_point: 100, bienvenue: 20, retour: 15, retour_jours: 45, parrain: 40, filleul: 20,
    niveaux: [{ nom: 'Bronze', seuil: 0, mult: 1 }, { nom: 'Argent', seuil: 20000, mult: 1.2 }, { nom: 'Or', seuil: 60000, mult: 1.4 }]
  };
  var RECOMPENSES = [{ id: 0, nom: 'Bon de 250 DA', cout: 100 }];
  var ERREURS = {
    points_insuffisants: "Vous n'avez pas encore assez de points.",
    trop_de_bons: "Vous avez déjà 5 bons disponibles. Utilisez-en un avant d'en créer un autre.",
    recompense_introuvable: "Cette récompense n'est plus proposée.",
    bon_dans_une_commande: 'Ce bon est joint à une commande en attente.',
    bon_introuvable: "Ce bon n'est plus disponible.",
    commande_introuvable: 'Cette commande ne peut plus être annulée.',
    nom_invalide: 'Indiquez votre nom et votre prénom.',
    non_connecte: 'Votre session a expiré. Reconnectez-vous.'
  };
  var INSCRIPTION = {
    deja_inscrit: 'Ce numéro a déjà un compte. Connectez-vous.',
    telephone: 'Numéro invalide : 10 chiffres, en commençant par 05, 06 ou 07.',
    nom: 'Indiquez votre nom et votre prénom.',
    mot_de_passe: 'Mot de passe : 8 caractères au minimum.',
    parrain: "Ce code parrain n'existe pas. Vérifiez-le ou laissez la case vide.",
    trop_de_tentatives: "Trop d'essais depuis cette connexion. Réessayez dans une heure."
  };
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var ICONE_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var ICONE_MOI = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.8 20c.9-3.6 3.8-5.4 7.2-5.4s6.3 1.8 7.2 5.4"/></svg>';

  var el = USC.el, da = USC.da, pluriel = USC.pluriel;
  var $ = function (id) { return document.getElementById(id); };
  var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function lire(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function ecrire(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} }
  function nb(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function pts(n) { return nb(n) + (Math.abs(n) > 1 ? ' points' : ' point'); }
  function fois(m) { return '×' + String(m).replace('.', ','); }
  function jour(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d.getDate() + ' ' + MOIS[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '');
  }
  function jourLong(d) { return d.getDate() + (d.getDate() === 1 ? 'er ' : ' ') + MOIS_LONGS[d.getMonth()]; }
  function telephone(v) {
    var t = String(v || '').replace(/\D/g, '');
    if (/^00213[5-7]\d{8}$/.test(t)) t = '0' + t.slice(5);
    else if (/^213[5-7]\d{8}$/.test(t)) t = '0' + t.slice(3);
    else if (/^[5-7]\d{8}$/.test(t)) t = '0' + t;
    return /^0[5-7]\d{8}$/.test(t) ? t : null;
  }
  function telJoli(t) { return String(t || '').replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4'); }
  function texteErreur(e) {
    var m = String((e && e.message) || '');
    if (e && e.inscription) return INSCRIPTION[e.inscription] || 'Inscription impossible pour le moment. Réessayez dans un instant.';
    if (ERREURS[m]) return ERREURS[m];
    if (/invalid login credentials/i.test(m)) return 'Numéro ou mot de passe incorrect.';
    if ((e && e.status === 429) || /rate limit|too many/i.test(m)) return "Trop d'essais. Réessayez dans quelques minutes.";
    if (/different from the old/i.test(m)) return "Choisissez un mot de passe différent de l'ancien.";
    if (/password/i.test(m)) return 'Ce mot de passe ne convient pas. Essayez-en un autre, de 8 caractères au minimum.';
    if (/fetch|network|reseau|load failed|delai/i.test(m)) return 'Connexion impossible. Vérifiez votre réseau, puis réessayez.';
    return 'Un problème est survenu. Réessayez dans un instant.';
  }

  /* État */
  var client = null, enChargement = null, reprise = null, compte = null, uid = null;
  var etat = 'invite'; /* invite, attente, echec ou client */
  var onglet = lire(K_DEJA) ? 'entrer' : 'creer';
  var aValider = 0, bonNeuf = '', banniere = 0, bonChoisi = '', retourPanier = false, dernierChargement = 0;
  var dernierEnvoi = null, minuterie = null, toastActuel = null;
  var dlg, corps, bouton, ptsEntete, pastille, bande = null;

  /* Supabase : chargé à la demande */
  function bibliotheque() {
    if (client) return Promise.resolve(client);
    if (!enChargement) enChargement = new Promise(function (ok, ko) {
      function pret() {
        try {
          client = window.supabase.createClient(URL_SB, CLE_SB, {
            auth: { storageKey: K_SESSION, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
          });
          client.auth.onAuthStateChange(function (evenement) { if (evenement === 'SIGNED_OUT') oublier(); });
          ok(client);
        } catch (e) { enChargement = null; ko(e); }
      }
      if (window.supabase && window.supabase.createClient) { pret(); return; }
      var s = document.createElement('script');
      s.src = 'vendor/supabase.js';
      s.onload = pret;
      s.onerror = function () { enChargement = null; ko(new Error('reseau')); };
      document.head.appendChild(s);
    });
    return enChargement;
  }
  function rpc(nom, params) {
    return bibliotheque().then(function (c) { return c.rpc(nom, params); }).then(function (r) {
      if (r.error) throw r.error;
      return r.data;
    });
  }
  function delai(ms) { return new Promise(function (_, ko) { setTimeout(function () { ko(new Error('delai')); }, ms); }); }

  /* Le compte */
  function regles() { return (compte && compte.regles) || REGLES; }
  function recompenses() {
    var l = compte && compte.recompenses && compte.recompenses.length ? compte.recompenses : RECOMPENSES;
    return l.slice().sort(function (a, b) { return a.cout - b.cout; });
  }
  function prenom() { return String(compte.profil.nom).split(' ')[0]; }
  function premier() {
    if (compte.nb_achats != null) return +compte.nb_achats === 0;
    return !(compte.commandes || []).some(function (k) { return k.statut === 'confirmee'; });
  }
  function retourLimite() {
    var source = compte.dernier_achat, m, fin;
    if (!source) {
      m = (compte.mouvements || []).filter(function (x) { return x.motif === 'achat'; })[0];
      source = m && m.cree_le;
    }
    if (!source) return null;
    fin = new Date(new Date(source).getTime() + regles().retour_jours * 864e5);
    return fin > new Date() ? fin : null;
  }
  function pointsPour(montant, mult) {
    return Math.floor(Math.floor((montant || 0) / regles().da_par_point) * Math.round(mult * 10) / 10);
  }
  function pointsEnAttente() {
    var s = 0;
    (compte.commandes || []).forEach(function (k) { if (k.statut === 'envoyee') s += pointsPour(k.total_estime, compte.niveau.mult); });
    return s;
  }
  function estimation(total) {
    var r = regles(), e = { base: pointsPour(total, compte ? compte.niveau.mult : 1), bonus: 0, motif: '' };
    if (total > 0) {
      if (!compte || premier()) { e.bonus = r.bienvenue; e.motif = 'de bienvenue'; }
      else if (retourLimite()) { e.bonus = r.retour; e.motif = 'de bonus retour'; }
    }
    e.total = e.base + e.bonus;
    return e;
  }
  function lireApercu() {
    try {
      var a = JSON.parse(lire(K_APERCU) || 'null');
      return a && typeof a.s === 'number' ? a : null;
    } catch (e) { return null; }
  }
  function garderApercu() { ecrire(K_APERCU, JSON.stringify({ s: compte.solde, d: compte.nouveaux > 0 })); }

  function charger() {
    return rpc('mon_compte').then(function (d) {
      compte = d;
      etat = 'client';
      dernierChargement = Date.now();
      garderApercu();
      majEntete();
      majPanier();
      return d;
    });
  }
  function reprendre() {
    if (reprise) return reprise;
    etat = 'attente';
    reprise = bibliotheque().then(function (c) { return c.auth.getSession(); }).then(function (r) {
      var s = r && r.data && r.data.session;
      if (r && r.error) throw r.error;
      if (!s) { ecrire(K_SESSION, null); oublier(); return null; }
      uid = s.user.id;
      return charger().then(apresConnexion);
    }).catch(function (e) {
      reprise = null;
      if (e && e.message === 'non_connecte') sortir(); else etat = 'echec';
    }).then(function () { if (dlg.open) rendre(); });
    return reprise;
  }
  function entrer(tel, mdp) {
    return bibliotheque().then(function (c) {
      return c.auth.signInWithPassword({ email: tel + '@' + DOMAINE, password: mdp });
    }).then(function (r) {
      if (r.error) throw r.error;
      uid = r.data.user.id;
      return charger();
    }).then(apresConnexion);
  }
  function apresConnexion() {
    ecrire(K_DEJA, '1');
    synchroniser();
    annoncer();
  }
  function oublier() {
    compte = null; uid = null; etat = 'invite'; reprise = null; bonChoisi = ''; dernierEnvoi = null;
    ecrire(K_APERCU, null);
    majEntete();
    majPanier();
    if (dlg && dlg.open) rendre();
  }
  function sortir() {
    var fin = function () { ecrire(K_SESSION, null); oublier(); };
    bibliotheque().then(function (c) { return c.auth.signOut({ scope: 'local' }); }).then(fin, fin);
  }

  /* Panier gardé sur le compte : on le retrouve sur un autre appareil */
  function ligneValide(l) { return l && typeof l.id === 'string' && l.c; }
  function synchroniser() {
    var local = USC.lire(), serveur = compte && Array.isArray(compte.panier) ? compte.panier.filter(ligneValide) : [];
    if (!local.length && serveur.length) { dernierEnvoi = JSON.stringify(serveur); USC.remplacer(serveur); }
    else if (local.length) envoyerPanier();
    else dernierEnvoi = '[]';
  }
  function envoyerPanier() {
    if (!compte || !client || !uid) return;
    var contenu = USC.lire(), texte = JSON.stringify(contenu);
    if (texte === dernierEnvoi) return;
    dernierEnvoi = texte;
    var rate = function () { dernierEnvoi = null; };
    client.from('paniers').upsert({ client_id: uid, contenu: contenu, maj_le: new Date().toISOString() })
      .then(function (r) { if (r && r.error) rate(); }, rate);
  }

  /* En-tête et annonces */
  function majEntete(apercu) {
    var a = compte ? { s: compte.solde, d: compte.nouveaux > 0 } : apercu || null;
    ptsEntete.hidden = !a;
    if (a) ptsEntete.firstChild.nodeValue = nb(a.s);
    pastille.hidden = !(a && a.d);
    bouton.setAttribute('aria-label', a ? 'Mon compte, ' + pts(a.s) : 'Mon compte : me connecter ou créer un compte');
    majBande(a);
  }
  function majBande(a) {
    var cible = $('arrivages'), r = regles(), rec = recompenses()[0], suivante, contenu;
    if (!cible || !cible.parentNode) return;
    if (!bande) {
      bande = el('aside', { classe: 'fid-bande', id: 'fidelite', 'aria-label': 'Programme de fidélité' });
      bande.addEventListener('click', function (e) { if (e.target.closest('button')) ouvrir(); });
      cible.parentNode.insertBefore(bande, cible);
    }
    if (compte) {
      suivante = recompenses().filter(function (x) { return x.cout > compte.solde; })[0];
      contenu = [
        el('strong', { texte: pts(compte.solde) + ' sur votre compte' }),
        el('span', { texte: suivante ? 'Encore ' + pts(suivante.cout - compte.solde) + ' avant : ' + suivante.nom + '.' : 'Toutes les récompenses sont à votre portée.' }),
        el('button', { type: 'button', classe: 'btn', texte: 'Voir mon compte' })
      ];
    } else if (a) {
      contenu = [el('strong', { texte: pts(a.s) + ' sur votre compte' }), el('span'), el('button', { type: 'button', classe: 'btn', texte: 'Voir mon compte' })];
    } else {
      contenu = [
        el('strong', { texte: 'Vos achats vous rapportent des points' }),
        el('span', { texte: '1 point tous les ' + da(r.da_par_point) + ". " + rec.cout + ' points = ' + rec.nom + '.' }),
        el('button', { type: 'button', classe: 'btn', texte: lire(K_DEJA) ? 'Me connecter' : 'Créer mon compte' })
      ];
    }
    bande.textContent = '';
    bande.appendChild(el('div', { classe: 'bloc' }, contenu));
  }
  function toast(texte, suite) {
    fermerToast();
    var t = el('button', { type: 'button', classe: 'usc-toast', texte: texte });
    t.addEventListener('click', function () { fermerToast(); if (suite) suite(); });
    document.body.appendChild(t);
    toastActuel = t;
    setTimeout(function () { if (toastActuel === t) fermerToast(); }, 9000);
  }
  function fermerToast() { if (toastActuel) { toastActuel.remove(); toastActuel = null; } }
  function annoncer() {
    if (!compte || !(compte.nouveaux > 0) || dlg.open || ($('panier') && $('panier').open)) return;
    toast('+' + pts(compte.nouveaux) + ' sur votre compte. Voir mes points', function () { ouvrir(); });
  }
  function preparerBanniere() {
    if (!compte || !(compte.nouveaux > 0)) return;
    banniere = compte.nouveaux;
    compte.nouveaux = 0;
    garderApercu();
    majEntete();
    rpc('marquer_vus').catch(function () {});
  }

  /* Tiroir « Mon compte » */
  function construire() {
    var x = el('button', { type: 'button', classe: 'tr-x', 'aria-label': 'Fermer mon compte' });
    x.innerHTML = ICONE_X;
    x.addEventListener('click', function () { dlg.close(); });
    corps = el('div', { classe: 'tr-corps cp-corps' });
    dlg = el('dialog', { classe: 'tiroir', id: 'compte', 'aria-labelledby': 'cp-titre' }, [
      el('div', { classe: 'tr-tete' }, [el('h2', { id: 'cp-titre', texte: 'Mon compte' }), x]),
      corps
    ]);
    document.body.appendChild(dlg);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', function () {
      banniere = 0; aValider = 0; bonNeuf = '';
      if (retourPanier) { retourPanier = false; USC.ouvrir(); }
    });
    corps.addEventListener('click', clics);
    corps.addEventListener('submit', envois);
    corps.addEventListener('input', function (e) { if (e.target.classList) e.target.classList.remove('manque'); });
  }
  function ouvrir(o) {
    var panier = $('panier');
    if (o) onglet = o;
    if (panier && panier.open) panier.close();
    fermerToast();
    preparerBanniere();
    if (etat === 'invite' && lire(K_SESSION)) reprendre();
    else if (etat === 'invite') bibliotheque().catch(function () {});
    rendre();
    if (!dlg.open) dlg.showModal();
    corps.scrollTop = 0;
  }
  function rendre() {
    var vue = etat === 'client' && compte ? vueClient() : etat === 'attente' ? [el('p', { classe: 'cp-attente', texte: 'Chargement de votre compte…' })] : etat === 'echec' ? vueEchec() : vueInvite();
    var haut = corps.scrollTop, ouverts = [].map.call(corps.querySelectorAll('details[open]'), function (d) { return d.id; });
    corps.textContent = '';
    vue.forEach(function (n) { if (n) corps.appendChild(n); });
    ouverts.forEach(function (id) { var d = id && $(id); if (d) d.open = true; });
    corps.scrollTop = haut;
  }
  function barre(pct) {
    var i = document.createElement('i');
    i.style.width = Math.max(0, Math.min(100, pct)) + '%';
    return i;
  }
  function champ(id, libelle, props, aide) {
    var i = el('input', props);
    i.id = id;
    return el('div', { classe: 'champ' }, [el('label', { 'for': id, texte: libelle }), i, aide ? el('p', { classe: 'cp-aide', texte: aide }) : null]);
  }
  function champMdp(id, libelle, auto, aide) {
    return el('div', { classe: 'champ' }, [
      el('label', { 'for': id, texte: libelle }),
      el('div', { classe: 'cp-mdp' }, [
        el('input', { type: 'password', id: id, name: 'mdp', autocomplete: auto, maxLength: 72 }),
        el('button', { type: 'button', 'data-a': 'voir', 'aria-controls': id, texte: 'Afficher' })
      ]),
      aide ? el('p', { classe: 'cp-aide', texte: aide }) : null
    ]);
  }
  function dire(f, texte, bien) {
    var p = f && f.querySelector('.cp-alerte, .cp-ok');
    if (!p) return;
    p.className = bien ? 'cp-ok' : 'cp-alerte';
    p.textContent = texte || '';
  }
  function refuser(f, c, texte) {
    dire(f, texte);
    c.classList.add('manque');
    c.focus();
  }
  function occupe(f, oui) {
    var b = f.querySelector('[type="submit"]');
    if (!b) return;
    if (oui) { b.dataset.t = b.textContent; b.textContent = 'Un instant…'; b.disabled = true; }
    else { b.textContent = b.dataset.t || b.textContent; b.disabled = false; }
  }

  /* Visiteur */
  function vueInvite() {
    var r = regles(), rec = recompenses()[0], creer = onglet === 'creer';
    return [
      el('div', { classe: 'cp-accroche' }, [
        el('p', { classe: 'cp-sur', texte: 'Programme de fidélité' }),
        el('h3', { texte: 'Vos achats vous rapportent des points' }),
        el('ul', null, [
          el('li', { texte: '1 point tous les ' + da(r.da_par_point) + " d'achat" }),
          el('li', { texte: rec.cout + ' points = ' + rec.nom }),
          el('li', { texte: '+' + pts(r.bienvenue) + ' offerts à votre premier achat' })
        ])
      ]),
      el('div', { classe: 'cp-onglets', role: 'tablist' }, [
        el('button', { type: 'button', role: 'tab', 'data-a': 'onglet', 'data-o': 'creer', 'aria-selected': String(creer), texte: 'Créer un compte' }),
        el('button', { type: 'button', role: 'tab', 'data-a': 'onglet', 'data-o': 'entrer', 'aria-selected': String(!creer), texte: 'Me connecter' })
      ]),
      creer ? formCreer() : formEntrer()
    ];
  }
  function formCreer() {
    return el('form', { classe: 'cp-form', id: 'cp-creer', noValidate: true }, [
      champ('cp-nom', 'Nom et prénom', { type: 'text', name: 'nom', autocomplete: 'name', maxLength: 60 }),
      champ('cp-tel', 'Numéro de téléphone', { type: 'tel', name: 'tel', autocomplete: 'tel', inputmode: 'tel', placeholder: '05 55 12 34 56', maxLength: 20 }),
      champMdp('cp-mdp', 'Mot de passe', 'new-password', '8 caractères au minimum.'),
      champ('cp-parrain', 'Code parrain (facultatif)', { type: 'text', name: 'parrain', autocomplete: 'off', autocapitalize: 'characters', maxLength: 12, value: lire(K_PARRAIN) || '' }),
      el('p', { classe: 'cp-alerte', role: 'alert' }),
      el('button', { type: 'submit', classe: 'btn', texte: 'Créer mon compte' }),
      el('p', { classe: 'cp-note', texte: 'Le magasin enregistre votre nom et votre numéro pour suivre vos commandes et vos points.' })
    ]);
  }
  function formEntrer() {
    var aide = "Bonjour Under Sport Chlef, j'ai oublié le mot de passe de mon compte fidélité.";
    return el('form', { classe: 'cp-form', id: 'cp-entrer', noValidate: true }, [
      champ('cp-tel', 'Numéro de téléphone', { type: 'tel', name: 'tel', autocomplete: 'username', inputmode: 'tel', placeholder: '05 55 12 34 56', maxLength: 20 }),
      champMdp('cp-mdp', 'Mot de passe', 'current-password'),
      el('p', { classe: 'cp-alerte', role: 'alert' }),
      el('button', { type: 'submit', classe: 'btn', texte: 'Me connecter' }),
      el('details', { classe: 'cp-oubli' }, [
        el('summary', { texte: 'Mot de passe oublié ?' }),
        el('p', { texte: 'Écrivez au magasin : il vous donne un mot de passe provisoire, à changer ensuite dans votre profil.' }),
        el('a', { classe: 'cp-lien', href: 'https://wa.me/' + USC.whatsapp + '?text=' + encodeURIComponent(aide), target: '_blank', rel: 'noopener', texte: 'Écrire au magasin sur WhatsApp' })
      ])
    ]);
  }
  function vueEchec() {
    return [
      el('p', { classe: 'cp-attente', texte: 'Connexion impossible pour le moment. Vérifiez votre réseau.' }),
      el('button', { type: 'button', classe: 'btn btn-clair cp-large', 'data-a': 'reessayer', texte: 'Réessayer' })
    ];
  }

  /* Client connecté */
  function vueClient() {
    var c = compte, r = regles(), solde = c.solde, liste = recompenses(), nv = c.niveau, achats = c.achats_12m || 0;
    var suivante = liste.filter(function (x) { return x.cout > solde; })[0] || null;
    var offertes = liste.filter(function (x) { return x.cout <= solde; });
    var meilleure = offertes[offertes.length - 1] || null;
    var pct = suivante ? Math.max(solde > 0 ? 4 : 0, Math.round(solde / suivante.cout * 100)) : 100;
    var attente = pointsEnAttente(), limite = retourLimite(), bons = c.bons || [], code = c.profil.code_parrain;
    var invitation = 'Je commande chez Under Sport Chlef. Crée ton compte avec mon code ' + code + ' et reçois ' + pts(r.filleul + r.bienvenue) + ' à ton premier achat : ' + SITE + '?parrain=' + code;
    var infos = [];
    if (banniere > 0) infos.push(el('p', { classe: 'cp-info fort' }, [el('b', { texte: '+' + pts(banniere) }), ' depuis votre dernière visite.']));
    if (attente > 0) infos.push(el('p', { classe: 'cp-info', texte: 'En attente : environ ' + pts(attente) + ', crédités dès que le magasin confirme votre achat.' }));
    if (premier()) infos.push(el('p', { classe: 'cp-info', texte: 'Premier achat : +' + pts(r.bienvenue) + ' de bienvenue.' }));
    else if (limite) infos.push(el('p', { classe: 'cp-info', texte: 'Bonus retour : +' + pts(r.retour) + ' si vous rachetez avant le ' + jourLong(limite) + '.' }));

    return [
      el('div', { classe: 'cp-carte' }, [
        el('div', { classe: 'cp-carte-haut' }, [
          el('span', { texte: 'Bonjour ' + prenom() }),
          el('span', { classe: 'cp-niveau', texte: 'Niveau ' + nv.nom + (nv.mult > 1 ? ' · points ' + fois(nv.mult) : '') })
        ]),
        el('p', { classe: 'cp-solde', id: 'cp-solde' }, [nb(solde), el('small', { texte: solde > 1 ? 'points' : 'point' })]),
        el('div', { classe: 'cp-barre', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.min(100, pct), 'aria-label': 'Avancement vers la prochaine récompense' }, [barre(pct)]),
        el('p', { id: 'cp-suivante', texte: suivante ? 'Encore ' + pts(suivante.cout - solde) + ' avant : ' + suivante.nom + '.' : 'Toutes les récompenses sont à votre portée.' }),
        meilleure && suivante ? el('p', { classe: 'cp-doux', texte: 'Vous pouvez déjà échanger : ' + meilleure.nom + '.' }) : null
      ])
    ].concat(infos, [
      el('section', { classe: 'cp-section', id: 'cp-recompenses' }, [el('h3', { texte: 'Récompenses' })].concat(
        liste.map(function (x) { return ligneRecompense(x, solde); }),
        [el('p', { classe: 'cp-alerte', role: 'alert' })]
      )),
      bons.length ? el('section', { classe: 'cp-section', id: 'cp-bons' }, [
        el('h3', { texte: 'Mes bons' }),
        el('p', { texte: 'Donnez le code au magasin, ou joignez le bon à votre commande dans le panier.' })
      ].concat(bons.map(ligneBon), [el('p', { classe: 'cp-alerte', role: 'alert' })])) : null,
      el('section', { classe: 'cp-section', id: 'cp-niveau' }, [
        el('h3', { texte: 'Mon niveau' }),
        el('ul', { classe: 'cp-niveaux' }, r.niveaux.map(function (n) {
          return el('li', n.nom === nv.nom ? { 'aria-current': 'true' } : null, [el('b', { texte: n.nom }), n.seuil ? 'dès ' + da(n.seuil) : 'au départ', el('br'), 'points ' + fois(n.mult)]);
        })),
        nv.suivant ? el('div', { classe: 'cp-barre' }, [barre(Math.round(achats / nv.suivant.seuil * 100))]) : null,
        el('p', {
          texte: nv.suivant ? da(achats) + " d'achats sur 12 mois. Encore " + da(nv.suivant.seuil - achats) + ' pour passer ' + nv.suivant.nom + ' (points ' + fois(nv.suivant.mult) + ').'
            : 'Vous êtes au niveau le plus haut : vos points sont multipliés par ' + String(nv.mult).replace('.', ',') + '.'
        })
      ]),
      el('section', { classe: 'cp-section', id: 'cp-parrainage' }, [
        el('h3', { texte: 'Parrainage' }),
        el('p', { texte: '+' + pts(r.parrain) + ' pour vous et +' + pts(r.filleul) + ' pour votre ami, à son premier achat confirmé.' }),
        el('div', { classe: 'cp-code' }, [
          el('strong', { texte: code }),
          el('button', { type: 'button', classe: 'btn btn-clair cp-mini', 'data-a': 'copier', 'data-v': code, texte: 'Copier' })
        ]),
        el('a', { classe: 'btn cp-large', href: 'https://wa.me/?text=' + encodeURIComponent(invitation), target: '_blank', rel: 'noopener', texte: 'Inviter un ami sur WhatsApp' }),
        c.filleuls > 0 ? el('p', { texte: pluriel(c.filleuls, 'ami') + (c.filleuls > 1 ? ' inscrits' : ' inscrit') + ' avec votre code.' }) : null
      ]),
      el('div', { classe: 'cp-plis' }, [
        pli('cp-p-cmd', 'Mes commandes' + (c.commandes.length ? ' (' + c.commandes.length + ')' : ''),
          (c.commandes.length ? c.commandes.map(ligneCommande) : [el('p', { classe: 'cp-note', texte: 'Aucune commande pour le moment.' })]).concat([el('p', { classe: 'cp-alerte', role: 'alert' })])),
        pli('cp-p-mvt', 'Historique des points',
          c.mouvements.length ? c.mouvements.map(ligneMouvement) : [el('p', { classe: 'cp-note', texte: "Vos points s'affichent ici dès votre premier achat confirmé." })]),
        pli('cp-p-regles', 'Comment ça marche', [listeRegles()]),
        pli('cp-p-profil', 'Mon profil', profil())
      ])
    ]);
  }
  function pli(id, titre, enfants) {
    return el('details', { classe: 'cp-pli', id: id }, [el('summary', { texte: titre }), el('div', null, enfants)]);
  }
  function ligneRecompense(x, solde) {
    var pret = solde >= x.cout, bas;
    if (aValider === x.id) {
      bas = [
        el('button', { type: 'button', classe: 'btn cp-mini', 'data-a': 'echanger', 'data-id': x.id, texte: 'Confirmer : −' + pts(x.cout) }),
        el('button', { type: 'button', classe: 'cp-lien', 'data-a': 'renoncer', texte: 'Annuler' })
      ];
    } else if (pret) {
      bas = [el('button', { type: 'button', classe: 'btn cp-mini', 'data-a': 'choisir', 'data-id': x.id, texte: 'Échanger' })];
    } else {
      bas = [el('div', { classe: 'cp-barre' }, [barre(Math.round(solde / x.cout * 100))]), el('span', { classe: 'cp-reste', texte: 'Encore ' + pts(x.cout - solde) })];
    }
    return el('div', { classe: 'cp-rec' + (pret ? ' pret' : '') }, [
      el('div', { classe: 'cp-rec-haut' }, [el('span', { classe: 'cp-rec-nom', texte: x.nom }), el('span', { classe: 'cp-rec-cout', texte: pts(x.cout) })]),
      x.description ? el('p', { classe: 'cp-rec-desc', texte: x.description }) : null,
      el('div', { classe: 'cp-rec-bas' }, bas)
    ]);
  }
  function ligneBon(b) {
    var dispo = b.statut === 'disponible';
    return el('div', { classe: 'cp-bon' + (dispo ? '' : ' passe') + (b.code === bonNeuf ? ' neuf' : '') }, [
      el('span', { classe: 'cp-bon-code', texte: b.code }),
      el('span', { classe: 'cp-bon-nom', texte: b.libelle }),
      el('span', { classe: 'cp-bon-etat', texte: !dispo ? 'Utilisé' : b.en_commande ? 'Joint à une commande en attente' : 'Disponible' }),
      dispo && !b.en_commande ? el('button', { type: 'button', classe: 'cp-lien', 'data-a': 'rendre-bon', 'data-id': b.id, texte: 'Annuler ce bon et récupérer ' + pts(b.cout) }) : null
    ]);
  }
  function ligneCommande(k) {
    var faite = k.statut === 'confirmee';
    var lignes = (k.articles || []).map(function (a) { return el('li', { texte: (a.qte > 1 ? a.qte + ' × ' : '') + a.nom + (a.taille ? ', ' + a.taille : '') }); });
    var montant = faite && k.montant != null ? 'Montant : ' + da(k.montant) : k.total_estime ? 'Total estimé : ' + da(k.total_estime) : '';
    return el('div', { classe: 'cp-cmd' }, [
      el('div', { classe: 'cp-cmd-haut' }, [
        el('span', { texte: (k.origine === 'magasin' ? 'Achat en magasin' : 'Commande n° ' + k.id) + ' · ' + jour(k.cree_le) }),
        el('span', { classe: 'cp-etat' + (faite ? ' ok' : ''), texte: faite ? 'Confirmée' + (k.points ? ' · +' + nb(k.points) + ' pts' : '') : k.statut === 'annulee' ? 'Annulée' : 'En attente' })
      ]),
      lignes.length ? el('ul', null, lignes) : null,
      montant ? el('p', { texte: montant }) : null,
      k.statut === 'envoyee' ? el('button', { type: 'button', classe: 'cp-lien', 'data-a': 'annuler-cmd', 'data-id': k.id, texte: 'Annuler cette commande' }) : null
    ]);
  }
  function ligneMouvement(m) {
    var texte = m.motif === 'echange' ? 'Échange : ' + (m.libelle || 'bon') : m.libelle || 'Points';
    return el('div', { classe: 'cp-mvt' }, [
      el('b', { classe: m.points < 0 ? 'moins' : '', texte: (m.points < 0 ? '−' : '+') + nb(Math.abs(m.points)) }),
      el('span', { texte: texte }),
      el('time', { texte: jour(m.cree_le) })
    ]);
  }
  function listeRegles() {
    var r = regles();
    return el('ul', { classe: 'cp-regles' }, [
      '1 point tous les ' + da(r.da_par_point) + " d'achat. Les points arrivent quand le magasin confirme votre achat.",
      r.niveaux.slice(1).map(function (n) { return n.nom + ' dès ' + da(n.seuil) + " d'achats sur 12 mois : points " + fois(n.mult); }).join('. ') + '.',
      'Premier achat : +' + pts(r.bienvenue) + '. Nouvel achat dans les ' + r.retour_jours + ' jours : +' + pts(r.retour) + '.',
      'Parrainage : +' + pts(r.parrain) + ' pour vous et +' + pts(r.filleul) + ' pour votre ami, à son premier achat.',
      'Échangez vos points contre un bon, puis donnez son code au magasin ou joignez-le à votre commande.'
    ].map(function (t) { return el('li', { texte: t }); }));
  }
  function profil() {
    var p = compte.profil, sel = el('select', { id: 'cp-wilaya', name: 'wilaya' }), source = $('cmd-wilaya');
    sel.appendChild(el('option', { value: '', texte: 'Non précisée' }));
    if (source) [].forEach.call(source.options, function (o) { if (o.value) sel.appendChild(el('option', { value: o.value, texte: o.textContent })); });
    sel.value = p.wilaya || '';
    if (sel.selectedIndex < 0) sel.selectedIndex = 0;
    return [
      el('p', { classe: 'cp-note', texte: 'Numéro du compte : ' + telJoli(p.telephone) + '.' }),
      el('form', { classe: 'cp-form', id: 'cp-profil', noValidate: true }, [
        champ('cp-nom', 'Nom et prénom', { type: 'text', name: 'nom', autocomplete: 'name', maxLength: 60, value: p.nom }),
        el('div', { classe: 'champ' }, [el('label', { 'for': 'cp-wilaya', texte: 'Wilaya' }), sel]),
        el('p', { classe: 'cp-alerte', role: 'alert' }),
        el('button', { type: 'submit', classe: 'btn btn-clair', texte: 'Enregistrer' })
      ]),
      el('form', { classe: 'cp-form', id: 'cp-change', noValidate: true }, [
        champMdp('cp-mdp2', 'Nouveau mot de passe', 'new-password', '8 caractères au minimum.'),
        el('p', { classe: 'cp-alerte', role: 'alert' }),
        el('button', { type: 'submit', classe: 'btn btn-clair', texte: 'Changer le mot de passe' })
      ]),
      el('button', { type: 'button', classe: 'cp-lien cp-sortir', 'data-a': 'sortir', texte: 'Me déconnecter' })
    ];
  }

  /* Actions */
  function action(b, promesse) {
    var zone = b.closest('.cp-section, .cp-pli'), id = zone && zone.id;
    b.disabled = true;
    dire(zone, '');
    return promesse.catch(function (e) {
      if (e && e.message === 'non_connecte') { sortir(); return; }
      if (document.body.contains(b)) b.disabled = false;
      dire(id ? $(id) : null, texteErreur(e));
    });
  }
  function copier(b) {
    var v = b.dataset.v, fini = function () { b.textContent = 'Copié'; setTimeout(function () { b.textContent = 'Copier'; }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(v).then(fini, function () {}); return; }
    var t = el('textarea', { value: v });
    dlg.appendChild(t);
    t.select();
    try { document.execCommand('copy'); fini(); } catch (e) {}
    t.remove();
  }
  function clics(e) {
    var b = e.target.closest('[data-a]'), a, id, c, tel;
    if (!b) return;
    a = b.dataset.a;
    id = +b.dataset.id;
    if (a === 'onglet') {
      tel = $('cp-tel') ? $('cp-tel').value : '';
      onglet = b.dataset.o;
      rendre();
      if ($('cp-tel')) $('cp-tel').value = tel;
      c = corps.querySelector('[role="tab"][aria-selected="true"]');
      if (c) c.focus();
    } else if (a === 'voir') {
      c = $(b.getAttribute('aria-controls'));
      if (c) { c.type = c.type === 'password' ? 'text' : 'password'; b.textContent = c.type === 'password' ? 'Afficher' : 'Masquer'; }
    } else if (a === 'choisir') { aValider = id; rendre(); }
    else if (a === 'renoncer') { aValider = 0; rendre(); }
    else if (a === 'echanger') {
      action(b, rpc('echanger', { p_recompense: id }).then(function (d) {
        aValider = 0;
        bonNeuf = d.code;
        return charger();
      }).then(function () {
        rendre();
        var n = corps.querySelector('.cp-bon.neuf');
        if (n && n.scrollIntoView) n.scrollIntoView({ block: 'center', behavior: calme ? 'auto' : 'smooth' });
      }));
    } else if (a === 'rendre-bon') action(b, rpc('annuler_bon', { p_id: id }).then(charger).then(rendre));
    else if (a === 'annuler-cmd') action(b, rpc('annuler_ma_commande', { p_id: id }).then(charger).then(rendre));
    else if (a === 'copier') copier(b);
    else if (a === 'sortir') sortir();
    else if (a === 'reessayer') { reprise = null; reprendre(); rendre(); }
  }
  function termine() {
    if (retourPanier) { dlg.close(); return; }
    preparerBanniere();
    rendre();
    corps.scrollTop = 0;
  }
  function envois(e) {
    var f = e.target, v = f.elements, nom, tel, mdp;
    e.preventDefault();
    if (f.id === 'cp-creer') {
      nom = v.nom.value.trim().replace(/\s+/g, ' ');
      tel = telephone(v.tel.value);
      mdp = v.mdp.value;
      if (nom.length < 2) return refuser(f, v.nom, INSCRIPTION.nom);
      if (!tel) return refuser(f, v.tel, INSCRIPTION.telephone);
      if (mdp.length < 8) return refuser(f, v.mdp, INSCRIPTION.mot_de_passe);
      occupe(f, true);
      dire(f, '');
      fetch(URL_SB + '/functions/v1/inscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CLE_SB },
        body: JSON.stringify({ nom: nom, telephone: tel, mot_de_passe: mdp, parrain: v.parrain.value.trim().toUpperCase() })
      }).then(function (rep) {
        if (rep.ok) return null;
        return rep.json().then(null, function () { return {}; }).then(function (j) {
          var err = new Error('inscription');
          err.inscription = (j && j.erreur) || 'autre';
          throw err;
        });
      }).then(function () {
        ecrire(K_PARRAIN, null);
        return entrer(tel, mdp);
      }).then(termine).catch(function (err) {
        if (err && err.inscription === 'deja_inscrit') {
          onglet = 'entrer';
          rendre();
          $('cp-tel').value = telJoli(tel);
          dire($('cp-entrer'), INSCRIPTION.deja_inscrit);
          $('cp-mdp').focus();
          return;
        }
        if (!document.body.contains(f)) return;
        occupe(f, false);
        dire(f, texteErreur(err));
        if (err && err.inscription === 'parrain') v.parrain.classList.add('manque');
      });
    } else if (f.id === 'cp-entrer') {
      tel = telephone(v.tel.value);
      mdp = v.mdp.value;
      if (!tel) return refuser(f, v.tel, INSCRIPTION.telephone);
      if (!mdp) return refuser(f, v.mdp, 'Saisissez votre mot de passe.');
      occupe(f, true);
      dire(f, '');
      entrer(tel, mdp).then(termine).catch(function (err) {
        if (!document.body.contains(f)) return;
        occupe(f, false);
        dire(f, texteErreur(err));
      });
    } else if (f.id === 'cp-profil') {
      nom = v.nom.value.trim().replace(/\s+/g, ' ');
      if (nom.length < 2) return refuser(f, v.nom, INSCRIPTION.nom);
      occupe(f, true);
      rpc('maj_profil', { p_nom: nom, p_wilaya: v.wilaya.value || null }).then(charger).then(function () {
        rendre();
        dire($('cp-profil'), 'Profil enregistré.', true);
      }).catch(function (err) { occupe(f, false); dire(f, texteErreur(err)); });
    } else if (f.id === 'cp-change') {
      mdp = v.mdp.value;
      if (mdp.length < 8) return refuser(f, v.mdp, INSCRIPTION.mot_de_passe);
      occupe(f, true);
      bibliotheque().then(function (c) { return c.auth.updateUser({ password: mdp }); }).then(function (r) {
        if (r.error) throw r.error;
        occupe(f, false);
        f.reset();
        dire(f, 'Mot de passe changé.', true);
      }).catch(function (err) { occupe(f, false); dire(f, texteErreur(err)); });
    }
  }

  /* Dans le panier : points à gagner, bon à joindre, commande enregistrée avant WhatsApp */
  function majPanier(b) {
    var zone = $('pn-fidelite'), zoneBon = $('pn-bon'), e, dispo, sel;
    USC.surValidation = compte ? enregistrer : null;
    if (!zone || !zoneBon) return;
    b = b || USC.bilan();
    zone.textContent = '';
    zoneBon.textContent = '';
    if (!b.lignes.length) return;
    e = estimation(b.total);
    if (!compte) {
      zone.appendChild(el('div', { classe: 'pn-fid' }, [
        el('p', { texte: b.total ? 'Avec un compte, cette commande vous rapporte environ ' + pts(e.total) + '.' : 'Avec un compte, vos achats vous rapportent des points.' }),
        el('button', { type: 'button', classe: 'cp-lien', 'data-a': 'compte', texte: 'Créer mon compte ou me connecter' })
      ]));
      return;
    }
    zone.appendChild(el('div', { classe: 'pn-fid' }, [el('p', {
      texte: b.total ? 'Cette commande vous rapportera environ ' + pts(e.total) + (e.bonus ? ', dont ' + e.bonus + ' ' + e.motif : '') + ". Ils sont crédités quand le magasin confirme l'achat."
        : 'Vos points seront calculés sur le montant confirmé par le magasin.'
    })]));
    dispo = (compte.bons || []).filter(function (x) { return x.statut === 'disponible' && !x.en_commande; });
    if (!dispo.length) { bonChoisi = ''; return; }
    sel = el('select', { id: 'pn-bon-choix' }, [el('option', { value: '', texte: 'Aucun bon' })].concat(dispo.map(function (x) {
      return el('option', { value: String(x.id), texte: x.libelle + ' (' + x.code + ')' });
    })));
    sel.value = bonChoisi;
    if (sel.selectedIndex < 0) { sel.selectedIndex = 0; bonChoisi = ''; }
    zoneBon.appendChild(el('div', { classe: 'pn-bloc' }, [
      el('div', { classe: 'champ' }, [el('label', { 'for': 'pn-bon-choix', texte: 'Utiliser un bon' }), sel]),
      el('p', { classe: 'pn-bon-note', texte: 'Le magasin applique le bon en confirmant votre commande.' })
    ]));
  }
  function enregistrer(b, contexte) {
    if (!compte || !client) return null;
    var p = compte.profil, qui = p.nom + ' (' + telJoli(p.telephone) + ')';
    var bon = bonChoisi ? (compte.bons || []).filter(function (x) { return String(x.id) === String(bonChoisi) && x.statut === 'disponible' && !x.en_commande; })[0] : null;
    var articles = b.lignes.map(function (x) { return { id: x.id, nom: x.id, taille: x.taille, qte: x.qte, prix: x.prix, indicatif: !!x.indicatif }; });
    var envoi = rpc('creer_commande', { p_articles: articles, p_reception: contexte.reception, p_wilaya: contexte.wilaya || null, p_bon: bon ? bon.id : null }).then(function (d) {
      var plus = ['Commande n° ' + d.id + ' sur mon compte fidélité : ' + qui + '.'];
      if (bon) plus.push('Bon à utiliser : ' + bon.libelle + ', code ' + bon.code + '.');
      bonChoisi = '';
      dernierEnvoi = '[]';
      charger().catch(function () {});
      return { lignes: plus, vider: true };
    });
    return Promise.race([envoi, delai(9000)]).catch(function () {
      return { lignes: ['Compte fidélité : ' + qui + '.'], vider: false };
    });
  }

  /* Mise en place */
  bouton = el('button', { type: 'button', classe: 'tete-ic tete-compte', id: 'bt-compte' });
  bouton.innerHTML = ICONE_MOI;
  ptsEntete = el('span', { classe: 'tc-pts', hidden: true }, ['0', el('span', { classe: 'tc-u', texte: ' pts' })]);
  pastille = el('span', { classe: 'pastille', hidden: true });
  bouton.appendChild(ptsEntete);
  bouton.appendChild(pastille);
  bouton.addEventListener('click', function () { ouvrir(); });
  nav.insertBefore(bouton, btPanier);
  construire();
  majEntete(lire(K_SESSION) ? lireApercu() : null);
  majPanier();
  USC.compte = { ouvrir: ouvrir };

  if ($('pn-fidelite')) $('pn-fidelite').addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-a="compte"]')) { retourPanier = true; ouvrir(); }
  });
  if ($('pn-bon')) $('pn-bon').addEventListener('change', function (e) { if (e.target.id === 'pn-bon-choix') bonChoisi = e.target.value; });
  document.addEventListener('usc:panier', function (e) {
    majPanier(e.detail);
    clearTimeout(minuterie);
    minuterie = setTimeout(envoyerPanier, 1500);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible' || !compte || Date.now() - dernierChargement < 60000) return;
    charger().then(function () { if (dlg.open) { preparerBanniere(); rendre(); } else annoncer(); }).catch(function () {});
  });

  var lienParrain = /[?&]parrain=([A-Za-z0-9]{4,12})(?:&|$)/.exec(window.location.search);
  if (lienParrain) ecrire(K_PARRAIN, lienParrain[1].toUpperCase());
  if (lire(K_SESSION)) {
    if (window.requestIdleCallback) window.requestIdleCallback(function () { reprendre(); }, { timeout: 2500 });
    else setTimeout(reprendre, 600);
  } else {
    ecrire(K_APERCU, null);
    if (lienParrain) setTimeout(function () {
      toast('Un ami vous parraine : créez votre compte, ' + pts(REGLES.filleul + REGLES.bienvenue) + ' vous attendent à votre premier achat.', function () { ouvrir('creer'); });
    }, 1200);
  }
})();
