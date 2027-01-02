'use strict';
/* ════════════════════════════════════════════
   KINTA FAMILLE — UNE APPLICATION, DEUX ESPACES
   Parents : plusieurs enfants, même d'écoles différentes, sur le même téléphone.
   Élèves (de la 4e à la Terminale) : matières, devoirs à rendre, fichiers.
   Les dernières informations reçues restent lisibles sans connexion.
════════════════════════════════════════════ */
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+$)/g, ' ') + ' FCFA';
const date = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
const note = v => v === null || v === undefined || v === '' ? '—' : String(Math.round(Number(v) * 100) / 100).replace('.', ',');
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const jourIci = () => iso(new Date());
const plus = (d, n) => ECOLE.addDays(d, n);
const TRI = { T1: '1er trimestre', T2: '2e trimestre', T3: '3e trimestre' }, COMP = { A: 'Acquis', EC: 'En cours', NA: 'Non acquis' };
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const jourDe = d => new Date(d + 'T12:00:00').getDay();
const taille = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round((n || 0) / 1024)) + ' Ko';
function lireLocal(cle, defaut){ try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; } catch (_) { return defaut; } }
const garder = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch (_) {} };

/* ── Dessins ── */
const TRACES = {
  accueil: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', notes: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>', frais: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>', messages: '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.7-5A8 8 0 1 1 21 12z"/>', plus: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
  livre: '<path d="M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2z"/><path d="M4 21a2 2 0 0 0 2 0h14"/>', fichiers: '<path d="M3 7a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>', cloche: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>', retour: '<path d="M15 5l-7 7 7 7"/>', suite: '<path d="M9 5l7 7-7 7"/>',
  heure: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', cal: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 10h18M8 2v4M16 2v4"/>', absent: '<circle cx="10" cy="8" r="4"/><path d="M3 21a7 7 0 0 1 12-5M17 17l4 4M21 17l-4 4"/>', famille: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20a7 7 0 0 1 14 0"/><circle cx="17.5" cy="9.5" r="2.5"/><path d="M18 14.5a5 5 0 0 1 4 5"/>', doc: '<path d="M6 2h8l5 5v15H6z"/><path d="M14 2v5h5M9 13h6M9 17h6"/>', bas: '<path d="M12 3v12M7 11l5 5 5-5M4 21h16"/>', ok: '<path d="M5 13l4 4L19 7"/>', croix: '<path d="M6 6l12 12M18 6L6 18"/>', envoi: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>', photo: '<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11H3V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/>', cible: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>', tel: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>', sortir: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', info: '<path d="M3 11v3l12 5V6zM15 9a4 4 0 0 1 0 7M7 15v5"/>', echange: '<path d="M4 8h15l-4-4M20 16H5l4 4"/>'
};
const ico = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${TRACES[n] || TRACES.doc}</svg>`;
const COULEURS = ['#2b5fb8', '#0b7a6b', '#b4490f', '#7a3fa8', '#a3274b', '#3f6f1f', '#8a5a00', '#1f6f8b', '#5b4bbd', '#944040'];
const couleur = nom => COULEURS[[...String(nom)].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % COULEURS.length];

/* Photos de l'école : la famille pour les parents, la cour de récréation pour les élèves. Une photo par jour. */
const PHOTOS = { parents: ['famille', 'marelle', 'corde', 'classe'], eleves: ['football', 'corde', 'marelle', 'classe'] };
const numJour = () => Math.floor(Date.now() / 86400000);
const photo = (nom, petite = true) => `/assets/img/${nom}${petite ? '-s' : ''}.jpg`;
const photoDuJour = () => { const l = PHOTOS[espace] || PHOTOS.parents; return photo(l[numJour() % l.length]); };
const vide = t => `<div class="vide">${esc(t)}</div>`;
const badge = (t, c = '') => `<span class="badge ${c}">${esc(t)}</span>`;
const carte = (titre, corps, action = '') => `<section class="card">${titre ? `<div class="hd"><h2>${esc(titre)}</h2>${action}</div>` : ''}${corps}</section>`;
const ligne = (g, d = '', av = '') => `<div class="row">${av}<div class="c">${g}</div>${d ? `<div class="dr">${d}</div>` : ''}</div>`;
const lien = (action, icone, t, s = '', d = '', c = '') => `<button type="button" class="row" onclick="${action}">${icone ? `<span class="ic ${c}">${ico(icone)}</span>` : ''}<span class="c"><strong>${esc(t)}</strong>${s ? `<em>${s}</em>` : ''}</span>${d}<span class="fl">${ico('suite')}</span></button>`;
function avis(t, mal){ const a = $('avis'); a.textContent = t; a.className = mal ? 'mal' : ''; a.hidden = false; clearTimeout(avis.t); avis.t = setTimeout(() => { a.hidden = true; }, 4500); }
function feuille(html){ $('feuille-corps').innerHTML = html; if (!$('feuille').open) $('feuille').showModal(); }
const fermer = () => $('feuille').close();
$('feuille').addEventListener('click', ev => { if (ev.target === $('feuille')) fermer(); });

/* ════════════════ ÉTAT ════════════════ */
const CLES = { parents: 'kinta_parent_comptes', eleves: 'kinta_eleve_comptes' };
let espace = location.pathname.startsWith('/parents') ? 'parents' : location.pathname.startsWith('/eleves') ? 'eleves' : lireLocal('kinta_app_espace', '');
let comptes = [], enfants = [], actif = 0, page = 'accueil', param = '', chargement = false, horsLigne = '', installation = null, minuterie = null;
const PARENT = () => espace === 'parents';
const cleCache = () => 'kinta_app_cache_' + espace;
const moi = () => enfants[actif];

/* ── Serveur ── */
async function api(jeton, chemin, corps){
  let r; try { r = await fetch('/api/' + espace + chemin, { method: corps ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(jeton ? { Authorization: 'Bearer ' + jeton } : {}) }, body: corps && JSON.stringify(corps) }); }
  catch (_) { throw Object.assign(new Error('Pas de connexion. Réessayez quand le réseau revient.'), { reseau: true }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Erreur ' + r.status), { status: r.status });
  return d;
}
const lireFichier = f => new Promise((ok, non) => { if (f.size > 10 * 1024 * 1024) return non(new Error('Fichier trop lourd : 10 Mo au maximum')); const r = new FileReader(); r.onload = () => ok({ nom: f.name || 'document', data: r.result }); r.onerror = () => non(new Error('Fichier illisible')); r.readAsDataURL(f); });
async function chercherFichier(id){
  const r = await fetch('/api/' + espace + '/fichiers/' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + moi().compte.token } }).catch(() => { throw new Error('Pas de connexion'); });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Document indisponible');
  return r.blob();
}
function enregistrerBlob(blob, nom){ const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = String(nom).replace(/[\\/:*?"<>|]/g, '-'); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); avis('Téléchargé : ' + nom); }
/* Une image s'affiche dans l'application ; un PDF s'ouvre dans le lecteur du téléphone. */
async function ouvrirBlob(promesse, nom){
  const image = /\.(png|jpe?g|webp)$/i.test(nom), pdf = /\.pdf$/i.test(nom), w = pdf ? window.open('', '_blank') : null;
  try {
    const b = await promesse(), url = URL.createObjectURL(b);
    if (image) feuille(`<h2>${esc(nom)}</h2><img class="visu" src="${url}" alt="${esc(nom)}"/><button class="btn b2" style="margin-top:12px" onclick="fermer()">Fermer</button>`);
    else if (w){ w.location = url; setTimeout(() => URL.revokeObjectURL(url), 120000); }
    else enregistrerBlob(b, nom);
  } catch (e) { w?.close(); avis(e.message, true); }
}
/* Tous les fichiers affichés passent par ce registre : aucun nom de fichier dans le code de la page. */
let docs = [];
const doc = (nom, obtenir) => docs.push({ nom, obtenir }) - 1;
const docServeur = (id, nom) => doc(nom, () => chercherFichier(id));
const docPDF = (nom, faire) => doc(nom, async () => new Blob([faire().sortie()], { type: 'application/pdf' }));
const ouvrirDoc = i => ouvrirBlob(docs[i].obtenir, docs[i].nom);
const telechargerDoc = async i => { try { enregistrerBlob(await docs[i].obtenir(), docs[i].nom); } catch (e) { avis(e.message, true); } };
const boutonsDoc = i => `<div class="actions"><button type="button" class="btn petit b2" onclick="ouvrirDoc(${i})">Ouvrir</button><button type="button" class="btn petit" onclick="telechargerDoc(${i})">${ico('bas')} Télécharger</button></div>`;

/* ════════════════ CONNEXION ════════════════ */
function choisirEspace(e){ espace = e; garder('kinta_app_espace', e); enfants = []; actif = 0; demarrer(); }
function pageEntree(){
  coquille(false); document.body.className = '';
  $('contenu').className = 'plein';
  $('contenu').innerHTML = `<div class="photo-haut grande" style="background-image:url('${photo('famille')}')" role="img" aria-label="Une maman et sa fille consultent l'application devant l'école"></div><div class="entree"><div class="marque"><img src="/assets/icons/favicon.svg" alt=""/><span>Kinta<small>Famille</small></span></div><h1>L'école dans votre téléphone</h1><p>Qui utilise l'application ?</p>
    <button class="porte" onclick="choisirEspace('parents')"><span class="ic">${ico('famille')}</span><span><strong>Je suis parent</strong><em>Bulletins, absences, frais et messages</em></span></button>
    <button class="porte v" onclick="choisirEspace('eleves')"><span class="ic">${ico('livre')}</span><span><strong>Je suis élève</strong><em>De la 4e à la Terminale : cours, devoirs, fichiers</em></span></button></div>`;
}
function pageConnexion(message = '', ajout = false){
  coquille(false); document.body.className = espace; const c = ajout ? {} : comptes[0] || {};
  $('contenu').className = 'plein';
  $('contenu').innerHTML = `<div class="photo-haut" style="background-image:url('${photo(PARENT() ? 'famille' : 'football')}')" aria-hidden="true"></div><div class="entree" style="flex:0 1 auto"><div class="marque"><img src="/assets/icons/favicon.svg" alt=""/><span>Kinta<small>Famille</small></span></div><h1>${ajout ? 'Ajouter un enfant' : PARENT() ? 'Espace parents' : 'Espace élève'}</h1><p>${PARENT() ? 'Les codes sont sur le papier remis par le secrétariat.' : 'Réservé aux élèves de la 4e à la Terminale. Tes codes sont sur le papier remis par le secrétariat.'}</p></div>
    <div class="feuille-c" style="flex:1"><form id="c-form"><label class="l" for="c-ecole">Code de l'école</label><input id="c-ecole" autocomplete="organization" autocapitalize="characters" placeholder="Ex. LAU482" value="${esc(c.ecole || '')}" required/>
      <label class="l" for="c-ident">${PARENT() ? 'Votre numéro de téléphone' : 'Ton matricule'}</label><input id="c-ident" ${PARENT() ? 'type="tel" inputmode="tel" autocomplete="tel" placeholder="06 123 45 67"' : 'autocapitalize="characters" autocomplete="username" placeholder="E26-0001"'} value="${esc(c.ident || '')}" required/>
      <label class="l" for="c-code">${PARENT() ? 'Code parent' : 'Code élève'}</label><input id="c-code" inputmode="numeric" autocomplete="one-time-code" placeholder="6 chiffres" required/>
      <div class="err" id="c-err" role="alert"${message ? '' : ' hidden'}>${esc(message)}</div><button class="btn" id="c-btn" style="margin-top:18px">Se connecter</button></form>
      <div class="centre" style="margin-top:10px"><button class="lien" onclick="${ajout ? 'afficher()' : 'autreEspace()'}">${ajout ? 'Annuler' : PARENT() ? 'Je suis élève' : 'Je suis parent'}</button></div></div>`;
  $('c-form').onsubmit = connexion;
}
const autreEspace = () => choisirEspace(PARENT() ? 'eleves' : 'parents');
async function connexion(ev){
  ev.preventDefault(); const btn = $('c-btn'), err = $('c-err'); err.hidden = true; btn.disabled = true; btn.textContent = 'Connexion…';
  const codeEcole = $('c-ecole').value.trim().toUpperCase(), ident = $('c-ident').value.trim();
  try {
    const r = await api('', '/connexion', { codeEcole, code: $('c-code').value.trim(), [PARENT() ? 'tel' : 'matricule']: ident });
    const cle = codeEcole + '|' + (PARENT() ? ident.replace(/\D/g, '').slice(-9) : ident.toUpperCase()), c = { cle, token: r.token, ecole: codeEcole, ident };
    comptes = PARENT() ? [...comptes.filter(x => x.cle !== cle), c] : [c]; garder(CLES[espace], comptes);
    const avant = enfants.length; page = 'accueil'; await charger();
    if (avant && enfants.length > avant) avis('Ajouté : ' + (enfants.length - avant) + ' enfant(s)');
  } catch (e) { err.textContent = e.message; err.hidden = false; }
  finally { btn.disabled = false; btn.textContent = 'Se connecter'; }
}
function deconnexion(cle){
  if (!confirm(cle ? 'Retirer cet accès de ce téléphone ?' : 'Se déconnecter de ce téléphone ?')) return;
  comptes = cle ? comptes.filter(c => c.cle !== cle) : []; garder(CLES[espace], comptes); localStorage.removeItem(cleCache()); enfants = []; actif = 0; page = 'accueil'; demarrer();
}

/* ── Chargement : le réseau d'abord, sinon les dernières informations gardées ── */
async function charger(){
  if (chargement) return; chargement = true;
  try {
    const garde = moi() && moi().compte.cle + moi().e.id, liste = [], erreurs = [], cache = lireLocal(cleCache(), {}), pourEspace = espace; horsLigne = '';
    const vues = await Promise.all(comptes.map(c => api(c.token, '/espace').then(v => ({ c, v }), e => ({ c, e }))));
    if (pourEspace !== espace) return;
    for (let { c, v, e } of vues){
      if (e?.status === 401){ comptes = comptes.filter(x => x !== c); garder(CLES[espace], comptes); delete cache[c.cle]; erreurs.push(c.ecole + ' : ' + e.message); continue; }
      if (v) cache[c.cle] = { v, le: new Date().toISOString() };
      else if (cache[c.cle]){ v = cache[c.cle].v; horsLigne = cache[c.cle].le; }
      else { erreurs.push((c.ecole ? c.ecole + ' : ' : '') + e.message); continue; }
      for (const x of PARENT() ? v.famille.enfants || [] : [v.eleve]) if (x && !liste.some(y => y.e.id === x.id && y.compte.ecole === c.ecole)) liste.push({ compte: c, vue: v, e: x, actions: PARENT() ? v.actions : true, lues: new Set(v.lues || []) });
    }
    garder(cleCache(), cache);
    enfants = liste; actif = Math.max(0, enfants.findIndex(x => x.compte.cle + x.e.id === garde));
    if (!enfants.length) return pageConnexion(erreurs[0] || (comptes.length ? 'Aucun enfant inscrit n\'est associé à ce numéro.' : ''));
    if (erreurs.length) avis(erreurs.join(' · '), true);
    afficher();
  } finally { chargement = false; }
}

/* ════════════════ NAVIGATION ════════════════ */
const MENUS = {
  parents: [['accueil', 'accueil', 'Accueil'], ['resultats', 'notes', 'Résultats'], ['frais', 'frais', 'Frais'], ['messages', 'messages', 'Messages'], ['plus', 'plus', 'Plus']],
  eleves: [['accueil', 'accueil', 'Accueil'], ['matieres', 'livre', 'Matières'], ['fichiers', 'fichiers', 'Fichiers'], ['resultats', 'notes', 'Résultats'], ['plus', 'plus', 'Plus']]
};
const TITRES = { resultats: 'Notes et bulletins', bulletin: 'Bulletin', frais: 'Frais de scolarité', payer: 'Payer par Mobile Money', messages: 'Messages', plus: 'Plus', matieres: 'Mes matières', fichiers: 'Mes fichiers', notifs: 'Notifications', info: 'Information', edt: 'Emploi du temps', vie: 'Présence et conduite', calendrier: 'Calendrier', famille: 'Ma famille', absence: 'Annoncer une absence', planning: 'Mon planning', simulateur: 'Simuler ma moyenne', communications: 'Communications', comptes: 'Accès sur ce téléphone' };
const nonLues = x => (x.e.notifications || []).filter(n => !x.lues.has(n.id));
function coquille(oui){ $('barre').hidden = !oui; $('bas').hidden = !oui; }
function aller(p, a = '', remplace = false){
  const racine = MENUS[espace].some(m => m[0] === p);
  history[remplace || (racine && MENUS[espace].some(m => m[0] === page)) ? 'replaceState' : 'pushState']({ page: p, param: a }, '');
  page = p; param = a; afficher(true);
}
window.addEventListener('popstate', ev => { if (!espace || !enfants.length) return; if ($('feuille').open) fermer(); page = ev.state?.page || 'accueil'; param = ev.state?.param || ''; afficher(true); });
function choisir(i){ actif = i; if (page === 'bulletin' || page === 'matiere' || page === 'info') return aller('accueil', '', true); afficher(); }
function afficher(neuf){
  if (!enfants.length) return demarrer();
  clearTimeout(minuterie); docs = [];
  const x = moi(), { vue, e } = x, n = enfants.reduce((s, y) => s + nonLues(y).length, 0), racine = MENUS[espace].some(m => m[0] === page), boite = $('contenu'), haut = boite.scrollTop;
  document.body.className = espace; coquille(true);
  document.querySelector('meta[name=theme-color]').content = PARENT() ? '#2563eb' : '#2563eb';
  $('titre').textContent = page === 'accueil' ? vue.ecole.nom || 'Kinta École' : page === 'matiere' ? matiereDe(e, param)?.nom || 'Matière' : page === 'matieres' && PARENT() ? 'Cours et devoirs' : TITRES[page] || 'Kinta École';
  $('sous-titre').textContent = page === 'accueil' ? 'Année ' + (vue.ecole.annee || '') : PARENT() ? e.prenom + ' · ' + e.classe : e.classe;
  $('b-retour').hidden = racine; $('b-retour').innerHTML = ico('retour');
  $('cloche').innerHTML = ico('cloche') + (n ? `<b>${n > 99 ? '99+' : n}</b>` : ''); $('cloche').setAttribute('aria-label', 'Notifications' + (n ? ', ' + n + ' non lues' : ''));
  const courant = racine ? page : { bulletin: 'resultats', payer: 'frais', matiere: 'matieres', planning: 'accueil', absence: 'messages' }[page] || '';
  $('bas').innerHTML = MENUS[espace].map(([p, i, t]) => `<button type="button" class="${p === courant ? 'on' : ''}"${p === courant ? ' aria-current="page"' : ''} onclick="aller('${p}')"><span>${ico(i)}</span>${t}${p === 'frais' && e.finances?.echu > 0 ? '<i></i>' : ''}</button>`).join('');
  const choixEnfant = PARENT() && enfants.length > 1 && !['notifs', 'famille', 'comptes', 'plus', 'info', 'bulletin', 'payer'].includes(page);
  boite.className = neuf ? 'entre' : ''; if (neuf) void boite.offsetWidth;
  boite.innerHTML = (horsLigne ? `<div class="info a">Hors connexion. Informations du ${esc(new Date(horsLigne).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }))}.</div>` : '')
    + (choixEnfant ? `<div class="puces" aria-label="Enfant">${enfants.map((y, i) => `<button type="button" class="${i === actif ? 'on' : ''}" aria-pressed="${i === actif}" onclick="choisir(${i})">${esc(y.e.prenom)}${nonLues(y).length ? '<i class="pt"></i>' : ''}</button>`).join('')}</div>` : '')
    + (PAGES[page] || PAGES.accueil)(x);
  boite.scrollTop = neuf ? 0 : haut;
  APRES[page]?.(x);
}

/* ════════════════ DONNÉES UTILES ════════════════ */
const matiereDe = (e, id) => (e.matieres || []).find(m => m.id === id);
const faits = () => lireLocal('kinta_devoirs_faits', []);
function cocher(id, oui){ garder('kinta_devoirs_faits', [...faits().filter(x => x !== id), ...(oui ? [id] : [])].slice(-300)); afficher(); }
const copies = vue => new Map((vue.envois || []).filter(v => v.type === 'rendu').map(v => [v.ref_id, v]).reverse());
function devoirs({ vue, e }){
  const ici = jourIci(), c = PARENT() ? new Map() : copies(vue);
  return [...(e.cahier || []).filter(x => x.devoirs && (!x.pourLe || x.pourLe >= ici)).map(x => ({ id: x.id, t: x.devoirs, m: x.matiere, mid: x.matiereId, p: x.pourLe })), ...(e.ressources || []).filter(r => r.dateLimite && r.dateLimite >= ici).map(r => ({ id: r.id, t: r.titre, m: r.matiere, mid: r.matiereId, p: r.dateLimite, rendu: r.rendu, copie: c.get(r.id) }))].sort((a, b) => (a.p || '9').localeCompare(b.p || '9'));
}
const estFait = d => d.rendu ? !!d.copie : faits().includes(d.id);
const listeDevoirs = l => l.map(d => `<div class="row">${d.rendu && !PARENT() ? `<span class="ic ${d.copie ? 'g' : 'a'}">${ico(d.copie ? 'ok' : 'envoi')}</span>` : PARENT() ? '' : `<input type="checkbox" aria-label="Fait" ${faits().includes(d.id) ? 'checked' : ''} onchange="cocher('${esc(d.id)}',this.checked)"/>`}<button type="button" class="c" style="border:0;background:none;text-align:left;padding:0" onclick="aller('matiere','${esc(d.mid)}')"><strong>${esc(d.m)}</strong><em class="txt">${esc(d.t)}</em></button><div class="dr">${d.copie ? badge(d.copie.statut === 'Corrigé' ? 'Corrigé' : 'Rendu', 'g') : d.p ? date(d.p) : ''}</div></div>`).join('') || vide('Aucun devoir en attente');
function agenda({ vue, e }){
  const ici = jourIci(), cal = vue.calendrier || {};
  return [...(e.evenements || []).map(x => ({ d: x.date, t: x.titre, b: '', l: x.type || 'Activité', s: [x.heure, x.lieu, x.description].filter(Boolean).join(' · ') })), ...(cal.trimestres || []).filter(x => x.compositions).map(x => ({ d: x.compositions, t: 'Compositions du ' + (TRI[x.id] || x.nom), b: 'r', l: 'Compositions' })), ...(cal.trimestres || []).map(x => ({ d: x.debut, t: 'Début du ' + (TRI[x.id] || x.nom), b: 'g', l: 'Rentrée' })), ...(cal.conges || []).map(x => ({ d: x.debut > ici ? x.debut : x.fin, t: x.nom + ' (du ' + date(x.debut) + ' au ' + date(x.fin) + ')', b: 'g', l: 'Vacances' })), ...(cal.feries || []).map(x => ({ d: x.date, t: x.nom, b: 'a', l: 'Férié' }))].filter(x => x.d >= ici).sort((a, b) => a.d.localeCompare(b.d));
}
function jourDeCours(vue, d){ const cal = vue.calendrier || {}, t = cal.trimestres || []; return (!t.length || t.some(x => d >= x.debut && d <= x.fin)) && !(cal.conges || []).some(c => d >= c.debut && d <= c.fin) && !(cal.feries || []).some(f => f.date === d); }
function prochainsCours({ vue, e }){
  for (let i = 0; i < 60; i++){ const d = plus(jourIci(), i), l = (e.emploiDuTemps || []).filter(c => c.jour === jourDe(d)); if (l.length && jourDeCours(vue, d)) return { d, l: l.sort((a, b) => a.debut.localeCompare(b.debut)) }; }
  return null;
}
const remplace = (e, d, c) => (e.remplacements || []).find(r => r.date === d && r.debut === c.debut);
function blocCours(e, c, d){
  const r = d && remplace(e, d, c), h = new Date().toTimeString().slice(0, 5), ici = d === jourIci() && c.debut <= h && h < c.fin;
  return `<div class="cours${ici ? ' now' : ''}" style="--c:${couleur(c.matiere)}"><time><b>${esc(c.debut)}</b>${esc(c.fin)}</time><div><strong>${esc(c.matiere || 'Cours')}</strong><em>${esc([r ? '' : c.prof, c.salle && (/salle/i.test(c.salle) ? c.salle : 'Salle ' + c.salle)].filter(Boolean).join(' · '))}</em>${r ? `<div>${badge(r.prof ? 'Remplacé par ' + r.prof : r.absent + ' absent(e) : étude surveillée', 'a')}</div>` : ''}</div></div>`;
}
/* Bulletins des deux sortes, du plus récent au plus ancien. */
const tousBulletins = e => [...(e.bulletinsMensuels || []).map(b => ({ cle: b.mois, titre: 'Bulletin ' + ECOLE.deMois(b.mois), b })), ...(e.bulletins || []).slice().reverse().map(b => ({ cle: b.trimestre, titre: 'Bulletin du ' + TRI[b.trimestre], b, tri: true }))];
const nomPDF = t => t + ' - ' + moi().e.prenom + ' ' + moi().e.nom + '.pdf';
const docBulletin = (x, y) => docPDF(nomPDF(y.titre), () => KPDF.bulletin(x.vue.ecole, x.e, y.b));
const docEDT = x => docPDF(nomPDF('Emploi du temps'), () => KPDF.emploiDuTemps(x.vue.ecole, 'EMPLOI DU TEMPS — ' + x.e.classe, x.e.emploiDuTemps));
/* Moyennes du trimestre en cours, calculées par l'école comme le bulletin : celles du bulletin
   s'il est publié, sinon toutes les notes publiées du trimestre (pas seulement les dernières affichées). */
function sourceMoyennes(e){
  const b = (e.bulletins || []).find(y => y.trimestre === e.trimestreEnCours && !y.maternelle);
  if (b && (b.lignes || []).length && b.lignes.every(l => l.matiereId)) return { type: 'bulletin', b, lignes: b.lignes };
  if (Array.isArray(e.moyennesEnCours)) return { type: 'notes', lignes: e.moyennesEnCours };
  return null;
}
function moyennesMatieres(e){
  const src = sourceMoyennes(e);
  if (src){
    const par = new Map(src.lignes.map(l => [l.matiereId, l]));
    return (e.matieres || []).map(m => { const l = par.get(m.id) || {}; return { ...m, moyenne: l.moyenne ?? null, devoirs: l.devoirs ?? null, composition: l.composition ?? null, nbDevoirs: l.nbDevoirs || 0, nbCompositions: l.nbCompositions || 0 }; });
  }
  // Informations gardées d'une version précédente du serveur : seulement les dernières notes.
  const evs = (e.notesRecentes || []).filter(n => n.trimestre === e.trimestreEnCours).map(n => ({ matiereId: n.matiereId, type: n.type, sur: 20, notes: { moi: n.note } }));
  return (e.matieres || []).map(m => ({ ...m, ...SCOLAIRE.moyenneMatiere(evs.filter(v => v.matiereId === m.id), 'moi', e.calculMoyenne) }));
}
// Même calcul que le bulletin : points de chaque matière arrondis au centième, puis total ÷ coefficients.
const moyenneGenerale = l => SCOLAIRE.moyenneGeneraleLignes(l);
const REGLES_CALCUL = { '50-50': 'la moyenne des devoirs et la note de composition comptent à parts égales', '1-2': 'la composition compte deux fois plus que la moyenne des devoirs', toutes: 'toutes les notes comptent de la même façon' };

/* ── Évolution des bulletins du mois : l'élève et, en comparaison, la moyenne de la classe ── */
const COUL_ELEVE = () => PARENT() ? '#2563eb' : '#2563eb', COUL_CLASSE = '#959cae';
let courbe = null;
const moisCourt = m => { const [y, n] = String(m).split('-').map(Number); return n ? new Date(y, n - 1, 1).toLocaleDateString('fr-FR', { month: 'short' }) : m; };
function courbeMensuelle(e){
  courbe = null;
  const p = (e.bulletinsMensuels || []).filter(b => !b.maternelle && b.moyenne !== null && b.moyenne !== undefined).slice().sort((a, b) => a.mois.localeCompare(b.mois));
  if (e.maternelle || !p.length) return '';
  if (p.length < 2) return carte('Évolution mois par mois', '<p class="mini">La courbe apparaîtra avec le deuxième bulletin du mois.</p>');
  const W = 320, H = 170, G = 26, D = 74, T = 14, B = 22, L = W - G - D, Ht = H - T - B, qui = PARENT() ? e.prenom : 'Toi', c = COUL_ELEVE();
  const X = i => G + i * L / (p.length - 1), Y = v => T + Ht * (1 - Math.min(20, Math.max(0, v)) / 20), f = n => n.toFixed(1);
  const trace = (k, coul) => { const pts = p.map((b, i) => b[k] === null || b[k] === undefined ? null : [X(i), Y(b[k])]).filter(Boolean); return `<polyline points="${pts.map(([x, y]) => f(x) + ',' + f(y)).join(' ')}" fill="none" stroke="${coul}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${pts.map(([x, y]) => `<circle cx="${f(x)}" cy="${f(y)}" r="4" fill="${coul}" stroke="#fff" stroke-width="2"/>`).join('')}`; };
  // Étiquettes de fin : écartées si les deux valeurs sont proches, avec un trait vers leur point.
  const fin = p[p.length - 1], xe = X(p.length - 1);
  const etiquettes = [[fin.moyenne, qui + ' ' + note(fin.moyenne), 'fin'], [fin.moyenneClasse, 'Classe ' + note(fin.moyenneClasse), 'fin cl']].filter(x => x[0] !== null && x[0] !== undefined).map(x => ({ y0: Y(x[0]), y: Y(x[0]), t: x[1], k: x[2] }));
  if (etiquettes.length === 2 && Math.abs(etiquettes[0].y - etiquettes[1].y) < 14){ const [a, b] = etiquettes[0].y <= etiquettes[1].y ? etiquettes : [etiquettes[1], etiquettes[0]], m = (a.y + b.y) / 2; a.y = m - 7; b.y = m + 7; }
  const fins = etiquettes.map(x => `${Math.abs(x.y - x.y0) > 1 ? `<line x1="${f(xe + 5)}" y1="${f(x.y0)}" x2="${f(xe + 9)}" y2="${f(x.y)}" stroke="#c3c8d6" stroke-width="1"/>` : ''}<text class="${x.k}" x="${f(xe + 11)}" y="${f(x.y + 4)}">${esc(x.t)}</text>`).join('');
  const grille = [0, 5, 15, 20].map(v => `<line x1="${G}" x2="${W - D}" y1="${f(Y(v))}" y2="${f(Y(v))}" stroke="#e2e8f0" stroke-width="1"/>`).join('') + [0, 10, 20].map(v => `<text x="${G - 6}" y="${f(Y(v) + 3.5)}" text-anchor="end">${v}</text>`).join('');
  const moisTxt = p.map((b, i) => `<text x="${f(X(i))}" y="${H - 6}" text-anchor="middle">${esc(moisCourt(b.mois))}</text>`).join('');
  const resume = p.map(b => b.label + ' ' + note(b.moyenne) + (b.moyenneClasse !== null && b.moyenneClasse !== undefined ? ' (classe ' + note(b.moyenneClasse) + ')' : '')).join(' ; ');
  courbe = { p, qui, c, X, W };
  return carte('Évolution mois par mois', `<div class="legende"><span><i style="background:${c}"></i>${esc(qui)}</span><span><i style="background:${COUL_CLASSE}"></i>Moyenne de la classe</span><span><i class="tirets"></i>10, la moyenne</span></div>
    <div class="courbe" id="courbe" tabindex="0" aria-describedby="courbe-aide"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc('Moyennes des bulletins du mois : ' + resume)}">${grille}
      <line x1="${G}" x2="${W - D}" y1="${f(Y(10))}" y2="${f(Y(10))}" stroke="#5b6b80" stroke-width="1.5" stroke-dasharray="6 4"/>
      ${trace('moyenneClasse', COUL_CLASSE)}${trace('moyenne', c)}${fins}${moisTxt}
      <line class="cx" x1="0" x2="0" y1="${T}" y2="${T + Ht}" stroke="#5b6b80" stroke-width="1" visibility="hidden"/><rect class="zone" x="0" y="0" width="${W}" height="${H}" fill="transparent"/></svg><div class="bulle" hidden></div></div>
    <p class="mini" id="courbe-aide">Touchez la courbe pour voir les chiffres d'un mois.</p>
    <details class="detail"><summary>Voir les chiffres</summary><table><thead><tr><th>Mois</th><th>${esc(qui)}</th><th>Classe</th><th>Rang</th></tr></thead><tbody>${p.slice().reverse().map(b => `<tr><td>${esc(b.label)}</td><td>${note(b.moyenne)}</td><td>${note(b.moyenneClasse)}</td><td>${b.rang ? esc(b.rang) + '/' + esc(b.effectif) : '—'}</td></tr>`).join('')}</tbody></table></details>`);
}
function activerCourbe(){
  const w = $('courbe'); if (!w || !courbe) return;
  const { p, qui, c, X, W } = courbe, svg = w.querySelector('svg'), cx = svg.querySelector('.cx'), bulle = w.querySelector('.bulle');
  let i = -1;
  const montrer = n => {
    i = Math.max(0, Math.min(p.length - 1, n)); const x = X(i), k = svg.clientWidth / W;
    cx.setAttribute('x1', x); cx.setAttribute('x2', x); cx.setAttribute('visibility', 'visible');
    const titre = document.createElement('strong'); titre.textContent = p[i].label; bulle.replaceChildren(titre);
    for (const [nom, v, coul] of [[qui, p[i].moyenne, c], ['Classe', p[i].moyenneClasse, COUL_CLASSE]]){
      if (v === null || v === undefined) continue;
      const r = document.createElement('div'), cle = document.createElement('i'), val = document.createElement('b'), lib = document.createElement('span');
      cle.style.background = coul; val.textContent = note(v); lib.textContent = nom; r.append(cle, val, lib); bulle.append(r);
    }
    bulle.hidden = false;
    bulle.style.left = Math.max(0, Math.min(w.clientWidth - bulle.offsetWidth, x * k - bulle.offsetWidth / 2)) + 'px';
  };
  const cacher = () => { i = -1; cx.setAttribute('visibility', 'hidden'); bulle.hidden = true; };
  const versIndice = ev => { const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / (r.width / W); return Math.round((x - X(0)) / (X(1) - X(0))); };
  svg.onpointermove = svg.onpointerdown = ev => montrer(versIndice(ev));
  svg.onpointerleave = ev => { if (ev.pointerType === 'mouse') cacher(); };
  w.onkeydown = ev => { if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight'){ ev.preventDefault(); montrer((i < 0 ? p.length - 1 : i) + (ev.key === 'ArrowLeft' ? -1 : 1)); } else if (ev.key === 'Escape') cacher(); };
  w.onfocus = () => { if (i < 0) montrer(p.length - 1); };
  w.onblur = cacher;
}

/* ── Échéances : les frais d'un même jour sont additionnés ── */
const groupesFrais = f => f?.echeancesParDate || ECOLE.grouperEcheances(f?.echeances || [], jourIci());

/* ════════════════ NOTIFICATIONS : chacune mène à sa page ════════════════ */
const TYPES = { incident: ['absent', 'r', 'Incident'], convocation: ['cal', 'a', 'Convocation'], information: ['info', '', 'Information'], bulletin: ['notes', 'g', 'Bulletin'], ressource: ['livre', '', 'Cours'], correction: ['ok', 'g', 'Correction'] };
const ligneNotif = (n, x, i) => { const [ic, c] = TYPES[n.type] || TYPES.information, neuf = !x.lues.has(n.id); return `<button type="button" class="row" onclick="ouvrirNotif(${i},'${esc(n.id)}')"><span class="ic ${c}">${ico(ic)}</span><span class="c"><strong>${esc(n.titre)}</strong><em>${PARENT() && enfants.length > 1 ? esc(x.e.prenom) + ' · ' : ''}${date(n.date)}${n.rdv ? ' · rendez-vous le ' + date(n.rdv) + (n.heure ? ' à ' + esc(n.heure) : '') : ''}${n.fichier ? ' · document joint' : ''}</em></span>${neuf ? '<i class="pt" title="Non lu"></i>' : ''}<span class="fl">${ico('suite')}</span></button>`; };
function marquerLu(x, ids){
  enfants.filter(y => y.compte === x.compte).forEach(y => ids.forEach(id => y.lues.add(id)));
  if (x.actions && ids.length) api(x.compte.token, '/lu', { ids }).catch(() => {});
}
function ouvrirNotif(i, id){
  const x = enfants[i], n = x.e.notifications.find(y => y.id === id); if (!n) return;
  actif = i; marquerLu(x, [id]);
  const l = n.lien || {};
  if (l.page === 'bulletin'){ const cle = l.mois || l.trimestre; if (tousBulletins(x.e).some(b => b.cle === cle)) return aller('bulletin', cle); return aller('resultats'); }
  if (l.page === 'matiere') return aller('matiere', l.matiereId);
  if (l.page === 'frais' && PARENT()) return aller('frais');
  aller('info', id);
}
function toutLu(){ for (const c of comptes){ const l = enfants.filter(x => x.compte === c); if (l.length) marquerLu(l[0], [...new Set(l.flatMap(x => nonLues(x).map(n => n.id)))]); } afficher(); }

/* ════════════════ PAGES ════════════════ */
function resumeSemaine(x){
  const { vue, e } = x, du = plus(jourIci(), -7), notes = (e.notesRecentes || []).filter(n => n.date >= du && Number.isFinite(Number(n.note)) && n.note !== ''), abs = (e.absences.dernieres || []).filter(a => a.date >= du), dv = devoirs(x).filter(d => d.p && d.p <= plus(jourIci(), 7)), evs = agenda(x).filter(a => a.d <= plus(jourIci(), 7));
  const l = [];
  l.push(notes.length ? `${notes.length} nouvelle(s) note(s) : ${notes.slice(0, 4).map(n => n.matiere + ' ' + note(n.note) + '/20').join(', ')}` : 'Pas de nouvelle note');
  l.push(abs.length ? `${abs.filter(a => a.type === 'absence').length} absence(s) et ${abs.filter(a => a.type === 'retard').length} retard(s)` : 'Aucune absence ni retard');
  l.push(dv.length ? `${dv.length} devoir(s) à rendre dans les 7 jours : ${[...new Set(dv.map(d => d.m))].join(', ')}` : 'Aucun devoir à rendre dans les 7 jours');
  if (e.finances?.echu > 0) l.push(money(e.finances.echu) + ' de frais en retard');
  if (evs.length) l.push('À venir : ' + evs.slice(0, 2).map(a => a.t + ' le ' + date(a.d)).join(', '));
  void vue; return l;
}
async function partagerResume(){
  const x = moi(), t = `${x.e.prenom} ${x.e.nom}, ${x.e.classe}\nSemaine du ${date(plus(jourIci(), -7))} au ${date(jourIci())}\n` + resumeSemaine(x).map(l => '• ' + l).join('\n');
  try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); avis('Résumé copié : collez-le dans un message'); } } catch (_) { /* partage annulé */ }
}
/* Planning de l'élève : les devoirs sont répartis sur les soirs qui précèdent, deux tâches au plus par soir ;
   les soirs libres servent à réviser les matières les plus faibles. */
