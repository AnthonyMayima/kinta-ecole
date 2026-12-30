/* Kinta École — confort d'utilisation.
   1. Rubriques du menu repliables : un grand menu (direction : une trentaine de pages) ne montre
      d'abord que l'essentiel ; la rubrique de la page ouverte se déplie toute seule.
   2. Favoris : l'étoile à côté du titre épingle la page en haut du menu (8 au plus).
   3. Aide au premier passage : une courte explication s'affiche la première fois qu'on ouvre
      une page ; le bouton « ? » la remontre.
   4. Tableaux compacts : lignes plus serrées et deux fois plus de lignes par page.
   Les préférences sont gardées sur ce poste, pour chaque utilisateur. */
(function(){
'use strict';

const cle = nom => 'kinta_' + nom + '_' + (CU?.id || 'anonyme');
const lire = (nom, defaut) => { try { const v = JSON.parse(localStorage.getItem(cle(nom))); return v ?? defaut; } catch (_) { return defaut; } };
const ecrire = (nom, v) => { try { localStorage.setItem(cle(nom), JSON.stringify(v)); } catch (_) {} };
const menu = () => document.querySelector('.sb-nav');
const rubrique = p => menu()?.querySelector('.sb-item[data-p="' + CSS.escape(p) + '"]');
const pageCourante = () => (document.querySelector('.page-wrap > .page.on')?.id || '').replace(/^page-/, '');

/* ════════ 1. Rubriques repliables ════════ */
// Seul le menu de la direction est long (une trentaine de pages) : on y replie d'abord ce qui sert
// moins souvent. Les autres profils ont des menus courts, qui restent tout ouverts.
const REPLIEES_PAR_DEFAUT = { admin: ['Vie scolaire', 'Équipe & familles', 'Boutique de l\'école', 'Réglages'] };

function pagesDe(sec){
  const out = [];
  for (let n = sec.nextElementSibling; n && !n.classList.contains('sb-sec'); n = n.nextElementSibling)
    if (n.classList.contains('sb-item')) out.push(n);
  return out;
}
const sectionDe = item => { let n = item?.previousElementSibling; while (n && !n.classList.contains('sb-sec')) n = n.previousElementSibling; return n?.dataset.sec ? n : null; };

function etatSections(){
  const garde = lire('menu_rubriques', null);
  if (garde && typeof garde === 'object') return garde;
  const etat = {};
  (REPLIEES_PAR_DEFAUT[CU?.role] || []).forEach(s => { etat[s] = false; });
  return etat;
}

function preparerSections(){
  menu()?.querySelectorAll('.sb-sec').forEach(sec => {
    if (sec.dataset.sec || sec.classList.contains('sb-sec-fav')) return;
    const nom = sec.textContent.trim();
    sec.dataset.sec = nom;
    sec.textContent = '';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sb-sec-btn';
    b.innerHTML = '<span class="sb-sec-nom"></span><span class="sb-sec-badge" aria-hidden="true" hidden></span>'
      + '<svg class="sb-sec-chev" viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>';
    b.querySelector('.sb-sec-nom').textContent = nom;
    b.addEventListener('click', () => basculerSection(sec));
    sec.appendChild(b);
  });
}

function appliquerSections(){
  const etat = etatSections();
  menu()?.querySelectorAll('.sb-sec[data-sec]').forEach(sec => {
    const ouverte = etat[sec.dataset.sec] !== false;
    sec.classList.toggle('sb-sec-fermee', !ouverte);
    sec.querySelector('.sb-sec-btn')?.setAttribute('aria-expanded', String(ouverte));
    pagesDe(sec).forEach(it => it.classList.toggle('sb-ferme', !ouverte));
  });
  majBadgesSections();
}

function basculerSection(sec, ouvrir){
  const etat = { ...etatSections() };
  const ouverte = etat[sec.dataset.sec] !== false;
  const voulu = ouvrir ?? !ouverte;
  if (voulu === ouverte) return;
  etat[sec.dataset.sec] = voulu;
  ecrire('menu_rubriques', etat);
  appliquerSections();
}

// Une rubrique repliée affiche le total de ses pastilles rouges, pour ne rien manquer.
function majBadgesSections(){
  menu()?.querySelectorAll('.sb-sec[data-sec]').forEach(sec => {
    const total = pagesDe(sec).filter(it => !it.hidden).reduce((s, it) => {
      const b = it.querySelector('.sb-badge');
      if (!b || b.hidden || b.style.display === 'none') return s;
      return s + (parseInt(b.textContent, 10) || 0);
    }, 0);
    const fermee = sec.classList.contains('sb-sec-fermee');
    const pastille = sec.querySelector('.sb-sec-badge'), bouton = sec.querySelector('.sb-sec-btn');
    if (!pastille || !bouton) return;
    pastille.textContent = total > 99 ? '99+' : String(total);
    pastille.hidden = !(fermee && total > 0);
    bouton.setAttribute('aria-label', sec.dataset.sec + (fermee && total > 0 ? ', ' + total + ' à traiter' : ''));
  });
}

/* ════════ 2. Favoris ════════ */
const MAX_FAVORIS = 8;
const favoris = () => { const l = lire('favoris', []); return Array.isArray(l) ? l.filter(p => typeof p === 'string') : []; };

function montrerInfobulle(el, nom){
  if (window.innerWidth <= 900 || !document.body.classList.contains('sidebar-collapsed') || typeof sidebarTooltip === 'undefined') return;
  const r = el.getBoundingClientRect();
  sidebarTooltip.textContent = nom;
  sidebarTooltip.style.left = (r.right + 14) + 'px';
  sidebarTooltip.style.top = Math.max(24, Math.min(window.innerHeight - 24, r.top + r.height / 2)) + 'px';
  sidebarTooltip.classList.add('visible');
}
const cacherInfobulle = () => { if (typeof hideSidebarTooltip === 'function') hideSidebarTooltip(); };

function copieFavori(p, original){
  const c = original.cloneNode(true);
  ['data-p', 'onclick', 'hidden', 'aria-hidden'].forEach(a => c.removeAttribute(a));
  c.classList.remove('on', 'sb-ferme');
  c.classList.add('sb-fav');
  c.dataset.fav = p;
  // Les pastilles gardent la trace de l'original pour rester à jour, sans dupliquer d'identifiant.
  c.querySelectorAll('[id]').forEach(x => { x.dataset.copieDe = x.id; x.removeAttribute('id'); });
  const nom = original.getAttribute('aria-label') || original.textContent.replace(/\s+/g, ' ').trim();
  c.setAttribute('aria-label', nom + ' (favori)');
  c.setAttribute('role', 'button');
  c.tabIndex = 0;
  c.addEventListener('click', () => { cacherInfobulle(); nav(p, original); });
  c.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.click(); }
    if (e.key === 'Escape') cacherInfobulle();
  });
  c.addEventListener('mouseenter', () => montrerInfobulle(c, nom));
  c.addEventListener('focus', () => montrerInfobulle(c, nom));
  c.addEventListener('mouseleave', cacherInfobulle);
  c.addEventListener('blur', cacherInfobulle);
  return c;
}

