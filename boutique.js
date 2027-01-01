/* Under Sport Chlef : panier et envoi de la commande sur WhatsApp.
   Fichier séparé de index.html, pour que le catalogue puisse changer sans toucher au panier.
   Le panier lit chaque article dans la page : nom, couleur, pointures, prix et photo. */
(function () {
  'use strict';
  var WHATSAPP = '213778152187', CLE = 'usc-panier', MAXI = 30, QTE_MAXI = 9;
  var $ = function (id) { return document.getElementById(id); };
  var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ICONE_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var ICONE_SAC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>';

  function da(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' DA'; }
  function pluriel(n, mot) { return n + ' ' + mot + (n > 1 ? 's' : ''); }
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

  /* Lecture du catalogue dans la page */
  var cartes = null;
  function carte(id) {
    if (!cartes) {
      cartes = {};
      [].forEach.call(document.querySelectorAll('.article'), function (a) {
        var b = a.querySelector('[data-article]');
        if (b) cartes[b.dataset.article] = a;
      });
    }
    return cartes[id] || null;
  }
  function tailles(txt, rayon) {
    var t = (txt || '').toLowerCase(), m, a, i;
    var type = /taille/.test(t) ? 'Taille' : (/pointure/.test(t) || rayon === 'baskets') ? 'Pointure' : 'Taille';
    if ((m = t.match(/pointures? (\d+) à (\d+)/))) {
      a = [];
      for (i = +m[1]; i <= +m[2] && a.length < 20; i++) a.push(String(i));
      return { type: type, choix: a };
    }
    if ((m = t.match(/pointures? ([\d,]+) et ([\d,]+)/))) return { type: type, choix: [m[1], m[2]] };
    if ((m = t.match(/pointure ([\d,]+)\s*$/))) return { type: type, choix: [m[1]] };
    return { type: type, choix: null };
  }
  function infos(id) {
    var c = carte(id);
    if (!c) return null;
    var det = [].map.call(c.querySelectorAll('.detail'), function (d) { return d.textContent.trim(); });
    var p = c.querySelector('.prix'), brut = p && p.firstChild && p.firstChild.nodeType === 3 ? p.firstChild.textContent : '';
    var m = brut.replace(/\s/g, '').match(/^(\d+)DA/), img = c.querySelector('.voir img'), h = c.querySelector('h3');
    var tTxt = det.filter(function (d) { return /pointure|taille/i.test(d); })[0] || '';
    return {
      nom: h ? h.textContent.trim() : id,
      detail: det.filter(function (d) { return d !== tTxt; }).join(' · '),
      photo: img ? img.getAttribute('src') : '',
      prix: m ? +m[1] : null,
      indicatif: !!(p && p.querySelector('small')),
      tailles: tailles(tTxt, c.dataset.rayon)
    };
  }

  /* État du panier, gardé dans le navigateur */
  var lignes = [];
  function relire() {
    try {
      var v = JSON.parse(localStorage.getItem(CLE) || '[]');
      if (Array.isArray(v)) return v.filter(function (l) { return l && typeof l.id === 'string' && l.c; }).slice(0, MAXI);
    } catch (e) {}
    return [];
  }
  function garder() { try { localStorage.setItem(CLE, JSON.stringify(lignes)); } catch (e) {} }
  function trouver(c) { return lignes.filter(function (l) { return l.c === c; })[0]; }
  function vue(l) {
    var i = infos(l.id);
    return {
      c: l.c, id: l.id, taille: l.taille || '', qte: Math.max(1, Math.min(QTE_MAXI, l.qte || 1)),
      nom: i ? i.nom : l.nom, detail: i ? i.detail : l.detail, photo: i ? i.photo : l.photo,
      prix: i ? i.prix : null, indicatif: i ? i.indicatif : false,
      tailles: i ? i.tailles : { type: l.type || 'Taille', choix: null }
    };
  }
  function bilan() {
    var b = { lignes: lignes.map(vue), total: 0, aConfirmer: 0, indicatif: false, articles: 0 };
    b.lignes.forEach(function (x) {
      b.articles += x.qte;
      if (x.prix == null) b.aConfirmer += x.qte;
      else { b.total += x.prix * x.qte; if (x.indicatif) b.indicatif = true; }
    });
    return b;
  }

  function ajouter(id) {
    var i = infos(id);
    if (!i) return;
    var seule = i.tailles.choix && i.tailles.choix.length === 1 ? i.tailles.choix[0] : '';
    var l = lignes.filter(function (x) { return x.id === id && (x.taille || '') === seule; })[0];
    if (l) l.qte = Math.min(QTE_MAXI, (l.qte || 1) + 1);
    else if (lignes.length < MAXI) {
      l = { c: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), id: id, nom: i.nom, detail: i.detail, photo: i.photo, type: i.tailles.type, taille: seule, qte: 1 };
      lignes.push(l);
    } else { ouvrir(); alerte('Le panier est plein : ' + MAXI + ' lignes au maximum.'); return; }
    garder();
    ouvrir(l.c);
    if (!calme) { bouton.classList.remove('saute'); void bouton.offsetWidth; bouton.classList.add('saute'); }
  }

  /* Tiroir du panier */
  var dlg, liste, pied, lienWa, selWilaya, bouton, pastille, envoye = false;
  function reception() { return $('pn-retrait').checked ? 'retrait' : 'livraison'; }
  function alerte(t) { $('pn-alerte').textContent = t || ''; }

  function construire() {
    var x = el('button', { type: 'button', classe: 'tr-x', 'aria-label': 'Fermer le panier' });
    x.innerHTML = ICONE_X;
    x.addEventListener('click', function () { dlg.close(); });
    liste = el('div', { id: 'pn-liste' });
    selWilaya = el('select', { id: 'pn-wilaya' });
    var source = $('cmd-wilaya');
    if (source) [].forEach.call(source.options, function (o) { selWilaya.appendChild(el('option', { value: o.value, texte: o.textContent })); });
    else selWilaya.appendChild(el('option', { value: '', texte: 'Choisir une wilaya' }));
    try {
      selWilaya.value = localStorage.getItem('usc-wilaya') || '';
      if (selWilaya.selectedIndex < 0) selWilaya.value = '';
    } catch (e) {}
    var rLiv = el('input', { type: 'radio', name: 'pn-reception', id: 'pn-livraison', value: 'livraison', checked: true });
    var rRet = el('input', { type: 'radio', name: 'pn-reception', id: 'pn-retrait', value: 'retrait' });
    var champWilaya = el('div', { classe: 'champ', id: 'pn-champ-wilaya' }, [el('label', { 'for': 'pn-wilaya', texte: 'Wilaya de livraison' }), selWilaya]);
    var suite = el('div', { id: 'pn-suite' }, [
      el('div', { id: 'pn-fidelite' }),
      el('div', { classe: 'pn-bloc' }, [
        el('fieldset', null, [
          el('legend', { texte: 'Réception' }),
          el('div', { classe: 'choix' }, [
            el('label', { 'for': 'pn-livraison' }, [rLiv, 'Livraison']),
            el('label', { 'for': 'pn-retrait' }, [rRet, 'Retrait au magasin'])
          ])
        ]),
        champWilaya
      ]),
      el('div', { id: 'pn-bon' })
    ]);
    var vide = el('div', { classe: 'pn-vide', id: 'pn-vide' }, [
      el('p', { texte: 'Votre panier est vide.' }),
      el('button', { type: 'button', classe: 'btn btn-clair', id: 'pn-voir', texte: 'Voir les articles' })
    ]);
    lienWa = el('a', { classe: 'btn', id: 'pn-wa', href: 'https://wa.me/' + WHATSAPP, texte: 'Valider sur WhatsApp' });
    pied = el('div', { classe: 'tr-pied' }, [
      el('p', { classe: 'pn-total' }, [el('span', { id: 'pn-total-nom', texte: 'Total' }), el('span', { id: 'pn-total-val' })]),
      el('p', { classe: 'pn-note', id: 'pn-note' }),
      el('p', { classe: 'pn-alerte', id: 'pn-alerte', role: 'alert' }),
      lienWa,
      el('p', { classe: 'pn-apres', id: 'pn-apres', hidden: true, texte: "WhatsApp s'ouvre avec votre commande : il reste à appuyer sur Envoyer." }),
      el('button', { type: 'button', classe: 'pn-vider', id: 'pn-vider', texte: 'Vider le panier' })
    ]);
    dlg = el('dialog', { classe: 'tiroir', id: 'panier', 'aria-labelledby': 'pn-titre' }, [
      el('div', { classe: 'tr-tete' }, [el('h2', { id: 'pn-titre', texte: 'Mon panier' }), x]),
      el('div', { classe: 'tr-corps' }, [vide, liste, suite]),
      pied
    ]);
    document.body.appendChild(dlg);
    try { if (localStorage.getItem('usc-reception') === 'retrait') rRet.checked = true; } catch (e) {}

    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    vide.querySelector('button').addEventListener('click', function () {
      dlg.close();
      var cible = $('arrivages');
      if (cible) cible.scrollIntoView({ behavior: calme ? 'auto' : 'smooth', block: 'start' });
    });
    suite.addEventListener('change', function (e) {
      if (e.target === selWilaya) { try { localStorage.setItem('usc-wilaya', selWilaya.value); } catch (err) {} selWilaya.classList.remove('manque'); }
      if (e.target === rLiv || e.target === rRet) { try { localStorage.setItem('usc-reception', reception()); } catch (err) {} }
      majPied();
    });
    $('pn-vider').addEventListener('click', function () { lignes = []; garder(); envoye = false; rendre(); });
    lienWa.addEventListener('click', valider);

    /* Les lignes : un seul écouteur pour tout le panier */
    liste.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-r]'), l = b && trouver(b.closest('.pn-ligne').dataset.c);
      if (!l) return;
      var role = b.dataset.r, c = l.c;
      if (role === 'plus') l.qte = Math.min(QTE_MAXI, (l.qte || 1) + 1);
      if (role === 'moins') l.qte = Math.max(1, (l.qte || 1) - 1);
      if (role === 'retirer') lignes = lignes.filter(function (x) { return x !== l; });
      garder();
      rendre();
      var suivant = liste.querySelector('[data-c="' + c + '"] [data-r="' + role + '"]');
      if (suivant && !suivant.disabled) suivant.focus();
    });
    liste.addEventListener('input', function (e) {
      var ch = e.target, l = ch.dataset.r === 'taille' && trouver(ch.closest('.pn-ligne').dataset.c);
      if (!l) return;
      l.taille = ch.value.trim();
      ch.classList.remove('manque');
      garder();
      majPied();
    });
  }

  function ligne(x) {
    var champ, prix;
    if (x.tailles.choix) {
      champ = el('select', { 'data-r': 'taille' });
      if (x.tailles.choix.length > 1) champ.appendChild(el('option', { value: '', texte: 'Choisir' }));
      x.tailles.choix.forEach(function (v) { champ.appendChild(el('option', { value: v, texte: v })); });
      champ.value = x.taille;
      if (champ.selectedIndex < 0) champ.selectedIndex = 0;
    } else {
      champ = el('input', { type: 'text', 'data-r': 'taille', value: x.taille, maxLength: 20, autocomplete: 'off', placeholder: x.tailles.type === 'Pointure' ? 'Ex. 42' : 'Ex. M' });
    }
    if (champ.value !== x.taille) { var l = trouver(x.c); if (l) { l.taille = champ.value; garder(); } }
    prix = el('p', { classe: 'pn-prix', texte: x.prix == null ? 'Prix à confirmer' : da(x.prix) });
    if (x.prix != null && x.indicatif) prix.appendChild(el('small', { texte: ' prix indicatif' }));
    return el('div', { classe: 'pn-ligne', 'data-c': x.c }, [
      el('img', { src: x.photo, alt: '', width: 76, height: 95, loading: 'lazy' }),
      el('div', null, [
        el('p', { classe: 'pn-nom', texte: x.nom }),
        x.detail ? el('p', { classe: 'pn-det', texte: x.detail }) : null,
        prix,
        el('div', { classe: 'pn-choix' }, [
          el('label', { classe: 'pn-taille' }, [x.tailles.type, champ]),
          el('div', { classe: 'pn-qte' }, [
            el('button', { type: 'button', 'data-r': 'moins', texte: '−', 'aria-label': 'Un exemplaire de moins', disabled: x.qte <= 1 }),
            el('span', { texte: String(x.qte), 'aria-label': pluriel(x.qte, 'exemplaire') }),
            el('button', { type: 'button', 'data-r': 'plus', texte: '+', 'aria-label': 'Un exemplaire de plus', disabled: x.qte >= QTE_MAXI })
          ]),
          el('button', { type: 'button', classe: 'pn-retirer', 'data-r': 'retirer', texte: 'Retirer', 'aria-label': 'Retirer ' + x.nom + ' du panier' })
        ])
      ])
    ]);
  }

  function message(b, plus) {
    var t = ['Bonjour Under Sport Chlef, je souhaite commander :'];
    b.lignes.forEach(function (x, i) {
      t.push((i + 1) + '. ' + (x.qte > 1 ? x.qte + ' × ' : '') + x.id + ', ' + x.tailles.type.toLowerCase() + ' ' + x.taille + ' : ' +
        (x.prix == null ? 'prix à confirmer' : da(x.prix) + (x.qte > 1 ? " l'unité" : '') + (x.indicatif ? ' (prix indicatif)' : '')));
    });
    if (b.total) t.push('Total estimé : ' + da(b.total) + ', hors livraison' + (b.aConfirmer ? ' et hors ' + pluriel(b.aConfirmer, 'article') + ' au prix à confirmer' : '') + '.');
    t.push(reception() === 'retrait' ? 'Je passe récupérer ma commande au magasin.' : 'Livraison dans la wilaya ' + selWilaya.value + '.');
    (plus || []).forEach(function (x) { t.push(x); });
    return t.join('\n');
  }
  function lien(b, plus) { return 'https://wa.me/' + WHATSAPP + '?text=' + encodeURIComponent(message(b, plus)); }

  function majPied() {
    var b = bilan(), notes = ['Hors livraison.'];
    $('pn-champ-wilaya').hidden = reception() === 'retrait';
    $('pn-total-nom').textContent = b.total && (b.aConfirmer || b.indicatif) ? 'Total estimé' : 'Total';
    $('pn-total-val').textContent = b.total ? da(b.total) : 'À confirmer';
    if (b.aConfirmer) notes.push(pluriel(b.aConfirmer, 'article') + ' au prix à confirmer par le magasin.');
    if (b.indicatif) notes.push('Certains prix sont indicatifs.');
    $('pn-note').textContent = notes.join(' ');
    lienWa.href = lien(b);
    $('pn-apres').hidden = !envoye;
    return b;
  }
  function rendre() {
    var b = bilan(), vide = b.lignes.length === 0;
    liste.textContent = '';
    b.lignes.forEach(function (x) { liste.appendChild(ligne(x)); });
    $('pn-vide').hidden = !vide;
    $('pn-suite').hidden = pied.hidden = vide;
    alerte('');
    b = majPied();
    pastille.hidden = !b.articles;
    pastille.textContent = b.articles;
    bouton.setAttribute('aria-label', b.articles ? 'Panier, ' + pluriel(b.articles, 'article') : 'Panier vide');
    var a = $('barre') && $('barre').querySelector('a');
    if (a) {
      if (!a.dataset.texte) { a.dataset.texte = a.textContent; a.dataset.lien = a.getAttribute('href'); }
      a.textContent = b.articles ? 'Voir mon panier (' + b.articles + ')' : a.dataset.texte;
      a.setAttribute('href', b.articles ? '#panier' : a.dataset.lien);
    }
    try { document.dispatchEvent(new CustomEvent('usc:panier', { detail: b })); } catch (e) {}
  }
  function ouvrir(c) {
    rendre();
    if (!dlg.open) dlg.showModal();
    var ch = typeof c === 'string' && liste.querySelector('[data-c="' + c + '"] [data-r="taille"]');
    if (ch && !ch.value) ch.focus();
  }

  /* Validation : chaque article a sa pointure ou sa taille, puis WhatsApp s'ouvre avec toute la commande */
  function controle() {
    var manque = null;
    [].forEach.call(liste.querySelectorAll('[data-r="taille"]'), function (ch) {
      var vide = !ch.value.trim();
      ch.classList.toggle('manque', vide);
      if (vide && !manque) manque = ch;
    });
    if (manque) { manque.focus(); return 'Indiquez la pointure ou la taille de chaque article.'; }
    if (reception() === 'livraison' && !selWilaya.value) {
      selWilaya.classList.add('manque'); selWilaya.focus();
      return 'Choisissez votre wilaya de livraison.';
    }
    return '';
  }
  function valider(e) {
    var pb = controle(), b;
    if (pb) { e.preventDefault(); alerte(pb); return; }
    alerte('');
    b = bilan();
    if (typeof USC.surValidation !== 'function') { lienWa.href = lien(b); envoye = true; $('pn-apres').hidden = false; return; }
    /* Client connecté : la commande est d'abord enregistrée, puis WhatsApp s'ouvre */
    e.preventDefault();
    if (lienWa.getAttribute('aria-disabled') === 'true') return;
    lienWa.setAttribute('aria-disabled', 'true');
    Promise.resolve().then(function () { return USC.surValidation(b, { reception: reception(), wilaya: selWilaya.value }); })
      .catch(function () { return null; })
      .then(function (r) {
        var url = lien(b, r && r.lignes);
        lienWa.removeAttribute('aria-disabled');
        envoye = true;
        if (r && r.vider) { lignes = []; garder(); }
        rendre();
        window.location.href = url;
      });
  }

  /* Mise en place */
  var USC = window.USC = {
    whatsapp: WHATSAPP, da: da, el: el, pluriel: pluriel,
    ouvrir: function () { ouvrir(); }, rendre: function () { rendre(); }, bilan: bilan,
    lire: function () { return JSON.parse(JSON.stringify(lignes)); },
    remplacer: function (l) { lignes = (Array.isArray(l) ? l : []).slice(0, MAXI); garder(); rendre(); },
    surValidation: null
  };
  var nav = document.querySelector('.tete nav');
  if (!nav || !window.HTMLDialogElement) return;
  lignes = relire();
  bouton = el('button', { type: 'button', classe: 'tete-ic', id: 'bt-panier' });
  bouton.innerHTML = ICONE_SAC + '<span class="pastille" hidden></span>';
  pastille = bouton.querySelector('.pastille');
  bouton.addEventListener('click', function () { ouvrir(); });
  nav.appendChild(bouton);
  construire();
  [].forEach.call(document.querySelectorAll('[data-article]'), function (b) { b.textContent = 'Ajouter au panier'; });
  if ($('fa-cmd')) $('fa-cmd').textContent = 'Ajouter au panier';
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-article]');
    if (b) { e.preventDefault(); e.stopImmediatePropagation(); ajouter(b.dataset.article); return; }
    var a = e.target.closest && e.target.closest('#barre a');
    if (a && a.getAttribute('href') === '#panier') { e.preventDefault(); ouvrir(); }
  }, true);
  rendre();
})();