function planning(x){
  const { e } = x, ici = jourIci(), jours = Array.from({ length: 7 }, (_, i) => ({ d: plus(ici, i), t: [] })), restants = devoirs(x).filter(d => !estFait(d));
  for (const d of restants){
    const fin = d.p ? Math.max(0, Math.round((Date.parse(d.p) - Date.parse(ici)) / 86400000) - 1) : 6; if (fin > 6) continue;
    let k = fin; while (k > 0 && jours[k].t.length >= 2) k--; if (jours[k].t.length >= 2) k = fin;
    jours[k].t.push({ id: d.id, mid: d.mid, m: d.m, t: d.t, p: d.p, rendu: d.rendu });
  }
  const faibles = moyennesMatieres(e).filter(m => m.moyenne !== null).sort((a, b) => a.moyenne - b.moyenne).slice(0, 4); let n = 0;
  if (faibles.length) for (const j of jours) if (!j.t.length || (j.t.length < 2 && [0, 3, 6].includes(jourDe(j.d)))){ const m = faibles[n++ % faibles.length]; j.t.push({ id: 'REV-' + j.d + '-' + m.id, mid: m.id, m: m.nom, t: 'Réviser 30 minutes' + (m.moyenne < 10 ? ' (moyenne ' + note(m.moyenne) + ')' : ''), revision: true }); }
  return jours;
}
const nomJour = d => d === jourIci() ? 'Aujourd\'hui' : d === plus(jourIci(), 1) ? 'Demain' : JOURS[jourDe(d)] + ' ' + date(d).slice(0, 5);
const ligneTache = t => `<div class="row"><input type="checkbox" aria-label="Fait" ${faits().includes(t.id) ? 'checked' : ''} onchange="cocher('${esc(t.id)}',this.checked)"/><button type="button" class="c" style="border:0;background:none;text-align:left;padding:0" onclick="aller('matiere','${esc(t.mid)}')"><strong>${esc(t.m)}</strong><em class="txt">${esc(t.t)}</em></button><div class="dr">${t.p ? 'pour le ' + date(t.p).slice(0, 5) : badge('Révision', 'n')}</div></div>`;