function rendreFavoris(){
  const m = menu();
  if (!m) return;
  let tete = m.querySelector('.sb-sec-fav');
  if (!tete) {
    tete = document.createElement('div');
    tete.className = 'sb-sec sb-sec-fav';
    tete.textContent = 'Mes favoris';
    m.prepend(tete);
  }
  m.querySelectorAll('.sb-fav').forEach(x => x.remove());
  const liste = CU ? favoris().map(p => [p, rubrique(p)]).filter(([p, it]) => it && canAccessPage(p)) : [];
  let apres = tete;
  liste.forEach(([p, it]) => { const c = copieFavori(p, it); apres.after(c); apres = c; });
  tete.hidden = !liste.length;
  synchroFavoris();
  majEtoile();
}

function synchroFavoris(){
  document.querySelectorAll('.sb-fav [data-copie-de]').forEach(x => {
    const o = document.getElementById(x.dataset.copieDe);
    if (!o) return;
    x.textContent = o.textContent;
    x.hidden = o.hidden;
    x.style.display = o.style.display;
  });
  const p = pageCourante();
  document.querySelectorAll('.sb-fav').forEach(c => c.classList.toggle('on', c.dataset.fav === p));
}

function majEtoile(){
  const b = document.getElementById('tb-fav');
  if (!b) return;
  const p = pageCourante(), it = p && rubrique(p);
  const possible = !!(CU && it && !it.hidden);
  b.hidden = !possible;
  const actif = possible && favoris().includes(p);
  b.classList.toggle('on', actif);
  b.setAttribute('aria-pressed', String(actif));
  const t = actif ? 'Retirer cette page de mes favoris' : 'Épingler cette page en haut du menu';
  b.title = t;
  b.setAttribute('aria-label', t);
}

