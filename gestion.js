/* Under Sport Chlef : page du magasin (gestion.html).
   Le gérant y confirme les commandes (les points du client partent à ce moment-là), enregistre un achat fait au magasin,
   retrouve un client et valide un bon. Chaque action est vérifiée par la base : seul un compte du magasin y a droit. */
(function () {
  'use strict';
  var URL_SB = 'https://qipavdbvzbfgvvhogylj.supabase.co';
  var CLE_SB = 'sb_publishable_SY0_NWBNb5QOY8hs9wIdSQ_bOWf3EuZ'; /* clé publique */
  var DOMAINE = 'clients.undersportchlef.cloud';
  var page = document.getElementById('g-page'), btSortir = document.getElementById('g-sortir');
  if (!page) return;
  if (!window.supabase || !window.supabase.createClient) {
    page.textContent = 'Chargement impossible. Vérifiez votre réseau, puis rechargez la page.';
    return;
  }
  var client = window.supabase.createClient(URL_SB, CLE_SB, {
    auth: { storageKey: 'usc-session', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  var ERREURS = {
    reserve_magasin: "Ce compte n'a pas accès à la gestion du magasin.",
    client_introuvable: 'Aucun compte avec ce numéro. Le client peut créer le sien sur le site.',
    bon_introuvable: 'Code inconnu, ou bon déjà utilisé.',
    deja_traitee: 'Cette commande a déjà été traitée.',
    commande_introuvable: 'Commande introuvable.',
    montant_invalide: 'Montant invalide.',
    points_invalides: 'Nombre de points invalide : entre 1 et 5 000, en plus ou en moins.',
    motif_manquant: 'Indiquez la raison de la correction.',
    points_insuffisants: "Le client n'a pas assez de points pour ce retrait.",
    compte_magasin: "Le mot de passe d'un autre compte du magasin ne se change pas ici.",
    telephone: 'Numéro invalide : 10 chiffres, en commençant par 05, 06 ou 07.',
    non_connecte: 'Session expirée. Reconnectez-vous.'
  };
  var MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var ONGLETS = [['attente', 'À confirmer'], ['achat', 'Achat en magasin'], ['client', 'Client'], ['bon', 'Bon']];
  var onglet = 'attente', attente = null, faites = null, fiche = null, admin = false;

  function el(tag, props, enfants) {
    var n = document.createElement(tag), k;
    for (k in props || {}) {
      if (k === 'texte') n.textContent = props[k];
      else if (k === 'classe') n.className = props[k];
      else if (k in n) n[k] = props[k];
      else n.setAttribute(k, props[k]);
    }
    (enfants || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function nb(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function da(n) { return nb(n) + ' DA'; }
  function pts(n) { return nb(n) + (Math.abs(n) > 1 ? ' points' : ' point'); }
  function quand(iso) {
    var d = new Date(iso), m;
    if (isNaN(d)) return '';
    m = d.getMinutes();
    return d.getDate() + ' ' + MOIS[d.getMonth()] + ' à ' + d.getHours() + ' h ' + (m < 10 ? '0' : '') + m;
  }
  function telephone(v) {
    var t = String(v || '').replace(/\D/g, '');
    if (/^00213[5-7]\d{8}$/.test(t)) t = '0' + t.slice(5);
    else if (/^213[5-7]\d{8}$/.test(t)) t = '0' + t.slice(3);
    else if (/^[5-7]\d{8}$/.test(t)) t = '0' + t;
    return /^0[5-7]\d{8}$/.test(t) ? t : null;
  }
  function telJoli(t) { return String(t || '').replace(/^(\d{4})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4'); }
  function entier(v, negatif) {
    var s = String(v == null ? '' : v).replace(/\s/g, ''), n;
    if (!(negatif ? /^[+-]?\d{1,7}$/ : /^\d{1,7}$/).test(s)) return null;
    n = parseInt(s, 10);
    return n;
  }
  function texteErreur(e) {
    var m = String((e && e.message) || '');
    if (ERREURS[m]) return ERREURS[m];
    if (/invalid login credentials/i.test(m)) return 'Numéro ou mot de passe incorrect.';
    if ((e && e.status === 429) || /rate limit|too many/i.test(m)) return "Trop d'essais. Réessayez dans quelques minutes.";
    if (e && e.code === 'PGRST202') return "Cette fonction n'est pas encore activée.";
    if (/fetch|network|load failed/i.test(m)) return 'Connexion impossible. Vérifiez votre réseau, puis réessayez.';
    return 'Un problème est survenu. Réessayez dans un instant.';
  }
  function rpc(nom, params) {
    return client.rpc(nom, params).then(function (r) {
      if (r.error) throw r.error;
      return r.data;
    });
  }
  function afficher(noeuds) {
    page.textContent = '';
    noeuds.forEach(function (n) { if (n) page.appendChild(n); });
  }
  function champ(id, libelle, props, aide) {
    var i = el('input', props);
    i.id = id;
    return el('div', { classe: 'g-champ' }, [el('label', { 'for': id, texte: libelle }), i, aide ? el('p', { classe: 'g-aide', texte: aide }) : null]);
  }
  function dire(zone, texte, bien) {
    var p = zone && zone.querySelector('.g-alerte, .g-ok');
    if (!p) return;
    p.className = bien ? 'g-ok' : 'g-alerte';
    p.textContent = texte || '';
  }
  function occupe(zone, oui) {
    [].forEach.call(zone.querySelectorAll('button'), function (b) { b.disabled = oui; });
  }
  function articles(k) {
    return (k.articles || []).map(function (a) {
      return el('li', { texte: (a.qte > 1 ? a.qte + ' × ' : '') + a.nom + (a.taille ? ', ' + a.taille : '') + ' : ' + (a.prix == null ? 'prix à confirmer' : da(a.prix) + (a.qte > 1 ? " l'unité" : '')) });
    });
  }

  /* Connexion */
  function vueConnexion() {
    admin = false;
    btSortir.hidden = true;
    afficher([el('div', { classe: 'g-bloc' }, [
      el('h1', { texte: 'Gestion du magasin' }),
      el('p', { texte: 'Connectez-vous avec le compte du magasin.' }),
      el('form', { classe: 'g-form', id: 'g-entrer', noValidate: true }, [
        champ('g-tel', 'Numéro de téléphone', { type: 'tel', name: 'tel', autocomplete: 'username', inputmode: 'tel', maxLength: 20 }),
        champ('g-mdp', 'Mot de passe', { type: 'password', name: 'mdp', autocomplete: 'current-password', maxLength: 72 }),
        el('p', { classe: 'g-alerte', role: 'alert' }),
        el('button', { type: 'submit', classe: 'btn', texte: 'Me connecter' })
      ])
    ])]);
  }
  function vueRefus() {
    afficher([el('div', { classe: 'g-bloc' }, [
      el('h1', { texte: 'Accès réservé au magasin' }),
      el('p', { texte: "Ce compte est un compte client : il n'a pas accès à la gestion. Si c'est le compte du gérant, son accès doit d'abord être activé." }),
      el('p', null, [el('a', { href: './', texte: 'Retour au site' })])
    ])]);
  }
  function verifier() {
    return rpc('est_admin').then(function (oui) {
      btSortir.hidden = false;
      admin = !!oui;
      if (!admin) { vueRefus(); return null; }
      vueGestion();
      return charger();
    });
  }

  /* Gestion */
  function charger() {
    return rpc('admin_commandes', { p_statut: 'envoyee', p_limite: 100 }).then(function (d) {
      attente = d || [];
      if (onglet === 'attente') vueGestion();
      else majOnglets();
    }).catch(function (e) {
      if (e && e.message === 'reserve_magasin') { vueRefus(); return; }
      attente = attente || [];
      if (onglet === 'attente') { vueGestion(); dire(document.getElementById('g-panneau'), texteErreur(e)); }
    });
  }
  function libelleOnglet(o) { return o[1] + (o[0] === 'attente' && attente ? ' (' + attente.length + ')' : ''); }
  function majOnglets() {
    [].forEach.call(page.querySelectorAll('.g-onglets button'), function (b, i) { b.textContent = libelleOnglet(ONGLETS[i]); });
  }
  function vueGestion() {
    afficher([
      el('div', { classe: 'g-onglets', role: 'tablist' }, ONGLETS.map(function (o) {
        return el('button', { type: 'button', role: 'tab', 'data-a': 'onglet', 'data-o': o[0], 'aria-selected': String(o[0] === onglet), texte: libelleOnglet(o) });
      })),
      el('div', { id: 'g-panneau' }, onglet === 'attente' ? panneauAttente() : onglet === 'achat' ? panneauAchat() : onglet === 'client' ? panneauClient() : panneauBon())
    ]);
  }
  function panneauAttente() {
    var haut = el('div', { classe: 'g-haut' }, [
      el('h2', { texte: 'Commandes à confirmer' }),
      el('button', { type: 'button', classe: 'g-lien', 'data-a': 'actualiser', texte: 'Actualiser' })
    ]);
    var liste = attente === null ? [el('p', { classe: 'g-attente', texte: 'Chargement…' })]
      : attente.length ? attente.map(carteCommande)
        : [el('p', { classe: 'g-vide', texte: 'Aucune commande en attente.' })];
    return [haut, el('p', { classe: 'g-alerte', role: 'alert' })].concat(liste, [
      el('details', { classe: 'g-plus', id: 'g-faites' }, [el('summary', { texte: 'Dernières commandes confirmées' }), el('div', { id: 'g-faites-liste' }, [el('p', { classe: 'g-aide', texte: 'Chargement…' })])])
    ]);
  }
  function carteCommande(k) {
    var qui = k.client || {}, tel = qui.telephone || '', idChamp = 'g-m-' + k.id;
    var resume = (k.total_estime ? 'Total estimé : ' + da(k.total_estime) : 'Total à confirmer') +
      (k.a_confirmer ? ' (+ ' + k.a_confirmer + (k.a_confirmer > 1 ? ' articles' : ' article') + ' au prix à confirmer)' : '') + '. ' +
      (k.reception === 'retrait' ? 'Retrait au magasin.' : 'Livraison : ' + (k.wilaya || 'wilaya non précisée') + '.');
    return el('article', { classe: 'g-carte', 'data-id': k.id }, [
      el('div', { classe: 'g-carte-haut' }, [el('h3', { texte: 'Commande n° ' + k.id }), el('span', { texte: quand(k.cree_le) })]),
      el('p', { classe: 'g-client' }, [
        el('b', { texte: qui.nom || 'Client' }), ' · ',
        el('a', { href: 'tel:' + tel, texte: telJoli(tel) }), ' · ',
        el('a', { href: 'https://wa.me/213' + tel.slice(1), target: '_blank', rel: 'noopener', texte: 'WhatsApp' }),
        qui.niveau ? ' · niveau ' + qui.niveau : ''
      ]),
      el('ul', null, articles(k)),
      el('p', { texte: resume }),
      k.bon ? el('p', { classe: 'g-bon', texte: 'Bon à déduire : ' + k.bon.libelle + ' (' + k.bon.code + ')' }) : null,
      champ(idChamp, 'Montant payé, en dinars', { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxLength: 9, value: k.total_estime ? String(k.total_estime) : '' },
        'Le prix des articles réellement payé, bon déduit, sans la livraison. Les points sont calculés dessus.'),
      el('p', { classe: 'g-alerte', role: 'alert' }),
      el('div', { classe: 'g-actions' }, [
        el('button', { type: 'button', classe: 'btn', 'data-a': 'confirmer', texte: "Confirmer l'achat" }),
        el('button', { type: 'button', classe: 'btn btn-clair', 'data-a': 'annuler', texte: 'Annuler la commande' })
      ])
    ]);
  }
  function panneauAchat() {
    return [el('div', { classe: 'g-bloc' }, [
      el('h2', { texte: 'Achat fait au magasin' }),
      el('p', { texte: 'Le client donne le numéro de son compte : ses points sont crédités tout de suite.' }),
      el('form', { classe: 'g-form', id: 'g-achat', noValidate: true }, [
        champ('g-a-tel', 'Numéro du client', { type: 'tel', name: 'tel', inputmode: 'tel', autocomplete: 'off', maxLength: 20 }),
        champ('g-a-montant', 'Montant payé, en dinars', { type: 'text', name: 'montant', inputmode: 'numeric', autocomplete: 'off', maxLength: 9 }),
        el('p', { classe: 'g-alerte', role: 'alert' }),
        el('button', { type: 'submit', classe: 'btn', texte: "Enregistrer l'achat" })
      ])
    ])];
  }
  function panneauBon() {
    return [el('div', { classe: 'g-bloc' }, [
      el('h2', { texte: 'Valider un bon' }),
      el('p', { texte: "Le client présente le code de son bon. Une fois validé, le bon est utilisé : appliquez-le à son achat. Un bon joint à une commande se valide tout seul quand vous confirmez la commande." }),
      el('form', { classe: 'g-form', id: 'g-bon', noValidate: true }, [
        champ('g-b-code', 'Code du bon', { type: 'text', name: 'code', autocomplete: 'off', autocapitalize: 'characters', placeholder: 'US-XXXXX', maxLength: 12 }),
        el('p', { classe: 'g-alerte', role: 'alert' }),
        el('button', { type: 'submit', classe: 'btn', texte: 'Valider le bon' })
      ])
    ])];
  }
  function panneauClient() {
    return [el('div', { classe: 'g-bloc' }, [
      el('h2', { texte: 'Retrouver un client' }),
      el('form', { classe: 'g-form', id: 'g-chercher', noValidate: true }, [
        champ('g-c-tel', 'Numéro du client', { type: 'tel', name: 'tel', inputmode: 'tel', autocomplete: 'off', maxLength: 20, value: fiche ? telJoli(fiche.profil.telephone) : '' }),
        el('p', { classe: 'g-alerte', role: 'alert' }),
        el('button', { type: 'submit', classe: 'btn', texte: 'Chercher' })
      ])
    ]), fiche ? blocFiche() : null];
  }
  function blocFiche() {
    var f = fiche, p = f.profil, bons = (f.bons || []).filter(function (b) { return b.statut === 'disponible'; });
    var cmds = (f.commandes || []).slice(0, 6), mvts = (f.mouvements || []).slice(0, 8);
    return el('div', { classe: 'g-bloc', id: 'g-fiche' }, [
      el('h2', { texte: p.nom }),
      el('p', null, [el('a', { href: 'tel:' + p.telephone, texte: telJoli(p.telephone) }), p.wilaya ? ' · ' + p.wilaya : '', ' · inscrit le ' + quand(p.cree_le).split(' à ')[0]]),
      el('div', { classe: 'g-chiffres' }, [
        el('div', null, [el('b', { texte: nb(f.solde) }), f.solde > 1 ? 'points' : 'point']),
        el('div', null, [el('b', { texte: f.niveau.nom }), 'niveau']),
        el('div', null, [el('b', { texte: nb(f.achats_12m || 0) }), 'DA sur 12 mois'])
      ]),
      bons.length ? el('h3', { texte: 'Bons disponibles' }) : null,
      bons.length ? el('div', { classe: 'g-liste' }, bons.map(function (b) {
        return el('div', null, [el('span', { texte: b.libelle + (b.en_commande ? ' (joint à une commande)' : '') }), el('span', { texte: b.code })]);
      })) : null,
      cmds.length ? el('h3', { texte: 'Dernières commandes' }) : null,
      cmds.length ? el('div', { classe: 'g-liste' }, cmds.map(function (k) {
        var etat = k.statut === 'confirmee' ? da(k.montant || 0) + ', +' + nb(k.points || 0) + ' pts' : k.statut === 'annulee' ? 'annulée' : 'en attente';
        return el('div', null, [el('span', { texte: (k.origine === 'magasin' ? 'Achat en magasin' : 'Commande n° ' + k.id) + ' · ' + quand(k.cree_le).split(' à ')[0] }), el('span', { texte: etat })]);
      })) : null,
      mvts.length ? el('h3', { texte: 'Derniers points' }) : null,
      mvts.length ? el('div', { classe: 'g-liste' }, mvts.map(function (m) {
        return el('div', null, [el('span', { texte: (m.motif === 'echange' ? 'Échange : ' : '') + (m.libelle || 'Points') + ' · ' + quand(m.cree_le).split(' à ')[0] }), el('span', { texte: (m.points < 0 ? '−' : '+') + nb(Math.abs(m.points)) })]);
      })) : null,
      el('h3', { texte: 'Mot de passe oublié' }),
      el('p', { classe: 'g-aide', texte: 'Donne au client un mot de passe provisoire. Il le change ensuite dans « Mon profil », sur le site.' }),
      el('div', { id: 'g-mdp-zone' }, [el('p', { classe: 'g-alerte', role: 'alert' })]),
      el('div', { classe: 'g-actions' }, [el('button', { type: 'button', classe: 'btn btn-clair', 'data-a': 'mdp', texte: 'Donner un mot de passe provisoire' })]),
      el('h3', { texte: 'Corriger les points' }),
      el('form', { classe: 'g-form', id: 'g-ajuster', noValidate: true }, [
        champ('g-j-points', 'Points à ajouter, ou à retirer avec un signe moins', { type: 'text', name: 'points', inputmode: 'text', autocomplete: 'off', maxLength: 6, placeholder: 'Ex. 50 ou -50' }),
        champ('g-j-motif', 'Raison', { type: 'text', name: 'motif', autocomplete: 'off', maxLength: 80, placeholder: 'Ex. erreur de montant' }),
        el('p', { classe: 'g-alerte', role: 'alert' }),
        el('button', { type: 'submit', classe: 'btn btn-clair', texte: 'Corriger' })
      ])
    ]);
  }
  function chercher(tel) {
    return rpc('admin_client', { p_telephone: tel }).then(function (d) { fiche = d; });
  }

  /* Actions */
  function commande(id) { return (attente || []).filter(function (k) { return k.id === id; })[0]; }
  function confirmer(b) {
    var carte = b.closest('.g-carte'), id = +carte.dataset.id, k = commande(id), saisie = carte.querySelector('input'), m = entier(saisie.value);
    if (!k) return;
    if (m == null || m > 2000000) { dire(carte, 'Indiquez le montant payé, en dinars, sans virgule.'); saisie.focus(); return; }
    if (!window.confirm('Confirmer un achat de ' + da(m) + ' pour ' + k.client.nom + ' ?')) return;
    occupe(carte, true);
    rpc('confirmer_commande', { p_id: id, p_montant: m }).then(function (d) {
      attente = attente.filter(function (x) { return x.id !== id; });
      faites = null;
      carte.replaceWith(el('p', { classe: 'g-ok', texte: 'Commande n° ' + id + ' confirmée : +' + pts(d.points) + ' pour ' + k.client.nom + ' (solde : ' + pts(d.solde) + ').' }));
      majOnglets();
    }).catch(function (e) { occupe(carte, false); dire(carte, texteErreur(e)); });
  }
  function annuler(b) {
    var carte = b.closest('.g-carte'), id = +carte.dataset.id, k = commande(id);
    if (!k || !window.confirm('Annuler la commande n° ' + id + ' de ' + k.client.nom + ' ? Aucun point ne sera crédité.')) return;
    occupe(carte, true);
    rpc('annuler_commande', { p_id: id }).then(function () {
      attente = attente.filter(function (x) { return x.id !== id; });
      carte.replaceWith(el('p', { classe: 'g-note', texte: 'Commande n° ' + id + ' annulée.' }));
      majOnglets();
    }).catch(function (e) { occupe(carte, false); dire(carte, texteErreur(e)); });
  }
  function motDePasse(b) {
    var zone = document.getElementById('g-mdp-zone'), nom = fiche.profil.nom;
    if (!window.confirm('Donner un mot de passe provisoire à ' + nom + ' ? Son mot de passe actuel ne marchera plus.')) return;
    b.disabled = true;
    dire(zone, '');
    client.auth.getSession().then(function (r) {
      var s = r.data && r.data.session;
      if (!s) throw new Error('non_connecte');
      return fetch(URL_SB + '/functions/v1/reinit-mdp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CLE_SB, Authorization: 'Bearer ' + s.access_token },
        body: JSON.stringify({ telephone: fiche.profil.telephone })
      });
    }).then(function (rep) {
      return rep.json().then(null, function () { return {}; }).then(function (j) {
        if (!rep.ok || !j.mot_de_passe) throw new Error((j && j.erreur) || 'echec');
        return j;
      });
    }).then(function (j) {
      b.disabled = false;
      zone.textContent = '';
      zone.appendChild(el('p', { classe: 'g-alerte', role: 'alert' }));
      zone.appendChild(el('div', { classe: 'g-mdp' }, ['Mot de passe provisoire de ' + nom + ' :', el('b', { texte: j.mot_de_passe }), 'Notez-le maintenant : il ne sera plus affiché.']));
    }).catch(function (e) { b.disabled = false; dire(zone, texteErreur(e)); });
  }
  page.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]'), a;
    if (!b) return;
    a = b.dataset.a;
    if (a === 'onglet') { onglet = b.dataset.o; vueGestion(); if (onglet === 'attente') charger(); }
    else if (a === 'actualiser') { b.disabled = true; charger(); }
    else if (a === 'confirmer') confirmer(b);
    else if (a === 'annuler') annuler(b);
    else if (a === 'mdp') motDePasse(b);
  });
  page.addEventListener('toggle', function (e) {
    var d = e.target, zone;
    if (d.id !== 'g-faites' || !d.open) return;
    zone = document.getElementById('g-faites-liste');
    (faites ? Promise.resolve(faites) : rpc('admin_commandes', { p_statut: 'confirmee', p_limite: 20 })).then(function (l) {
      faites = l || [];
      zone.textContent = '';
      if (!faites.length) { zone.appendChild(el('p', { classe: 'g-aide', texte: 'Aucune commande confirmée pour le moment.' })); return; }
      zone.appendChild(el('div', { classe: 'g-liste' }, faites.map(function (k) {
        return el('div', null, [
          el('span', { texte: (k.origine === 'magasin' ? 'Achat en magasin' : 'Commande n° ' + k.id) + ' · ' + (k.client ? k.client.nom : '') + ' · ' + quand(k.traitee_le || k.cree_le) }),
          el('span', { texte: da(k.montant || 0) + ', +' + nb(k.points || 0) + ' pts' })
        ]);
      })));
    }).catch(function (err) { zone.textContent = texteErreur(err); });
  }, true);
  page.addEventListener('submit', function (e) {
    var f = e.target, v = f.elements, tel, m, bouton = f.querySelector('[type="submit"]');
    e.preventDefault();
    function finir(err) { bouton.disabled = false; if (err) dire(f, texteErreur(err)); }
    if (f.id === 'g-entrer') {
      tel = telephone(v.tel.value);
      if (!tel) { dire(f, ERREURS.telephone); v.tel.focus(); return; }
      if (!v.mdp.value) { dire(f, 'Saisissez votre mot de passe.'); v.mdp.focus(); return; }
      bouton.disabled = true;
      dire(f, '');
      client.auth.signInWithPassword({ email: tel + '@' + DOMAINE, password: v.mdp.value }).then(function (r) {
        if (r.error) throw r.error;
        return verifier();
      }).catch(finir);
    } else if (f.id === 'g-achat') {
      tel = telephone(v.tel.value);
      m = entier(v.montant.value);
      if (!tel) { dire(f, ERREURS.telephone); v.tel.focus(); return; }
      if (!m || m > 2000000) { dire(f, 'Indiquez le montant payé, en dinars, sans virgule.'); v.montant.focus(); return; }
      if (!window.confirm('Enregistrer un achat de ' + da(m) + ' pour le ' + telJoli(tel) + ' ?')) return;
      bouton.disabled = true;
      dire(f, '');
      rpc('ajouter_achat', { p_telephone: tel, p_montant: m }).then(function (d) {
        faites = null;
        f.reset();
        finir();
        dire(f, 'Achat enregistré : +' + pts(d.points) + ' pour ' + d.nom + ' (solde : ' + pts(d.solde) + ').', true);
      }).catch(finir);
    } else if (f.id === 'g-bon') {
      if (!v.code.value.trim()) { dire(f, 'Saisissez le code du bon.'); v.code.focus(); return; }
      bouton.disabled = true;
      dire(f, '');
      rpc('utiliser_bon', { p_code: v.code.value.trim().toUpperCase() }).then(function (d) {
        f.reset();
        finir();
        dire(f, 'Bon validé : ' + d.libelle + ' (' + d.code + '). Il est maintenant utilisé.', true);
      }).catch(finir);
    } else if (f.id === 'g-chercher') {
      tel = telephone(v.tel.value);
      if (!tel) { dire(f, ERREURS.telephone); v.tel.focus(); return; }
      bouton.disabled = true;
      dire(f, '');
      chercher(tel).then(function () { vueGestion(); }).catch(function (err) { fiche = null; vueGestion(); dire(document.getElementById('g-chercher'), texteErreur(err)); document.getElementById('g-c-tel').value = telJoli(tel); });
    } else if (f.id === 'g-ajuster') {
      m = entier(v.points.value, true);
      if (!m || Math.abs(m) > 5000) { dire(f, ERREURS.points_invalides); v.points.focus(); return; }
      if (v.motif.value.trim().length < 3) { dire(f, ERREURS.motif_manquant); v.motif.focus(); return; }
      if (!window.confirm((m > 0 ? 'Ajouter ' : 'Retirer ') + pts(Math.abs(m)) + ' à ' + fiche.profil.nom + ' ?')) return;
      bouton.disabled = true;
      dire(f, '');
      rpc('ajuster_points', { p_telephone: fiche.profil.telephone, p_points: m, p_libelle: v.motif.value.trim() }).then(function () {
        return chercher(fiche.profil.telephone);
      }).then(function () {
        vueGestion();
        dire(document.getElementById('g-ajuster'), 'Points corrigés. Nouveau solde : ' + pts(fiche.solde) + '.', true);
      }).catch(finir);
    }
  });
  btSortir.addEventListener('click', function () {
    var fin = function () { attente = faites = fiche = null; onglet = 'attente'; vueConnexion(); };
    client.auth.signOut({ scope: 'local' }).then(fin, fin);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && admin && onglet === 'attente') charger();
  });

  client.auth.getSession().then(function (r) {
    if (r.error) throw r.error;
    if (!(r.data && r.data.session)) { vueConnexion(); return null; }
    return verifier();
  }).catch(function (e) {
    afficher([el('p', { classe: 'g-attente', texte: texteErreur(e) }), el('p', { classe: 'g-attente' }, [el('a', { href: 'gestion.html', texte: 'Recharger la page' })])]);
  });
})();