const FRAIS_TYPE = { 'Réussi': 'g', 'Échoué': 'r' };
const PAGES = {
  accueil: x => {
    const { vue, e } = x, i = actif, p = prochainsCours(x), neuves = nonLues(x), b = tousBulletins(e)[0], dv = devoirs(x), aFaire = dv.filter(d => !estFait(d));
    const rac = PARENT() ? [['payer', 'frais', 'Payer'], ['absence', 'absent', 'Absence'], ['matieres', 'livre', 'Devoirs'], ['edt', 'heure', 'Horaires']] : [['planning', 'cal', 'Planning'], ['edt', 'heure', 'Horaires'], ['simulateur', 'cible', 'Simuler'], ['fichiers', 'fichiers', 'Fichiers']];
    const jour = !PARENT() && planning(x)[0];
    return `<div class="eleve photo" style="--photo:url('${photoDuJour()}')"><div class="av">${esc((e.prenom || '?')[0])}</div><div><strong>${esc(e.prenom)} ${esc(e.nom)}</strong><small>${esc(e.classe)}${e.matricule ? ' · ' + esc(e.matricule) : ''}${vue.ecole?.nom ? '<br>' + esc(vue.ecole.nom) : ''}</small></div></div>
      <div class="raccourcis">${rac.filter(r => r[0] !== 'payer' || (vue.paiement || []).length).map(([a, ic, t]) => `<button type="button" onclick="aller('${a}')">${ico(ic)}${t}</button>`).join('')}</div>
      ${neuves.length ? carte('Nouveau (' + neuves.length + ')', neuves.slice(0, 4).map(n => ligneNotif(n, x, i)).join(''), '<button class="lien" onclick="aller(\'notifs\')">Tout voir</button>') : ''}
      ${PARENT() ? carte('Sa semaine', resumeSemaine(x).map(l => `<div class="row"><div class="c">${esc(l)}</div></div>`).join(''), '<button class="lien" onclick="partagerResume()">Partager</button>') : carte('Ce soir', jour.t.map(ligneTache).join('') || vide('Rien à faire ce soir'), '<button class="lien" onclick="aller(\'planning\')">7 jours</button>')}
      <div class="chiffres"><button type="button" class="chiffre" onclick="aller('resultats')"><span>${b ? esc(b.tri ? TRI[b.cle] : b.b.label) : 'Moyenne'}</span><strong>${b && !b.b.maternelle ? note(b.b.moyenne) + '/20' : '—'}</strong></button>
        ${PARENT() && e.finances ? `<button type="button" class="chiffre ${e.finances.echu > 0 ? 'bad' : 'good'}" onclick="aller('frais')"><span>${e.finances.echu > 0 ? 'Frais en retard' : 'Frais'}</span><strong>${e.finances.echu > 0 ? money(e.finances.echu) : 'À jour'}</strong></button>` : `<button type="button" class="chiffre" onclick="aller('planning')"><span>Devoirs à faire</span><strong>${aFaire.length}</strong></button>`}
        <button type="button" class="chiffre" onclick="aller('vie')"><span>Absences</span><strong>${e.absences.total}</strong></button><button type="button" class="chiffre" onclick="aller('vie')"><span>Retards</span><strong>${e.absences.retards}</strong></button></div>
      ${p ? `<div class="hd" style="padding:0 2px"><h2>${p.d === jourIci() ? 'Cours d\'aujourd\'hui' : 'Prochains cours : ' + nomJour(p.d).toLowerCase()}</h2><button class="lien" onclick="aller('edt')">Semaine</button></div>${p.l.map(c => blocCours(e, c, p.d)).join('')}` : ''}
      ${PARENT() ? carte('Devoirs à faire', listeDevoirs(dv.slice(0, 5))) : ''}`;
  },
  notifs: () => {
    const l = enfants.flatMap((x, i) => (x.e.notifications || []).map(n => ({ n, x, i }))).filter((y, k, t) => t.findIndex(z => z.n.id === y.n.id) === k).sort((a, b) => String(b.n.date).localeCompare(String(a.n.date)));
    return carte('', l.map(({ n, x, i }) => ligneNotif(n, x, i)).join('') || vide('Aucune notification')) + (enfants.some(x => nonLues(x).length) ? '<button class="btn b2" onclick="toutLu()">Tout marquer comme lu</button>' : '');
  },
  info: x => {
    const n = (x.e.notifications || []).find(y => y.id === param); if (!n) return vide('Cette information n\'est plus disponible');
    const [ic, c, t] = TYPES[n.type] || TYPES.information;
    return carte('', `<div class="row"><span class="ic ${c}">${ico(ic)}</span><div class="c"><strong style="font-size:17px">${esc(n.titre)}</strong><em>${esc(t)} · ${date(n.date)}${PARENT() ? ' · ' + esc(x.e.prenom) : ''}</em></div></div>${n.rdv ? `<div class="info a">Rendez-vous le <strong>${date(n.rdv)}${n.heure ? ' à ' + esc(n.heure) : ''}</strong>${n.lieu ? '<br>' + esc(n.lieu) : ''}${n.statut !== 'Envoyée' ? '<br>' + esc(n.statut) : ''}</div>` : ''}<p class="txt">${esc(n.texte)}</p>${n.fichier ? `<div class="info" style="margin-top:12px">${ico('doc')} <strong>${esc(n.fichier.nom)}</strong> · ${taille(n.fichier.taille)}${boutonsDoc(docServeur(n.fichier.id, n.fichier.nom))}</div>` : ''}${n.type === 'convocation' ? reponseConvocation(n, x) : ''}`)
      + (['convocation', 'incident'].includes(n.type) ? '<button class="btn b2" onclick="aller(\'vie\')">Voir la présence et la conduite</button>' : '');
  },
  communications: x => { const l = (x.e.notifications || []).filter(n => (n.type || 'information') === 'information'); return carte('', l.map(n => ligneNotif(n, x, actif)).join('') || vide('Aucune communication de l\'école')); },
  resultats: x => {
    const { e } = x, l = tousBulletins(e), m = moyennesMatieres(e).filter(y => y.moyenne !== null), g = moyenneGenerale(m);
    return `${e.bulletinBloque ? '<div class="info a">Le bulletin sera visible après régularisation des frais en retard. Contactez le secrétariat.</div>' : ''}
      ${carte('Bulletins', l.map(y => lien(`aller('bulletin','${esc(y.cle)}')`, 'doc', y.titre, y.b.maternelle ? 'Appréciations' : `Rang ${esc(y.b.rang || '—')} sur ${esc(y.b.effectif)} · classe ${note(y.b.moyenneClasse)}`, y.b.maternelle ? '' : `<strong class="nb ${y.b.moyenne < 10 ? 'bas' : 'haut'}">${note(y.b.moyenne)}</strong>`)).join('') || vide('Les bulletins apparaissent ici dès que l\'école les publie.'))}
      ${courbeMensuelle(e)}
      ${m.length && !e.maternelle ? carte('Ce trimestre, par matière', m.slice().sort((a, b) => b.moyenne - a.moyenne).map(y => `<div class="barre"><span>${esc(y.nom)}</span><div><i style="width:${y.moyenne * 5}%"></i></div><strong class="${y.moyenne < 10 ? 'bas' : ''}">${note(y.moyenne)}</strong></div>`).join('') + `<p class="mini">${sourceMoyennes(e)?.type === 'bulletin' ? 'Moyenne générale du bulletin' : 'Moyenne générale avec les notes déjà publiées, calculée comme le bulletin'} : <strong>${note(g)}/20</strong></p>`, PARENT() ? '' : '<button class="lien" onclick="aller(\'simulateur\')">Simuler</button>') : ''}
      ${carte('Dernières notes', (e.notesRecentes || []).slice(0, 20).map(ligneNote).join('') || vide('Aucune note pour le moment'))}`;
  },
  bulletin: x => {
    const y = tousBulletins(x.e).find(b => b.cle === param); if (!y) return vide('Ce bulletin n\'est plus disponible'); const b = y.b;
    return `${carte('', `<div class="moy"><span>${esc(y.titre)}</span><br>${b.maternelle ? '' : `<strong class="${b.moyenne < 10 ? 'bas' : ''}">${note(b.moyenne)}</strong><span>/20</span><br><span>${b.rang ? 'Rang ' + esc(b.rang) + ' sur ' + esc(b.effectif) : ''}</span>`} ${b.decision ? '<br>' + badge(b.decision, 'g') : ''}</div>${boutonsDoc(docBulletin(x, y))}`)}
      ${b.maternelle ? '' : `<div class="chiffres" style="grid-template-columns:repeat(3,1fr)"><div class="chiffre"><span>Classe</span><strong>${note(b.moyenneClasse)}</strong></div><div class="chiffre"><span>Plus forte</span><strong>${note(b.plusForte)}</strong></div><div class="chiffre"><span>Plus faible</span><strong>${note(b.plusFaible)}</strong></div></div>`}
      ${b.observation ? carte('Observation', `<p>${esc(b.observation)}</p>`) : ''}
      ${carte('Matières', b.lignes.map(l => ligne(`<strong>${esc(l.nom)}</strong><em>${esc([l.prof, l.appreciation].filter(Boolean).join(' · '))}${b.maternelle ? '' : ' · coef. ' + esc(l.coef)}</em>`, b.maternelle ? badge(COMP[l.competence] || '—', l.competence === 'A' ? 'g' : 'a') : `<strong class="nb ${l.moyenne !== null && l.moyenne < 10 ? 'bas' : ''}">${note(l.moyenne)}</strong>`)).join(''))}`;
  },
  matieres: x => {
    const { e } = x, dv = devoirs(x).filter(d => PARENT() || !estFait(d)), moy = new Map(moyennesMatieres(e).map(m => [m.id, m.moyenne]));
    return `${dv.length ? carte('Devoirs à faire', listeDevoirs(dv.slice(0, 4)), PARENT() ? '' : '<button class="lien" onclick="aller(\'planning\')">Planning</button>') : ''}<div class="matieres">${(e.matieres || []).map(m => { const n = (e.ressources || []).filter(r => r.matiereId === m.id).length, a = dv.filter(d => d.mid === m.id).length; return `<button type="button" class="matiere" style="--c:${couleur(m.nom)}" onclick="aller('matiere','${esc(m.id)}')"><span class="ic">${esc(m.nom.slice(0, 2))}</span><strong>${esc(m.nom)}</strong><em>${n} document(s)${moy.get(m.id) !== null && moy.get(m.id) !== undefined && !e.maternelle ? ' · ' + note(moy.get(m.id)) + '/20' : ''}</em>${a ? badge(a + ' à faire', 'a') : ''}</button>`; }).join('')}</div>${(e.matieres || []).length ? '' : vide('Les matières ne sont pas encore publiées')}`;
  },
  matiere: x => {
    const { vue, e } = x, m = matiereDe(e, param) || { nom: '' }, res = (e.ressources || []).filter(r => r.matiereId === param), cop = copies(vue), notes = (e.notesRecentes || []).filter(n => n.matiereId === param), aRendre = res.filter(r => r.dateLimite || r.rendu), cours = res.filter(r => !r.dateLimite && !r.rendu), moy = moyennesMatieres(e).find(y => y.id === param)?.moyenne;
    const seances = (e.emploiDuTemps || []).filter(c => c.matiereId === param).sort((a, b) => a.jour - b.jour || a.debut.localeCompare(b.debut));
    return `${carte('', ligne(`<strong style="font-size:17px">${esc(m.nom)}</strong><em>${esc(m.prof || 'Professeur non indiqué')} · coef. ${esc(m.coef ?? '—')}</em><em>${esc(seances.map(c => JOURS[c.jour].slice(0, 3) + ' ' + c.debut).join(', '))}</em>`, e.maternelle ? '' : `<strong class="nb" style="font-size:22px">${note(moy)}</strong><em class="mini">ce trimestre</em>`))}
      ${carte('Devoirs', aRendre.map(r => blocDevoir(r, cop.get(r.id))).join('') || vide('Aucun devoir à rendre'))}
      ${carte('Cours et documents', cours.map(r => `<div class="row"><div class="c"><strong>${esc(r.titre)}</strong><em>${esc(r.type)} · ${date(r.publieLe)}</em>${r.description ? `<p class="mini txt">${esc(r.description)}</p>` : ''}${piece(r)}</div></div>`).join('') || vide('Aucun document publié'))}
      ${carte('Cahier de textes', (e.cahier || []).filter(c => c.matiereId === param).slice(0, 15).map(c => ligne(`<strong>${date(c.date)}</strong><p class="txt">${esc(c.contenu)}</p>${c.devoirs ? `<em>À faire${c.pourLe ? ' pour le ' + date(c.pourLe) : ''} : ${esc(c.devoirs)}</em>` : ''}`)).join('') || vide('Aucune séance récente'))}
      ${carte('Notes', notes.map(ligneNote).join('') || vide('Aucune note'))}`;
  },
  planning: x => `<div class="info">Tes devoirs sont répartis tout seuls sur les soirs avant la date limite. Les soirs plus légers servent à réviser les matières où ta moyenne est la plus basse.</div>${planning(x).map(j => carte(nomJour(j.d), j.t.map(ligneTache).join('') || vide('Libre'))).join('')}`,
  simulateur: x => {
    const e = x.e, l = moyennesMatieres(e).filter(m => m.coef > 0), src = sourceMoyennes(e), tri = TRI[e.trimestreEnCours] || 'trimestre';
    const depart = src?.type === 'bulletin' ? `Point de départ : ton bulletin du ${tri}, ${note(src.b.moyenne)}/20. Le trimestre est terminé : fixe-toi des objectifs pour le suivant.`
      : src ? `Point de départ : tes moyennes du ${tri} avec toutes les notes déjà publiées, calculées comme le bulletin.` : 'Point de départ : tes dernières notes.';
    return `<div class="card centre moy"><span>Ma moyenne générale</span><br><strong id="s-total">—</strong><span>/20</span><div class="mini" id="s-aide"></div></div>
      <p class="mini" style="margin:-4px 2px 12px">${esc(depart)}</p>
      ${carte('Moyenne espérée dans chaque matière', l.map(m => `<div class="barre sim"><label for="s-${esc(m.id)}">${esc(m.nom)}<em class="mini">coef. ${esc(m.coef)}${m.moyenne !== null ? ' · actuelle ' + note(m.moyenne) : ' · pas encore de note'}</em></label><input id="s-${esc(m.id)}" class="s-in" inputmode="decimal" data-id="${esc(m.id)}" data-nom="${esc(m.nom)}" data-coef="${esc(m.coef)}" data-dep="${m.moyenne ?? ''}" data-dev="${m.devoirs ?? ''}" data-comp="${m.composition ?? ''}" data-nd="${m.nbDevoirs || 0}" data-nc="${m.nbCompositions || 0}" value="${m.moyenne === null ? '' : note(m.moyenne)}" placeholder="—" oninput="simuler()"/></div>`).join('') || vide('Les matières ne sont pas encore publiées'))}
      <label class="l" for="s-but">Mon objectif</label><input id="s-but" inputmode="decimal" value="12" oninput="simuler()"/>
      ${l.length ? carte(src?.type === 'bulletin' ? 'Objectifs pour le prochain trimestre' : 'Mes objectifs par matière', `<div id="s-obj" data-src="${esc(src?.type || '')}"></div>`, '<button class="lien" onclick="appliquerObjectifs()">Essayer</button>') : ''}
      <details class="detail"><summary>Comment ma moyenne est calculée</summary><p>Dans chaque matière, ${esc(REGLES_CALCUL[e.calculMoyenne] || REGLES_CALCUL['50-50'])}. Tant qu'il n'y a pas de composition, la moyenne de la matière est celle des devoirs. Elle est arrondie au centième.</p><p>Chaque moyenne est multipliée par le coefficient de sa matière. On additionne ces points, on divise par le total des coefficients et on arrondit au centième. Le bulletin fait exactement ce calcul.</p><p>${src?.type === 'bulletin' ? 'Tes moyennes de départ sont celles de ton bulletin : les deux chiffres sont identiques.' : 'Le bulletin peut encore changer si un professeur n\'a pas publié toutes ses notes ou s\'il reste des évaluations ce trimestre.'}</p></details>
      <p class="mini" style="margin-top:8px">C'est une estimation pour te fixer un but. Seul le bulletin de l'école compte.</p>`;
  },
  fichiers: x => {
    const { vue, e } = x, l = fichiersEleve(x), cats = [...new Set(l.map(f => f.cat))], q = filtreF.q.toLocaleLowerCase('fr'), vus = l.filter(f => (!filtreF.cat || f.cat === filtreF.cat) && (!q || (f.nom + ' ' + f.s).toLocaleLowerCase('fr').includes(q)));
    void vue; void e;
    return `<input id="f-q" type="search" placeholder="Chercher un fichier" aria-label="Chercher un fichier" value="${esc(filtreF.q)}"/><div class="puces" style="margin-top:12px"><button type="button" class="${filtreF.cat ? '' : 'on'}" onclick="filtreF.cat='';afficher()">Tout (${l.length})</button>${cats.map(c => `<button type="button" class="${filtreF.cat === c ? 'on' : ''}" onclick="filtreF.cat=this.dataset.c;afficher()" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      ${carte('', vus.map(f => `<div class="row"><span class="ic ${f.c || ''}">${ico(f.ic || 'doc')}</span><button type="button" class="c" style="border:0;background:none;text-align:left;padding:0" onclick="ouvrirDoc(${f.i})"><strong>${esc(f.nom)}</strong><em>${esc(f.s)}</em></button><button type="button" class="btn petit b2" aria-label="Télécharger ${esc(f.nom)}" onclick="telechargerDoc(${f.i})">${ico('bas')}</button></div>`).join('') || vide('Aucun fichier'))}`;
  },
  frais: x => {
    const { vue, e } = x, f = e.finances; if (!f) return vide('Aucune information'); const enLigne = (vue.paiementsEnLigne || []).filter(p => p.eleveId === e.id), total = f.paye + f.reste;
    const releve = f.paiements.length ? docPDF(nomPDF('Releve des paiements'), () => KPDF.releve(vue.ecole, e, f)) : -1;
    return `${carte('', `<div class="moy"><span>${f.echu > 0 ? 'En retard' : f.reste > 0 ? 'Reste sur l\'année' : 'Tout est réglé'}</span><br><strong class="${f.echu > 0 ? 'bas' : ''}" style="font-size:32px">${money(f.echu > 0 ? f.echu : f.reste)}</strong></div><div class="jauge" role="img" aria-label="Payé ${money(f.paye)} sur ${money(total)}"><i style="width:${total ? Math.round(f.paye / total * 100) : 100}%"></i></div><p class="mini">Payé ${money(f.paye)} sur ${money(total)}${f.prochaine ? '. Prochaine échéance : ' + money(f.prochaine.reste) + ' le ' + date(f.prochaine.echeance) : ''}</p>${(vue.paiement || []).length && f.reste > 0 ? `<button class="btn" style="margin-top:12px" onclick="aller('payer')">${ico('tel')} Payer par Mobile Money</button>` : ''}`)}
      ${enLigne.length ? carte('Paiements Mobile Money', enLigne.slice(0, 6).map(p => ligne(`<strong>${money(p.montant)}</strong><em>${date(p.date)} · ${esc(p.operateur)}${p.simulation ? ' · simulation' : ''}${p.recu ? ' · reçu ' + esc(p.recu) : ''}</em>${p.message ? `<em>${esc(p.message)}</em>` : ''}`, badge(p.statut, FRAIS_TYPE[p.statut] || 'a'))).join('')) : ''}
      ${carte('Échéances', groupesFrais(f).map(c => ligne(`<strong>${date(c.echeance)}</strong>${c.lignes.map(l => `<em>${esc(l.libelle)}${c.lignes.length > 1 ? ' : ' + money(l.reste) : ''}</em>`).join('')}`, `<strong class="nb">${money(c.reste)}</strong>${c.retard ? '<br>' + badge('En retard', 'r') : ''}`)).join('') || vide('Tout est réglé, merci !'))}
      ${carte('Reçus', f.paiements.slice().reverse().map(p => { const i = docRecu(x, p); return `<button type="button" class="row" onclick="telechargerDoc(${i})"><span class="ic g">${ico('bas')}</span><span class="c"><strong>${money(p.montant)}</strong><em>Reçu ${esc(p.num)} · ${date(p.date)} · ${esc(p.mode)}</em></span></button>`; }).join('') || vide('Aucun paiement enregistré'), releve >= 0 ? `<button class="lien" onclick="telechargerDoc(${releve})">Relevé (PDF)</button>` : '')}`;
  },
  payer: () => '<div id="pay"></div>',
  messages: x => {
    const { vue, e, actions } = x, NOMS = { document: 'Demande de document', message: 'Message', rendezvous: 'Demande de rendez-vous', justificatif: 'Justificatif', reponse: 'Réponse à une convocation', absence: 'Absence annoncée' };
    return `${actions ? carte('', lien('formulaire(\'message\')', 'envoi', 'Écrire à l\'école', 'Secrétariat et direction') + lien('formulaire(\'rendezvous\')', 'cal', 'Demander un rendez-vous') + lien('demanderDocument()', 'fichiers', 'Demander un document', 'Attestation, certificat, relevé de notes…') + lien('aller(\'absence\')', 'absent', 'Annoncer une absence', 'Prévenir avant que l\'enfant manque')) : ''}
      ${carte('Mes envois', (vue.envois || []).filter(v => v.eleve_id === e.id).map(v => { const [du, au] = String(v.ref_id || '').split('|'); return `<div class="row"><div class="c"><strong>${esc(NOMS[v.type] || v.type)}</strong> ${badge(v.statut === 'Traité' ? 'Traité' : 'Envoyé', v.statut === 'Traité' ? 'g' : 'a')}<em>${date(v.cree_le)}${v.type === 'absence' && du ? ' · du ' + date(du) + ' au ' + date(au) : ''}</em><p class="txt">${esc(v.texte)}</p>${v.fichier_nom ? `<em>Pièce jointe : ${esc(v.fichier_nom)}</em>` : ''}${v.reponse ? `<div class="info g" style="margin:8px 0 0"><strong>L'école :</strong> ${esc(v.reponse)}</div>` : ''}</div></div>`; }).join('') || vide('Aucun envoi'))}`;
  },
  absence: x => `<form id="a-form" class="card"><p>Prévenez l'école que <strong>${esc(x.e.prenom)}</strong> sera absent(e).</p><div class="deux"><div><label class="l" for="a-du">Du</label><input id="a-du" type="date" min="${jourIci()}" value="${jourIci()}" required/></div><div><label class="l" for="a-au">Au</label><input id="a-au" type="date" min="${jourIci()}" value="${jourIci()}" required/></div></div>
    <label class="l" for="a-motif">Motif</label><select id="a-motif"><option>Maladie</option><option>Rendez-vous médical</option><option>Raison familiale</option><option>Voyage</option><option>Autre</option></select><label class="l" for="a-texte">Précision (facultatif)</label><textarea id="a-texte" rows="2" maxlength="500"></textarea><label class="l" for="a-fichier">Document (facultatif)</label><input id="a-fichier" type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"/><div class="err" id="a-err" role="alert" hidden></div><button class="btn" id="a-ok" style="margin-top:16px">Prévenir l'école</button></form>`,
  edt: x => {
    const { vue, e } = x, l = e.emploiDuTemps || [], js = [1, 2, 3, 4, 5, 6].filter(j => l.some(c => c.jour === j)); if (!l.length) return vide('L\'emploi du temps n\'est pas encore publié');
    const p = prochainsCours(x), j = js.includes(Number(param)) ? Number(param) : p ? jourDe(p.d) : js[0]; let d = jourIci(); for (let i = 0; i < 90 && !(jourDe(d) === j && jourDeCours(vue, d)); i++) d = plus(d, 1);
    return `<div class="jours">${js.map(k => `<button type="button" class="${k === j ? 'on' : ''}" aria-pressed="${k === j}" onclick="aller('edt','${k}',true)">${JOURS[k].slice(0, 3)}</button>`).join('')}</div><h3>${jourDe(d) === j ? JOURS[j] + ' ' + date(d) : JOURS[j]}</h3>${l.filter(c => c.jour === j).sort((a, b) => a.debut.localeCompare(b.debut)).map(c => blocCours(e, c, d)).join('')}${carte('Toute la semaine', '<p class="mini">Une page, en couleur, à imprimer ou à garder.</p>' + boutonsDoc(docEDT(x)))}`;
  },
  vie: x => {
    const { vue, e, actions } = x, a = e.absences, dem = new Map((vue.envois || []).filter(v => v.type === 'justificatif').map(v => [v.ref_id, v]).reverse()), nj = a.total - a.justifiees;
    return `<div class="chiffres" style="grid-template-columns:repeat(3,1fr)"><div class="chiffre"><span>Absences</span><strong>${a.total}</strong></div><div class="chiffre ${nj > 0 ? 'bad' : ''}"><span>À justifier</span><strong>${nj}</strong></div><div class="chiffre"><span>Retards</span><strong>${a.retards}</strong></div></div>
      ${carte('Absences et retards', a.dernieres.map(y => { const d = dem.get(y.id); return ligne(`<strong>${date(y.date)}</strong> ${esc(y.seance)}<em>${y.type === 'absence' ? 'Absence' : 'Retard'}${y.motif ? ' · ' + esc(y.motif) : ''}</em>${d && !y.justifie ? `<em>${d.statut === 'Traité' ? 'École : ' + esc(d.reponse || '') : 'Justificatif envoyé, en attente'}</em>` : ''}`, y.justifie ? badge('Justifiée', 'g') : PARENT() && actions && y.type === 'absence' && (!d || d.statut === 'Traité') ? `<button class="btn petit" onclick="formulaire('justificatif','${esc(y.id)}')">Justifier</button>` : badge(y.type === 'absence' ? 'Non justifiée' : 'Retard', y.type === 'absence' ? 'r' : 'a')); }).join('') || vide('Aucune absence'))}
      ${carte('Convocations et incidents', (e.notifications || []).filter(n => ['convocation', 'incident'].includes(n.type)).map(n => ligneNotif(n, x, actif)).join('') || vide('Aucune convocation'))}
      ${(e.discipline || []).length ? carte('Discipline', e.discipline.map(d => ligne(`${esc(d.type)}<em>${date(d.date)}</em>`, badge(d.sanction, 'r'))).join('')) : ''}`;
  },
  calendrier: x => carte('', agenda(x).slice(0, 40).map(v => ligne(`<strong>${esc(v.t)}</strong><em>${badge(v.l, v.b)} ${esc(v.s || '')}</em>`, date(v.d))).join('') || vide('Rien de prévu')),
  famille: () => {
    const f = enfants.filter(x => x.e.finances), echu = f.reduce((s, x) => s + x.e.finances.echu, 0);
    // Prochaine échéance de la famille : tous les frais de tous les enfants dus ce jour-là.
    const proch = f.map(x => ({ x, g: groupesFrais(x.e.finances).find(c => !c.retard) })).filter(y => y.g), jour = proch.map(y => y.g.echeance).sort()[0], ceJour = proch.filter(y => y.g.echeance === jour);
    return `<div class="chiffres"><div class="chiffre ${echu > 0 ? 'bad' : 'good'}"><span>Frais en retard</span><strong>${money(echu)}</strong></div><div class="chiffre"><span>Reste sur l'année</span><strong>${money(f.reduce((s, x) => s + x.e.finances.reste, 0))}</strong></div></div>
      ${ceJour.length ? carte('Prochaine échéance de la famille', ligne(`<strong>${date(jour)}</strong>${ceJour.map(y => `<em>${esc(y.x.e.prenom)} : ${money(y.g.reste)} (${esc(y.g.libelle)})</em>`).join('')}`, `<strong class="nb">${money(ceJour.reduce((s, y) => s + y.g.reste, 0))}</strong>`)) : ''}
      ${carte('Mes enfants', enfants.map((x, i) => { const b = tousBulletins(x.e)[0]; return lien(`actif=${i};aller('accueil')`, 'famille', x.e.prenom + ' ' + x.e.nom, `${esc([x.e.classe, x.vue.ecole.nom].filter(Boolean).join(' · '))}<br>${b && !b.b.maternelle ? 'Moyenne ' + note(b.b.moyenne) + '/20 · ' : ''}${x.e.absences.total} absence(s)`, nonLues(x).length ? badge(nonLues(x).length, 'a') : ''); }).join(''))}<button class="btn b2" onclick="pageConnexion('',true)">Ajouter un enfant d'une autre école</button>`;
  },
  plus: x => {
    const { vue } = x, tel = String(vue.ecole.tel || '').replace(/[^\d+]/g, '');
    return `${carte('', (PARENT() ? lien('aller(\'famille\')', 'famille', 'Ma famille', enfants.length + ' enfant(s)') + lien('aller(\'matieres\')', 'livre', 'Cours et devoirs') : lien('aller(\'planning\')', 'cal', 'Mon planning', 'Devoirs et révisions sur 7 jours') + lien('aller(\'simulateur\')', 'cible', 'Simuler ma moyenne')) + lien('aller(\'edt\')', 'heure', 'Emploi du temps') + lien('aller(\'vie\')', 'absent', 'Présence et conduite') + lien('aller(\'communications\')', 'info', 'Communications de l\'école') + lien('aller(\'calendrier\')', 'cal', 'Calendrier'))}
      ${carte('', `${tel ? `<a class="row" style="text-decoration:none;color:inherit" href="tel:${esc(tel)}"><span class="ic g">${ico('tel')}</span><span class="c"><strong>Appeler l'école</strong><em>${esc(vue.ecole.tel)}</em></span></a>` : ''}${estInstallee() ? '' : lien('installer()', 'bas', 'Installer l\'application', 'L\'ajouter à l\'écran d\'accueil')}${PARENT() ? lien('aller(\'comptes\')', 'echange', 'Accès sur ce téléphone', comptes.length + ' accès') : ''}${lien('autreEspace()', 'echange', PARENT() ? 'Passer à l\'espace élève' : 'Passer à l\'espace parents')}${lien('deconnexion()', 'sortir', 'Se déconnecter', '', '', 'r')}`)}
      <p class="mini centre">Informations du ${esc(new Date(vue.publieLe || Date.now()).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }))}</p>`;
  },
  comptes: () => carte('', comptes.map(c => ligne(`<strong>${esc(c.ecole)}</strong><em>${esc(c.ident)}</em>`, `<button class="btn petit b2" onclick="deconnexion('${esc(c.cle)}')">Retirer</button>`)).join('')) + '<button class="btn" onclick="pageConnexion(\'\',true)">Ajouter un accès</button>'
};
const APRES = {
  payer: () => { if (!pay || pay.id !== moi().e.id) pay = null; etapePaiement(); },
  absence: () => { $('a-form').onsubmit = envoyerAbsence; $('a-du').onchange = () => { if ($('a-au').value < $('a-du').value) $('a-au').value = $('a-du').value; $('a-au').min = $('a-du').value; }; },
  simulateur: () => simuler(),
  resultats: () => activerCourbe(),
  fichiers: () => { const q = $('f-q'); q.oninput = () => { filtreF.q = q.value; clearTimeout(minuterie); minuterie = setTimeout(() => { afficher(); const n = $('f-q'); if (n){ n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); }; }
};
const ligneNote = n => ligne(`<strong>${esc(n.matiere)}</strong><em>${esc(n.libelle)} · ${date(n.date)}</em>`, n.note === 'abs' ? badge('Absent', 'a') : COMP[n.note] ? badge(COMP[n.note], n.note === 'A' ? 'g' : 'a') : `<strong class="nb ${Number(n.note) < 10 ? 'bas' : ''}">${note(n.note)}/20</strong>`);
const piece = r => (r.fichier ? boutonsDoc(docServeur(r.fichier.id, r.fichier.nom)) : '') + (/^https?:\/\//.test(r.lien) ? `<div class="actions"><a class="btn petit b2" href="${esc(r.lien)}" target="_blank" rel="noopener">Ouvrir le lien</a></div>` : '');
function docRecu(x, p){ return docPDF(nomPDF('Recu ' + p.num), () => KPDF.recu(x.vue.ecole, x.e, p, x.e.finances, x.vue.famille.nom)); }

/* ── Devoir : télécharger, faire, scanner, rendre, recevoir la correction ── */
function blocDevoir(r, copie){
  const passe = r.dateLimite && jourIci() > r.dateLimite, corrige = copie?.statut === 'Corrigé';
  return `<div class="row"><div class="c"><strong>${esc(r.titre)}</strong> ${corrige ? badge('Corrigé', 'g') : copie ? badge('Rendu', 'g') : passe ? badge('Date passée', 'n') : badge('À faire', 'a')}<em>${esc(r.type)}${r.dateLimite ? ' · avant le ' + date(r.dateLimite) : ''}</em>${r.description ? `<p class="mini txt">${esc(r.description)}</p>` : ''}${piece(r)}
    ${corrige ? `<div class="info g" style="margin:10px 0 0">${copie.note !== null && copie.note !== '' && copie.note !== undefined ? `<strong style="font-size:20px">${note(copie.note)}/20</strong><br>` : ''}${esc(copie.reponse || '')}${copie.corrige_id ? '<br><strong>Copie corrigée</strong>' + boutonsDoc(docServeur(copie.corrige_id, copie.corrige_nom || 'copie corrigee')) : ''}</div>` : copie ? `<p class="mini">Envoyé : ${esc(copie.fichier_nom || '')}. Ton professeur va le corriger.</p>` : ''}
    ${!PARENT() && r.rendu && !passe && !corrige ? `<div class="actions"><button type="button" class="btn petit" onclick="ouvrirRendu('${esc(r.id)}')">${ico('envoi')} ${copie ? 'Remplacer ma copie' : 'Rendre mon travail'}</button></div>` : ''}</div></div>`;
}
let scan = [];
function ouvrirRendu(id){
  const r = moi().e.ressources.find(y => y.id === id); scan = [];
  feuille(`<h2>Rendre : ${esc(r.titre)}</h2><p class="mini">Prends chaque page en photo, bien à plat et bien éclairée. Kinta les réunit en un seul PDF. Tu peux aussi choisir un fichier.</p><div class="pages" id="r-pages"></div>
    <div class="actions"><label class="btn petit">${ico('photo')} Photographier une page<input type="file" accept="image/*" capture="environment" hidden onchange="ajouterPages(this)"/></label><label class="btn petit b2">Choisir des photos<input type="file" accept="image/*" multiple hidden onchange="ajouterPages(this)"/></label></div>
    <label class="l" for="r-fichier">Ou un fichier déjà prêt (PDF, Word)</label><input type="file" id="r-fichier" accept=".pdf,.doc,.docx,.odt,.txt"/><label class="l" for="r-texte">Mot pour le professeur (facultatif)</label><textarea id="r-texte" rows="2" maxlength="1000"></textarea><div class="err" id="r-err" role="alert" hidden></div><button class="btn" id="r-ok" style="margin-top:14px">Envoyer à mon professeur</button><button class="btn b2" style="margin-top:8px" onclick="fermer()">Annuler</button>`);
  $('r-ok').onclick = async () => {
    const b = $('r-ok'), err = $('r-err'); err.hidden = true; b.disabled = true; b.textContent = 'Envoi en cours…';
    try {
      const f = $('r-fichier').files[0]; if (!f && !scan.length) throw new Error('Photographie ta copie ou choisis un fichier');
      const fichier = f ? await lireFichier(f) : await photosEnPDF(scan, 'Copie - ' + r.titre + '.pdf');
      await api(moi().compte.token, '/rendus', { ressourceId: id, texte: $('r-texte').value.trim(), fichier }); fermer(); await charger(); avis('Travail rendu à ton professeur');
    } catch (e) { err.textContent = e.message; err.hidden = false; } finally { b.disabled = false; b.textContent = 'Envoyer à mon professeur'; }
  };
}
async function ajouterPages(input){
  for (const f of input.files){ if (scan.length >= 12){ avis('12 pages au maximum', true); break; } try { scan.push(await reduirePhoto(f)); } catch (e) { avis(e.message, true); } }
  input.value = ''; pagesScan();
}
const pagesScan = () => { $('r-pages').innerHTML = scan.map((p, i) => `<div><img src="${p.url}" alt="Page ${i + 1}"/><button type="button" aria-label="Retirer la page ${i + 1}" onclick="scan.splice(${i},1);pagesScan()">×</button></div>`).join(''); };
function reduirePhoto(f){
  return new Promise((ok, non) => {
    const img = new Image(), u = URL.createObjectURL(f);
    img.onload = () => { const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok({ url: c.toDataURL('image/jpeg', .78), l: c.width, h: c.height }); };
    img.onerror = () => { URL.revokeObjectURL(u); non(new Error('Photo illisible')); }; img.src = u;
  });
}
/* Un PDF A4, une photo par page, fabriqué sur le téléphone. */
function photosEnPDF(photos, nom){
  const morceaux = [], pos = []; let n = 0;
  const ecrire = t => { morceaux.push(t); n += t.length; }, objet = (i, t) => { pos[i] = n; ecrire(i + ' 0 obj\n' + t + '\nendobj\n'); };
  ecrire('%PDF-1.4\n'); objet(1, '<< /Type /Catalog /Pages 2 0 R >>'); objet(2, `<< /Type /Pages /Count ${photos.length} /Kids [${photos.map((_, i) => 3 + i * 3 + ' 0 R').join(' ')}] >>`);
  photos.forEach((p, i) => {
    const a = 3 + i * 3, paysage = p.l > p.h, L = paysage ? 842 : 595, H = paysage ? 595 : 842, k = Math.min((L - 24) / p.l, (H - 24) / p.h), w = p.l * k, h = p.h * k, bin = atob(p.url.split(',')[1]), c = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((L - w) / 2).toFixed(2)} ${((H - h) / 2).toFixed(2)} cm /P Do Q`;
    objet(a, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${L} ${H}] /Resources << /XObject << /P ${a + 1} 0 R >> >> /Contents ${a + 2} 0 R >>`);
    objet(a + 1, `<< /Type /XObject /Subtype /Image /Width ${p.l} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bin.length} >>\nstream\n${bin}\nendstream`);
    objet(a + 2, `<< /Length ${c.length} >>\nstream\n${c}\nendstream`);
  });
  const table = n, nb = 3 + photos.length * 3;
  ecrire(`xref\n0 ${nb}\n0000000000 65535 f \n` + Array.from({ length: nb - 1 }, (_, i) => String(pos[i + 1]).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${nb} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`);
  if (n > 10 * 1024 * 1024) throw new Error('Trop de pages : envoie-les en deux fois ou réduis le nombre de photos');
  return { nom: nom.replace(/[\\/:*?"<>|]/g, '-'), data: 'data:application/pdf;base64,' + btoa(morceaux.join('')) };
}

/* ── Fichiers de l'élève : tout au même endroit ── */
const filtreF = { cat: '', q: '' };
function fichiersEleve(x){
  const { vue, e } = x, out = [], titre = id => (e.ressources || []).find(r => r.id === id);
  (e.ressources || []).filter(r => r.fichier).forEach(r => out.push({ cat: r.dateLimite || r.rendu ? 'Devoirs' : 'Cours', nom: r.titre, s: r.matiere + ' · ' + r.type + ' · ' + date(r.publieLe), d: r.publieLe, ic: 'livre', i: docServeur(r.fichier.id, r.fichier.nom) }));
  (vue.envois || []).filter(v => v.type === 'rendu').forEach(v => {
    const r = titre(v.ref_id), t = r?.titre || 'Devoir';
    if (v.corrige_id) out.push({ cat: 'Copies corrigées', nom: 'Corrigé : ' + t, s: (r?.matiere || '') + (v.note !== null && v.note !== '' && v.note !== undefined ? ' · ' + note(v.note) + '/20' : ''), d: v.traite_le, ic: 'ok', c: 'g', i: docServeur(v.corrige_id, v.corrige_nom || 'copie corrigee') });
    if (v.fichier_id) out.push({ cat: 'Mes copies', nom: 'Ma copie : ' + t, s: (r?.matiere || '') + ' · envoyée le ' + date(v.cree_le), d: v.cree_le, ic: 'envoi', i: docServeur(v.fichier_id, v.fichier_nom || 'copie') });
  });
  (e.notifications || []).filter(n => n.fichier).forEach(n => out.push({ cat: 'Communications', nom: n.titre, s: n.fichier.nom + ' · ' + date(n.date), d: n.date, ic: 'info', c: 'a', i: docServeur(n.fichier.id, n.fichier.nom) }));
  tousBulletins(e).forEach(y => out.push({ cat: 'Bulletins', nom: y.titre, s: y.b.maternelle ? 'PDF' : 'Moyenne ' + note(y.b.moyenne) + '/20', d: '0', ic: 'notes', c: 'g', i: docBulletin(x, y) }));
  if ((e.emploiDuTemps || []).length) out.push({ cat: 'Emploi du temps', nom: 'Emploi du temps', s: e.classe, d: '0', ic: 'heure', i: docEDT(x) });
  return out.sort((a, b) => String(b.d).localeCompare(String(a.d)));
}

/* ── Simulateur ── */
function simuler(){
  const nb = v => { const n = Number(String(v).replace(',', '.')); return String(v).trim() === '' || !Number.isFinite(n) ? null : Math.min(20, Math.max(0, n)); };
  const l = [...document.querySelectorAll('.s-in')].map(i => ({ coef: Number(i.dataset.coef), moyenne: nb(i.value) })), m = moyenneGenerale(l), but = nb($('s-but').value);
  $('s-total').textContent = note(m); $('s-total').className = m !== null && m < 10 ? 'bas' : '';
  let t = 'Écris une moyenne dans au moins une matière.';
  if (m !== null && but !== null){
    const coefs = l.filter(x => x.moyenne !== null).reduce((s, x) => s + x.coef, 0), libres = l.filter(x => x.moyenne === null), cl = libres.reduce((s, x) => s + x.coef, 0);
    if (m >= but) t = 'Objectif de ' + note(but) + ' atteint.';
    else if (cl){ const besoin = (but * (coefs + cl) - m * coefs) / cl; t = besoin <= 20 ? 'Pour atteindre ' + note(but) + ', il te faut ' + note(besoin) + '/20 dans les matières sans note.' : 'Les matières sans note ne suffisent pas : monte aussi les autres.'; }
    else t = 'Il te manque ' + note((but - m) * coefs) + ' points avec les coefficients, soit ' + note(but - m) + ' point(s) de plus partout.';
  }
  $('s-aide').textContent = t;
  afficherObjectifs(but);
}
/* Objectifs par matière : on part des moyennes actuelles et on ajoute des demi-points là où ils
   rapportent le plus (gros coefficient, matière encore loin de 20) jusqu'à l'objectif général. */
let objectifs = [];
function objectifsMatieres(l, but){
  const m = l.filter(x => x.coef > 0).map(x => ({ ...x, cible: x.actuelle ?? Math.min(20, but) })), C = m.reduce((s, x) => s + x.coef, 0);
  if (!C) return { liste: [], atteint: false, possible: false };
  const total = () => moyenneGenerale(m.map(x => ({ coef: x.coef, moyenne: x.cible })));
  const deja = total() >= but;
  for (let garde = 0; total() < but && garde < 1000; garde++){
    const x = m.filter(y => y.cible < 20).sort((a, b) => b.coef * (20 - b.cible) - a.coef * (20 - a.cible))[0]; if (!x) break;
    x.cible = Math.min(20, Math.floor(x.cible * 2) / 2 + 0.5);
  }
  return { liste: m, atteint: deja, possible: total() >= but };
}
// La prochaine note à viser pour que la matière atteigne son objectif, selon la règle de l'école.
function prochaineNote(x, mode){
  const t = x.cible, d = x.devoirs, c = x.composition, k = x.nbDevoirs, n = x.nbDevoirs + x.nbCompositions;
  if (x.actuelle === null) return null;
  if (mode === 'toutes') return { a: 'à la prochaine note', v: t * (n + 1) - x.actuelle * n };
  if (c === null) return { a: 'à la composition', v: d === null ? t : mode === '1-2' ? (3 * t - d) / 2 : 2 * t - d };
  const dv = mode === '1-2' ? 3 * t - 2 * c : 2 * t - c;
  return { a: 'au prochain devoir', v: d === null || !k ? dv : dv * (k + 1) - d * k };
}
function afficherObjectifs(but){
  const boite = $('s-obj'); if (!boite) return;
  const nb = v => v === '' || v === undefined ? null : Number(v);
  const l = [...document.querySelectorAll('.s-in')].map(i => ({ id: i.dataset.id, nom: i.dataset.nom, coef: Number(i.dataset.coef), actuelle: nb(i.dataset.dep), devoirs: nb(i.dataset.dev), composition: nb(i.dataset.comp), nbDevoirs: Number(i.dataset.nd) || 0, nbCompositions: Number(i.dataset.nc) || 0 }));
  objectifs = [];
  if (but === null){ boite.innerHTML = '<p class="mini">Écris ton objectif pour voir ce qu\'il faut viser dans chaque matière.</p>'; return; }
  const r = objectifsMatieres(l, but), mode = moi().e.calculMoyenne, enCours = boite.dataset.src !== 'bulletin';
  if (r.atteint){ boite.innerHTML = `<p class="mini">Tes moyennes actuelles atteignent déjà ${note(but)}/20 : garde ton niveau dans chaque matière.</p>`; return; }
  objectifs = r.liste;
  const hausse = r.liste.filter(x => x.actuelle === null || x.cible > x.actuelle + 0.001).sort((a, b) => (b.cible - (b.actuelle ?? b.cible)) * b.coef - (a.cible - (a.actuelle ?? a.cible)) * a.coef);
  const stables = r.liste.filter(x => !hausse.includes(x));
  boite.innerHTML = (r.possible ? '' : '<p class="mini">Même avec 20 dans les matières qui restent, cet objectif est trop haut pour ce trimestre. Essaie un objectif plus proche.</p>')
    + hausse.map(x => {
      const pn = enCours ? prochaineNote(x, mode) : null, v = pn && Math.ceil(pn.v * 2) / 2;
      const conseil = !pn ? '' : v > 20 ? 'Une seule note ne suffira pas : progresse à chaque évaluation.' : `Vise au moins ${note(Math.max(0, v))}/20 ${pn.a}.`;
      return ligne(`<strong>${esc(x.nom)}</strong><em>coef. ${esc(x.coef)} · ${x.actuelle === null ? 'pas encore de note' : 'actuelle ' + note(x.actuelle)}</em>${conseil ? `<em>${esc(conseil)}</em>` : ''}`, `<strong class="nb">${note(x.cible)}</strong>${x.actuelle !== null ? `<em class="mini">+${note(x.cible - x.actuelle)}</em>` : ''}`);
    }).join('')
    + (stables.length ? `<p class="mini" style="margin-top:8px">Garde ton niveau en ${esc(stables.map(x => x.nom).join(', '))}.</p>` : '');
}
function appliquerObjectifs(){
  if (!objectifs.length) return;
  for (const x of objectifs){ const i = document.querySelector(`.s-in[data-id="${CSS.escape(x.id)}"]`); if (i) i.value = note(x.cible); }
  simuler();
}

/* ════════════════ ENVOIS DES PARENTS ════════════════ */
const NOMS_ENVOI = { message: ['Écrire à l\'école', 'Votre message'], rendezvous: ['Demander un rendez-vous', 'Motif et dates possibles'], justificatif: ['Justifier l\'absence', 'Motif (maladie, deuil, voyage…)'], reponse: ['Proposer une autre date', 'Dates et heures où vous êtes disponible'] };
function reponseConvocation(n, x){
  if (!PARENT() || !x.actions || n.cible === 'eleve') return '';
  const r = (x.vue.envois || []).find(v => v.type === 'reponse' && v.ref_id === n.convocationId);
  if (r) return `<div class="info g" style="margin-top:12px">Votre réponse : ${esc(r.texte)}${r.reponse ? '<br><strong>L\'école :</strong> ' + esc(r.reponse) : ''}</div>`;
  if (n.statut !== 'Envoyée' || n.rdv < jourIci()) return '';
  return `<div class="actions"><button class="btn petit" onclick="envoyer({type:'reponse',refId:'${esc(n.convocationId)}',texte:'Je serai présent(e).'}).catch(e=>avis(e.message,true))">Je serai présent(e)</button><button class="btn petit b2" onclick="formulaire('reponse','${esc(n.convocationId)}')">Proposer une autre date</button></div>`;
}
function formulaire(type, refId = ''){
  const [t, aide] = NOMS_ENVOI[type], avecPiece = ['justificatif', 'message'].includes(type);
  feuille(`<form id="m-form"><h2>${esc(t)}</h2><p class="mini">Au sujet de ${esc(moi().e.prenom)}, ${esc(moi().e.classe)}</p><label class="l" for="m-texte">${esc(aide)}</label><textarea id="m-texte" rows="4" maxlength="2000"></textarea>${avecPiece ? '<label class="l" for="m-fichier">Document ou photo (facultatif)</label><input type="file" id="m-fichier" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.odt"/>' : ''}<div class="err" id="m-err" role="alert" hidden></div><button class="btn" id="m-ok" style="margin-top:14px">Envoyer</button><button class="btn b2" type="button" style="margin-top:8px" onclick="fermer()">Annuler</button></form>`);
  $('m-form').onsubmit = async ev => {
    ev.preventDefault(); const b = $('m-ok'), err = $('m-err'); b.disabled = true; err.hidden = true;
    try { const f = $('m-fichier')?.files[0], texte = $('m-texte').value.trim(); if (!texte && !f) throw new Error('Écrivez un message ou joignez un document'); await envoyer({ type, refId, texte, ...(f ? { fichier: await lireFichier(f) } : {}) }); fermer(); }
    catch (e) { err.textContent = e.message; err.hidden = false; } finally { b.disabled = false; }
  };
}
/* Document demandé au secrétariat : la sorte, le motif ; l'école prévient quand il est prêt. */
const DOCUMENTS_ECOLE = { inscription: 'Attestation d\'inscription', frequentation: 'Attestation de fréquentation', radiation: 'Certificat de radiation (départ de l\'école)', releve: 'Relevé de notes', duplicata: 'Duplicata de bulletin', autre: 'Autre document' };
function demanderDocument(){
  feuille(`<form id="m-form"><h2>Demander un document</h2><p class="mini">Au sujet de ${esc(moi().e.prenom)}, ${esc(moi().e.classe)}. Le secrétariat le prépare, la direction le signe, puis l'école vous prévient.</p><label class="l" for="m-doc">Document</label><select id="m-doc">${Object.entries(DOCUMENTS_ECOLE).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select><label class="l" for="m-texte">Pour quoi faire ? (facultatif)</label><textarea id="m-texte" rows="3" maxlength="600" placeholder="Ex. dossier de bourse, changement d'école, allocations…"></textarea><div class="err" id="m-err" role="alert" hidden></div><button class="btn" id="m-ok" style="margin-top:14px">Envoyer la demande</button><button class="btn b2" type="button" style="margin-top:8px" onclick="fermer()">Annuler</button></form>`);
  $('m-form').onsubmit = async ev => {
    ev.preventDefault(); const b = $('m-ok'), err = $('m-err'); b.disabled = true; err.hidden = true;
    try { const sorte = $('m-doc').value, t = $('m-texte').value.trim(); await envoyer({ type: 'document', refId: sorte, texte: DOCUMENTS_ECOLE[sorte] + (t ? ' : ' + t : '') }); fermer(); }
    catch (e) { err.textContent = e.message; err.hidden = false; } finally { b.disabled = false; }
  };
}
async function envoyer(corps){ const x = moi(); await api(x.compte.token, '/messages', { ...corps, eleveId: x.e.id }); await charger(); avis('Envoyé à l\'école'); }
async function envoyerAbsence(ev){
  ev.preventDefault(); const b = $('a-ok'), err = $('a-err'); b.disabled = true; err.hidden = true;
  try { const f = $('a-fichier').files[0], t = $('a-texte').value.trim(); await envoyer({ type: 'absence', refId: $('a-du').value + '|' + $('a-au').value, texte: $('a-motif').value + (t ? ' : ' + t : ''), ...(f ? { fichier: await lireFichier(f) } : {}) }); aller('messages', '', true); }
  catch (e) { err.textContent = e.message; err.hidden = false; } finally { b.disabled = false; }
}

/* ════════════════ MOBILE MONEY ════════════════
   La demande part sur le téléphone du parent. Le code secret se tape sur le message de
   l'opérateur, jamais dans l'application. Sur le site d'essai, tout est simulé. */
let pay = null;
const opDuNumero = t => { const n = String(t).replace(/\D/g, '').replace(/^(00)?242/, ''); return /^0?6/.test(n) ? 'mtn' : /^0?[45]/.test(n) ? 'airtel' : ''; };
const etapes = n => `<div class="etapes" aria-label="Étape ${n} sur 3">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
function etapePaiement(){
  const boite = $('pay'), x = moi(), f = x.e.finances, ops = x.vue.paiement || []; if (!boite) return;
  if (!ops.length || (!(f?.reste > 0) && !pay?.fin)){ boite.innerHTML = vide(ops.length ? 'Tout est réglé, merci !' : 'Le paiement en ligne n\'est pas encore activé par l\'école.'); return; }
  if (!pay) pay = { id: x.e.id, etape: 1, montant: 0, choix: '', tel: x.compte.ident, op: ops.find(o => o.id === opDuNumero(x.compte.ident))?.id || ops[0].id };
  const simu = ops.some(o => o.simulation) ? '<div class="info a"><strong>Simulation.</strong> Aucun argent n\'est débité. Pour voir un refus, utilisez un numéro qui finit par 00.</div>' : '', p = pay;
  if (p.etape === 1){
    const ech = groupesFrais(f), suivante = ech.find(c => !c.retard), choix = [];
    if (f.echu > 0) choix.push(['retard', 'Tout ce qui est en retard', ech.filter(c => c.retard).length + ' échéance(s)', f.echu]);
    if (ech[0]) choix.push(['une', 'L\'échéance du ' + date(ech[0].echeance), ech[0].libelle, ech[0].reste]);
    if (suivante && f.echu > 0) choix.push(['mois', 'Le retard et l\'échéance du ' + date(suivante.echeance), suivante.libelle, f.echu + suivante.reste]);
    choix.push(['tout', 'Toute l\'année', 'Solder tous les frais', f.reste]);
    const uniques = choix.filter((c, i) => choix.findIndex(d => d[3] === c[3]) === i); if (!p.choix){ p.choix = uniques[0][0]; p.montant = uniques[0][3]; }
    boite.innerHTML = `${simu}${etapes(1)}${enfants.filter(y => y.e.finances?.reste > 0).length > 1 ? `<h3>Pour quel enfant ?</h3><div class="puces">${enfants.map((y, i) => y.e.finances?.reste > 0 && (y.vue.paiement || []).length ? `<button type="button" class="${i === actif ? 'on' : ''}" onclick="actif=${i};pay=null;afficher()">${esc(y.e.prenom)}</button>` : '').join('')}</div>` : `<p><strong>${esc(x.e.prenom)} ${esc(x.e.nom)}</strong> · ${esc(x.e.classe)}</p>`}<h3>Que voulez-vous payer ?</h3>${uniques.map(([k, t, s, m]) => `<button type="button" class="choix ${p.choix === k ? 'on' : ''}" onclick="pay.choix='${k}';pay.montant=${Number(m)};etapePaiement()"><span class="c"><strong>${esc(t)}</strong><em>${esc(s)}</em></span><strong class="nb">${money(m)}</strong></button>`).join('')}<button type="button" class="choix ${p.choix === 'autre' ? 'on' : ''}" onclick="pay.choix='autre';etapePaiement();$('p-montant').focus()"><span class="c"><strong>Un autre montant</strong></span></button>${p.choix === 'autre' ? `<label class="l" for="p-montant">Montant (FCFA)</label><input id="p-montant" type="number" inputmode="numeric" min="100" max="${Number(f.reste)}" value="${p.montant || ''}" oninput="pay.montant=Number(this.value)"/>` : ''}<div class="err" id="p-err" role="alert" hidden></div><button class="btn" style="margin-top:14px" onclick="versNumero()">Continuer</button>`;
  } else if (p.etape === 2){
    boite.innerHTML = `${simu}${etapes(2)}<h3>Payer avec</h3>${ops.map(o => `<button type="button" class="choix ${p.op === o.id ? 'on' : ''}" aria-pressed="${p.op === o.id}" onclick="pay.tel=$('p-tel').value;pay.op='${esc(o.id)}';etapePaiement()"><span class="op ${esc(o.id)}">${o.id === 'mtn' ? 'MTN' : 'Airtel'}</span><span class="c"><strong>${esc(o.nom)}</strong><em>${o.id === 'mtn' ? 'Numéros en 06' : 'Numéros en 04 et 05'}</em></span></button>`).join('')}<label class="l" for="p-tel">Numéro à débiter</label><input id="p-tel" type="tel" inputmode="tel" autocomplete="tel" value="${esc(p.tel)}"/><div class="err" id="p-err" role="alert" hidden></div><button class="btn" style="margin-top:14px" onclick="versConfirmation()">Continuer</button><button class="btn b2" style="margin-top:8px" onclick="pay.etape=1;etapePaiement()">Modifier le montant</button>`;
  } else if (p.etape === 3){
    boite.innerHTML = `${simu}${etapes(3)}${carte('Vérifiez avant de payer', ligne('Élève', `<strong>${esc(x.e.prenom)} ${esc(x.e.nom)}</strong>`) + (x.vue.ecole.nom ? ligne('École', esc(x.vue.ecole.nom)) : '') + ligne('Opérateur', esc(ops.find(o => o.id === p.op)?.nom)) + ligne('Numéro débité', esc(p.tel)) + ligne('Montant', `<strong style="font-size:18px">${money(p.montant)}</strong>`))}<div class="info">Un message va arriver sur ce téléphone. Tapez votre code secret dans ce message seulement. L'école ne vous le demandera jamais.</div><div class="err" id="p-err" role="alert" hidden></div><button class="btn" id="p-ok" onclick="lancerPaiement()">Payer ${money(p.montant)}</button><button class="btn b2" style="margin-top:8px" onclick="pay.etape=2;etapePaiement()">Retour</button>`;
  } else if (p.etape === 4){
    boite.innerHTML = `${carte('', `<div class="centre" role="status"><div class="attente"></div><strong style="font-size:18px">Regardez votre téléphone</strong><p style="margin:8px 0">Validez la demande de ${money(p.montant)} reçue sur le ${esc(p.tel)}.</p><p class="mini">${p.simulation ? 'Simulation : la validation se fait toute seule dans quelques secondes.' : 'Cela peut prendre jusqu\'à 3 minutes. Ne payez pas une deuxième fois.'}</p></div>`)}`;
  } else {
    const ok = p.fin.statut === 'Réussi', non = p.fin.statut === 'Échoué', recu = ok && f.paiements.find(r => r.num === p.fin.recu);
    boite.innerHTML = carte('', `<div class="centre" role="status"><div class="rond-ok ${non ? 'r' : ''}">${ico(ok ? 'ok' : non ? 'croix' : 'heure')}</div><strong style="font-size:19px">${ok ? 'Paiement reçu, merci !' : non ? 'Paiement refusé' : 'En attente de l\'opérateur'}</strong><p style="margin:8px 0">${ok ? money(p.fin.montant) + ' pour ' + esc(x.e.prenom) + '.' + (p.fin.recu ? ' Reçu ' + esc(p.fin.recu) + '.' : ' Le reçu arrivera dans quelques minutes.') : non ? esc((p.fin.message || 'La demande a été refusée ou annulée').replace(/[.\s]+$/, '') + '.') + ' Aucun montant n\'a été débité.' : 'Ne payez pas une deuxième fois. Le résultat s\'affichera dans « Frais ».'}</p>${p.fin.simulation ? badge('Simulation', 'a') : ''}</div>${recu ? boutonsDoc(docRecu(x, recu)) : ''}`) + (non ? '<button class="btn" onclick="pay.etape=2;pay.fin=null;etapePaiement()">Réessayer</button>' : '') + '<button class="btn b2" style="margin-top:8px" onclick="pay=null;aller(\'frais\',\'\',true)">Terminer</button>';
  }
}
const errPay = t => { $('p-err').textContent = t; $('p-err').hidden = false; };
function versNumero(){ const m = Math.round(pay.montant), max = moi().e.finances.reste; if (!(m >= 100)) return errPay('Montant minimum : 100 FCFA'); if (m > max) return errPay('Le montant dépasse ce qui reste à payer (' + money(max) + ')'); pay.montant = m; pay.etape = 2; etapePaiement(); }
function versConfirmation(){
  pay.tel = $('p-tel').value.trim(); if (!ECOLE.numeroInternational(pay.tel)) return errPay('Vérifiez le numéro de téléphone');
  const o = opDuNumero(pay.tel); if (o && o !== pay.op) return errPay(o === 'mtn' ? 'Ce numéro est un numéro MTN : choisissez MTN.' : 'Ce numéro est un numéro Airtel : choisissez Airtel.');
  pay.etape = 3; etapePaiement();
}
async function lancerPaiement(){
  const p = pay, x = moi(); $('p-ok').disabled = true;
  try {
    let r = (await api(x.compte.token, '/paiements', { eleveId: x.e.id, montant: p.montant, operateur: p.op, tel: p.tel })).paiement;
    p.simulation = r.simulation; p.etape = 4; etapePaiement(); const debut = Date.now();
    while (r.statut === 'En attente' && Date.now() - debut < 180000){ await new Promise(ok => setTimeout(ok, 2500)); try { r = (await api(x.compte.token, '/paiements/' + encodeURIComponent(r.id))).paiement; } catch (_) { /* coupure : on redemande */ } }
    p.fin = r; p.etape = 5; await charger();
    if (page !== 'payer'){ pay = null; avis(r.statut === 'Réussi' ? 'Paiement de ' + money(r.montant) + ' reçu' : r.statut === 'Échoué' ? 'Paiement refusé' : 'Paiement en attente', r.statut === 'Échoué'); }
  } catch (e) { p.etape = 3; if (page === 'payer'){ etapePaiement(); errPay(e.message); } else avis(e.message, true); }
}

/* ════════════════ APPLICATION INSTALLÉE ════════════════ */
const estInstallee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
window.addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); installation = ev; });
async function installer(){
  if (installation){ installation.prompt(); await installation.userChoice; installation = null; return; }
  const ios = /iphone|ipad/i.test(navigator.userAgent);
  feuille(`<h2>Installer l'application</h2><p>${ios ? 'Dans Safari, touchez le bouton Partager, puis « Sur l\'écran d\'accueil ».' : 'Ouvrez le menu ⋮ de Chrome, puis touchez « Installer l\'application » ou « Ajouter à l\'écran d\'accueil ».'}</p><p class="mini" style="margin-top:8px">L'installation demande l'adresse en ligne de l'école, qui commence par https://.</p><button class="btn" style="margin-top:14px" onclick="fermer()">Compris</button>`);
}
/* Tirer vers le bas pour actualiser. */
(function(){
  const b = $('contenu'), t = $('tirer'); let y0 = null, d = 0;
  b.addEventListener('touchstart', ev => { y0 = b.scrollTop <= 0 && enfants.length ? ev.touches[0].clientY : null; d = 0; }, { passive: true });
  b.addEventListener('touchmove', ev => { if (y0 === null) return; d = Math.max(0, ev.touches[0].clientY - y0); if (b.scrollTop > 0) d = 0; t.style.height = Math.min(44, d / 2.5) + 'px'; t.textContent = d > 110 ? 'Relâchez pour actualiser' : 'Tirez pour actualiser'; }, { passive: true });
  b.addEventListener('touchend', async () => { if (y0 === null) return; y0 = null; if (d > 110){ t.textContent = 'Actualisation…'; await charger().catch(() => {}); } t.style.height = '0'; });
})();
/* Une saisie en cours n'est jamais effacée par une actualisation automatique. */
const occupe = () => $('feuille').open || ['payer', 'absence', 'simulateur', 'fichiers'].includes(page) || !enfants.length;
function demarrer(){
  if (!espace) return pageEntree();
  document.body.className = espace; comptes = lireLocal(CLES[espace], []);
  // Connexion enregistrée par l'ancienne version de l'espace parents.
  const ancien = PARENT() && localStorage.getItem('kinta_parent_token'), memo = lireLocal('kinta_parent_memo', {});
  if (ancien){ if (!comptes.length) comptes = [{ cle: (memo.ecole || '') + '|' + String(memo.tel || '').replace(/\D/g, '').slice(-9), token: ancien, ecole: memo.ecole || '', ident: memo.tel || '' }]; garder(CLES[espace], comptes); localStorage.removeItem('kinta_parent_token'); }
  if (!comptes.length) return pageConnexion();
  page = 'accueil'; param = ''; history.replaceState({ page, param }, '');
  $('contenu').className = ''; $('contenu').innerHTML = '<div class="squel"></div>'.repeat(5); charger();
}
if (espace) garder('kinta_app_espace', espace);
demarrer();
setInterval(() => { if (!document.hidden && !occupe()) charger().catch(() => {}); }, 120000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !occupe()) charger().catch(() => {}); });
window.addEventListener('online', () => { if (!occupe()) charger().catch(() => {}); });
if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('/service-worker.js').catch(() => {}));