window.basculerFavoriPage = function(){
  const p = pageCourante();
  if (!p || !rubrique(p)) return;
  let l = favoris();
  if (l.includes(p)) {
    l = l.filter(x => x !== p);
    toast('Page retirée de vos favoris');
  } else {
    if (l.length >= MAX_FAVORIS) { toast(MAX_FAVORIS + ' favoris au plus : retirez-en un d\'abord (étoile pleine sur sa page)', 'red'); return; }
    l.push(p);
    toast('Page épinglée en haut du menu');
  }
  ecrire('favoris', l);
  rendreFavoris();
};

/* ════════ 3. Aide au premier passage ════════ */
const AIDE_PAGES = {
  dashboard: ['Tableau de bord', 'Les chiffres de l\'école et vos tâches du jour. Astuce : l\'étoile à côté du titre de chaque page l\'épingle en haut du menu, et les rubriques du menu se replient d\'un clic sur leur nom.'],
  espace: ['Mon espace', 'Votre semaine de cours et votre cahier de textes : notez ce qui a été fait en classe et les devoirs donnés.'],
  bureau: ['Mon bureau', 'Ce qui attend une action de votre part : inscriptions à décider, dossiers incomplets, appels non faits, absences répétées… La pastille rouge du menu en donne le nombre.'],
  reunions: ['Notes & réunions', 'Les notes de service et les comptes rendus des réunions, avec les décisions prises.'],
  eleves: ['Élèves & inscriptions', 'La liste des élèves. Inscrivez un élève, ouvrez sa fiche depuis la liste, ou importez une liste entière depuis Excel.'],
  classes: ['Classes', 'Les classes de l\'école, par cycle. Créez les classes avant d\'inscrire les élèves ; « Créer plusieurs classes » en ajoute plusieurs à la fois.'],
  scolarite: ['Frais & paiements', 'Encaissements : enregistrer un paiement et remettre le reçu. Impayés : ce que chaque famille doit encore. Recouvrement : le taux payé par classe. Tarifs & frais : les montants de l\'année.'],
  calendrier: ['Année & calendrier', 'Le calendrier de l\'année (congés, examens, événements) et les réglages de l\'année scolaire.'],
  notes: ['Notes', 'Choisissez la classe, la matière et le trimestre, puis saisissez les notes de chaque évaluation. Les familles voient les notes publiées dans Kinta Famille.'],
  bulletins: ['Bulletins & examens', 'Les conseils de classe et les bulletins du trimestre (validés par la direction avant d\'aller aux familles), les bulletins du mois et les examens d\'État (BEPC, BAC).'],
  programme: ['Programme & professeurs', 'Les matières et leurs coefficients, et le professeur de chaque matière dans chaque classe.'],
  cours: ['Sujets & progression', 'Les sujets d\'évaluation et leurs corrigés, la progression du programme, les fiches de préparation et les visites de classe.'],
  appel: ['Appel & absences', 'Faites l\'appel classe par classe, puis suivez les absences, les retards et l\'assiduité de chaque élève.'],
  discipline: ['Discipline', 'Les incidents signalés, à traiter puis traités. « Signaler à l\'administration » en ajoute un.'],
  edt: ['Emploi du temps', 'L\'emploi du temps de l\'année, affiché par classe ou par professeur.'],
  tresorerie: ['Trésorerie', 'Les entrées et sorties d\'argent de l\'école (caisse, banque, Mobile Money) et les dépenses.'],
  comptabilite: ['Comptabilité', 'Les produits du mois (frais de scolarité dus) ne sont pas les encaissements (l\'argent reçu) : le tableau de rapprochement explique l\'écart. Viennent ensuite le journal, le grand livre, la balance et le bilan.'],
  stats: ['Statistiques', 'Les résultats et les effectifs de l\'année ou du trimestre choisi, et un rapport complet à imprimer.'],
  direction: ['Direction', 'Le parapheur (documents à signer), les dossiers du personnel, le rapport de l\'école et le budget.'],
  accueil: ['Accueil & documents', 'Les registres de l\'accueil : documents délivrés, tirages et fournitures, courrier, visiteurs et sorties, rendez-vous et dossiers des élèves.'],
  employes: ['Personnel', 'Les fiches du personnel, la masse salariale et la présence moyenne.'],
  paie: ['Paie & présences', 'La paie du mois, les présences du personnel et les avances sur salaire.'],
  communication: ['Convocations & messages', 'Les convocations des parents, les communications de l\'école et les demandes envoyées par les familles depuis Kinta Famille.'],
  parents: ['Accès parents & élèves', 'Les codes d\'accès que les familles utilisent pour suivre leurs enfants dans l\'application Kinta Famille.'],
  caisse: ['Caisse', 'La vente des tenues, fournitures et autres articles de l\'école.'],
  produits: ['Articles & stock', 'Les articles vendus par l\'école, leur prix et leur stock.'],
  ventes: ['Ventes', 'L\'historique des ventes de la boutique de l\'école.'],
  services: ['Sécurité & services', 'Les sauvegardes, l\'historique des modifications de notes et les paiements en ligne.'],
  controle: ['Contrôle et sauvegarde', 'Les sessions de caisse, les inventaires, la traçabilité des actions et la protection des données.'],
  parametres: ['Paramètres', 'Les informations de l\'école, les comptes des utilisateurs et leurs rôles.'],
};

function retirerAide(){ document.querySelectorAll('.aide-page').forEach(x => x.remove()); majBoutonAide(); }

function majBoutonAide(){
  const b = document.getElementById('tb-aide');
  if (!b) return;
  const p = pageCourante();
  b.hidden = !(CU && AIDE_PAGES[p]);
  const ouverte = !!document.querySelector('.aide-page');
  b.setAttribute('aria-expanded', String(ouverte));
  b.classList.toggle('on', ouverte);
}

window.afficherAidePage = function(force){
  const p = pageCourante(), aide = AIDE_PAGES[p], page = document.getElementById('page-' + p);
  if (force && document.querySelector('.aide-page')) { retirerAide(); return; }
  retirerAide();
  if (!CU || !aide || !page) return;
  const vues = lire('aide_vue', {});
  if (!force && (lire('aide_off', false) || vues[p])) return;
  vues[p] = 1;
  ecrire('aide_vue', vues);
  const carte = document.createElement('div');
  carte.className = 'aide-page';
  carte.setAttribute('role', 'note');
  carte.innerHTML = '<div class="aide-ic" aria-hidden="true">?</div><div class="aide-txt"><div class="aide-t"></div><p></p>'
    + '<div class="aide-act"><button type="button" class="btn btn-green btn-sm" data-aide="ok">Compris</button>'
    + (lire('aide_off', false) ? '' : '<button type="button" class="btn btn-outline btn-sm" data-aide="off">Ne plus afficher d\'aide</button>')
    + '</div></div>';
  carte.querySelector('.aide-t').textContent = aide[0];
  carte.querySelector('p').textContent = aide[1];
  carte.querySelector('[data-aide="ok"]').addEventListener('click', retirerAide);
  carte.querySelector('[data-aide="off"]')?.addEventListener('click', () => {
    ecrire('aide_off', true);
    retirerAide();
    toast('L\'aide ne s\'affichera plus d\'elle-même. Le bouton « ? » en haut la remontre.');
  });
  page.prepend(carte);
  majBoutonAide();
};

/* ════════ 4. Tableaux compacts ════════ */
const GRAND_ETABLISSEMENT = 400;

function appliquerCompact(actif){
  document.body.classList.toggle('tables-compactes', actif);
  const b = document.getElementById('tb-compact');
  if (b) {
    b.setAttribute('aria-pressed', String(actif));
    b.classList.toggle('on', actif);
    const t = actif ? 'Revenir à l\'affichage normal des tableaux' : 'Affichage compact des tableaux (plus de lignes par page)';
    b.title = t;
    b.setAttribute('aria-label', t);
  }
}

window.basculerCompact = function(){
  const actif = !document.body.classList.contains('tables-compactes');
  ecrire('tables_compactes', actif);
  appliquerCompact(actif);
  // Les tableaux paginés se redessinent avec la nouvelle taille de page.
  if (typeof currentPage === 'object') Object.keys(currentPage).forEach(k => { currentPage[k] = 1; });
  const p = pageCourante();
  if (p && canAccessPage(p)) { try { nav(p, rubrique(p)); } catch (_) {} }
  toast(actif ? 'Tableaux compacts : ' + taillePage() + ' lignes par page' : 'Tableaux en affichage normal');
};

function proposerCompact(){
  if (!CU || lire('tables_compactes', null) !== null || lire('compact_propose', false)) return;
  const nb = typeof ECOLE !== 'undefined' && ECOLE.elevesActifs ? ECOLE.elevesActifs(db).length : (db?.eleves || []).length;
  if (nb < GRAND_ETABLISSEMENT) return;
  ecrire('compact_propose', true);
  toast(nb + ' élèves : le bouton « tableaux compacts » en haut de l\'écran affiche plus de lignes à la fois.');
}

/* ════════ Raccordement ════════ */
const _permissionsAvantConfort = window.applyRolePermissions;
window.applyRolePermissions = function(){
  _permissionsAvantConfort.apply(this, arguments);
  appliquerCompact(!!CU && lire('tables_compactes', false) === true);
  rendreFavoris();
  // Les permissions ont pu cacher la rubrique « Mes favoris » : on la recalcule après rendu.
  appliquerSections();
  majBoutonAide();
};

const _navAvantConfort = window.nav;
window.nav = function(p, el){
  const avant = pageCourante();
  const ok = _navAvantConfort.apply(this, arguments);
  if (!ok) return ok;
  const ici = pageCourante();
  // La rubrique de la page ouverte se déplie, sauf si la page est déjà dans les favoris.
  const sec = sectionDe(rubrique(ici));
  if (sec && sec.classList.contains('sb-sec-fermee') && !favoris().includes(ici)) basculerSection(sec, true);
  synchroFavoris();
  majEtoile();
  // Un simple rafraîchissement de la même page (tableaux compacts…) garde l'aide ouverte.
  if (ici !== avant) afficherAidePage(false);
  else majBoutonAide();
  return ok;
};

const _badgesAvantConfort = window.updateEcoleBadges;
window.updateEcoleBadges = function(){
  const r = _badgesAvantConfort?.apply(this, arguments);
  synchroFavoris();
  majBadgesSections();
  return r;
};

const _initAvantConfort = window.initApp;
window.initApp = async function(){
  const r = await _initAvantConfort.apply(this, arguments);
  majEtoile();
  afficherAidePage(false);
  proposerCompact();
  return r;
};

preparerSections();
appliquerSections();
})();
