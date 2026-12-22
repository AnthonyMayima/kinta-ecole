'use strict';
/* ════════════════ REGISTRES DE L'ÉCOLE ════════════════
   Ce qui se tenait dans des cahiers, rangé par métier :
   - « Accueil & documents » (secrétariat) : attestations numérotées, tirages, courrier, visiteurs, sorties d'élèves,
     rendez-vous, pièces des dossiers ;
   - « Sujets & progression » (professeurs, censeur) : banque de sujets validés, progression du programme,
     fiches de préparation, visites de classe ;
   - « Direction » : parapheur (signer, décider, orienter le courrier), dossiers du personnel, rapport de l'école, budget ;
   - « Notes de service & réunions » (toute l'équipe) : notes avec accusé de lecture, procès-verbaux et décisions suivies ;
   - « Mon bureau › Mes demandes » : permissions, photocopies, matériel.
   Les fiches vivent sur le serveur (/api/registres) : il décide qui voit quoi et qui fait avancer quoi. */

Object.assign(PAGE_TITLES, { accueil: 'Accueil & documents', cours: 'Sujets & progression', direction: 'Direction', reunions: 'Notes de service & réunions' });

const PERSONNEL_ECOLE = ['admin', 'secretaire', 'censeur', 'professeur'];
let REG = [], REG_CHARGE = false, REG_EQUIPE = null, REG_DEMANDES = [], regUtilisateur = '', regDernier = 0;
const rg = type => REG.filter(f => f.type === type);
const rgId = id => REG.find(f => f.id === id);
const moiId = () => CU?.id || '';
async function chargerRegistres(){
  if (!CU || !PERSONNEL_ECOLE.includes(CU.role)) return;
  if (regUtilisateur !== CU.id){ REG = []; REG_CHARGE = false; REG_EQUIPE = null; REG_DEMANDES = []; regUtilisateur = CU.id; }
  regDernier = Date.now();
  try { REG = (await apiCall('GET', '/registres')).registres || []; REG_CHARGE = true; } catch (e) { console.warn('Registres :', e.message); }
  if (roleIs('admin', 'secretaire')) try { REG_DEMANDES = (await apiCall('GET', '/ecole/demandes')).demandes || []; } catch (_) {}
}
async function equipeEcole(){ if (!REG_EQUIPE) try { REG_EQUIPE = (await apiCall('GET', '/registres/equipe')).equipe || []; } catch (_) { REG_EQUIPE = []; } return REG_EQUIPE; }
const nomPersonne = id => { const u = (REG_EQUIPE || []).find(x => x.id === id); return u ? (u.nom || u.login) : id === moiId() ? CU.label : ''; };
const optEquipe = (roles = PERSONNEL_ECOLE, vide = '— Choisir —') => [['', vide], ...(REG_EQUIPE || []).filter(u => roles.includes(u.role)).map(u => [u.id, (u.nom || u.login) + ' · ' + (ROLE_LABELS?.[u.role] || u.role)])];

function majFiche(f){ const i = REG.findIndex(x => x.id === f.id); if (i >= 0) REG[i] = f; else REG.unshift(f); }
function rafraichirRegistres(){
  for (const p of Object.keys(PAGES_REG)) if (g('page-' + p)?.classList.contains('on')) pageRegistre(p);
  if (typeof buTab !== 'undefined' && buTab === 'demandes' && g('page-bureau')?.classList.contains('on')) bureauDemandes();
  if (typeof rafraichirTaches === 'function') rafraichirTaches(); else updateEcoleBadges?.();
}
async function regAppel(method, chemin, corps, message){
  try {
    const r = await apiCall(method, chemin, corps);
    if (r?.fiche) majFiche(r.fiche);
    if (method === 'DELETE') REG = REG.filter(f => '/registres/' + f.id !== chemin);
    if (message) toast(message, 'green');
    rafraichirRegistres(); return r?.fiche || true;
  } catch (e) { toast(e.message, 'red'); return null; }
}
const creerFiche = (type, data, { eleveId = '', statut = '', message = '' } = {}) => regAppel('POST', '/registres', { type, data, eleveId, statut }, message);
const gesteFiche = (id, geste, corps = {}, message = '') => regAppel('PATCH', '/registres/' + id, { geste, ...corps }, message);
const modifierFiche = (id, data, statut, message = '') => regAppel('PATCH', '/registres/' + id, { data, ...(statut ? { statut } : {}) }, message);
const retirerFiche = (id, message = 'Fiche retirée') => confirmDo('Retirer cette fiche du registre ?', () => regAppel('DELETE', '/registres/' + id, undefined, message));

/* ── Pièces jointes ── */
async function envoyerPiece(input){ const file = input?.files?.[0]; if (!file) return null; return (await apiCall('POST', '/registres/fichiers', await lireFichier(file))).fichier; }
async function ouvrirPiece(id, nom){
  const affichable = /\.(pdf|png|jpe?g|webp)$/i.test(nom), fenetre = affichable ? window.open('', '_blank') : null;
  try {
    const r = await fetch('/api/registres/fichiers/' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + API_TOKEN } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Document indisponible');
    const url = URL.createObjectURL(await r.blob());
    if (fenetre) fenetre.location = url; else { const a = document.createElement('a'); a.href = url; a.download = nom; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { fenetre?.close(); toast(e.message, 'red'); }
}
const lienPiece = (f, libelle) => f?.id ? `<button type="button" class="btn btn-outline btn-xs" onclick="event.stopPropagation();ouvrirPiece('${esc(f.id)}','${esc(f.nom)}')">${icon('clip')} ${esc(libelle || f.nom)}</button>` : '';

/* ── Petits morceaux d'affichage ── */
const COULEURS_STATUT = { 'À signer': 'b-amber', 'Signé': 'b-blue', 'Remis': 'b-green', 'Annulé': 'b-red', 'Enregistré': 'b-amber', 'Instruit': 'b-blue', 'Transmis': 'b-blue', 'Traité': 'b-green', 'Classé': 'b-gray', 'En cours': 'b-amber', 'Terminée': 'b-gray', 'Sortie': 'b-blue', 'Prévu': 'b-blue', 'Fait': 'b-green', 'Absent': 'b-red', 'Reçue': 'b-green', 'Brouillon': 'b-gray', 'À valider': 'b-amber', 'Validé': 'b-green', 'À revoir': 'b-red', 'Soumise': 'b-amber', 'Visée': 'b-green', 'En attente': 'b-amber', 'Accordée': 'b-green', 'Refusée': 'b-red', 'Faite': 'b-green', 'Publiée': 'b-blue', 'Rédigé': 'b-blue', 'Transmise': 'b-green', 'Classée': 'b-gray', 'Actif': 'b-green' };
const badgeRegistre = s => `<span class="badge ${COULEURS_STATUT[s] || 'b-gray'}">${esc(s)}</span>`;
const jourDe = iso => String(iso || '').slice(0, 10);
const quand = iso => fmtDate(jourDe(iso));
const heureNow = () => new Date().toTimeString().slice(0, 5);
const btnR = (label, action, cls = 'btn-outline') => `<button type="button" class="btn ${cls} btn-xs" onclick="event.stopPropagation();${action}">${label}</button>`;
const tableau = (entetes, lignes, vide = 'Rien pour le moment') => `<div class="tbl-wrap"><table><thead><tr>${entetes.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${lignes.join('') || `<tr><td colspan="${entetes.length}"><div class="sec-empty">${esc(vide)}</div></td></tr>`}</tbody></table></div>`;
const actionsR = l => `<div class="rg-act">${l.filter(Boolean).join('')}</div>`;
const optObj = o => Object.entries(o);
const sansAcc = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const optEleves = () => [['', '— Choisir un élève —'], ...actifs().slice().sort((a, b) => nomEleve(a).localeCompare(nomEleve(b), 'fr')).map(e => [e.id, nomEleve(e) + ' · ' + nomClasse(e.classeId)])];
const optClasses = (vide = '— Choisir —') => [['', vide], ...classesPedagogie().map(c => [c.id, c.nom])];
const mesMatieres = () => roleIs('professeur') ? [...new Set(mesAffectations().map(a => a.matiereId))].map(id => (db.matieres || []).find(m => m.id === id)).filter(Boolean) : (db.matieres || []);
const optMatieres = (vide = '— Choisir —') => [['', vide], ...mesMatieres().map(m => [m.id, m.nom])];
const optTrimestres = () => (db.calendrier?.trimestres || []).map(t => [t.id, t.nom]);

/* ════════ FORMULAIRE GÉNÉRIQUE (fenêtre « m-reg ») ════════
   Un champ : [clé, libellé, type, options] ; options.quand = valeurs du champ « sorte » pour lesquelles il s'affiche. */
let rfChamps = [], rfValider = null, rfValeurs = {};
function champHTML(c, v){
  const [cle, lib, type = 'text', opt = {}] = c, id = 'rf-' + cle, val = v ?? opt.def ?? '';
  const quandA = opt.quand ? ` data-quand="${esc(opt.quand.join('|'))}"` : '';
  const change = opt.change ? ` onchange="${opt.change}"` : '';
  let input;
  switch (type){
    case 'textarea': input = `<textarea class="fi" id="${id}" rows="${opt.rows || 3}" maxlength="${opt.max || 4000}" placeholder="${esc(opt.ph || '')}">${esc(val)}</textarea>`; break;
    case 'select': input = `<select class="fs" id="${id}"${change}>${(opt.options || []).map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(val) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`; break;
    case 'fichier': input = `${val?.id ? `<div class="sec-sub" style="margin-bottom:4px">Déjà joint : ${esc(val.nom)} (choisissez un fichier pour le remplacer)</div>` : ''}<input class="fi" type="file" id="${id}" accept="${TYPES_FICHIERS}"/>`; break;
    case 'check': return `<label class="sec-check rf-full"${quandA}><input type="checkbox" id="${id}"${val ? ' checked' : ''}/> ${esc(lib)}</label>`;
    case 'checks': input = `<div class="rf-checks">${(opt.options || []).map(([k, l]) => `<label class="sec-check"><input type="checkbox" data-rf="${id}" value="${esc(k)}"${(val || []).includes(k) ? ' checked' : ''}/> ${esc(l)}</label>`).join('')}</div>`; break;
    case 'info': return `<div class="rf-full rf-info"${quandA}>${lib}</div>`;
    case 'lignes': input = `<div class="rf-lignes" id="${id}" data-cols='${esc(JSON.stringify(opt.colonnes.map(x => x[0])))}'>${(val || []).map(l => ligneRf(opt.colonnes, l)).join('')}</div><button type="button" class="btn btn-outline btn-xs" onclick="ajouterLigneRf('${cle}')">+ ${esc(opt.ajout || 'Ajouter une ligne')}</button>`; break;
    default: input = `<input class="fi" type="${type}" id="${id}" value="${esc(val)}"${opt.max ? ` maxlength="${opt.max}"` : ''}${opt.min !== undefined ? ` min="${opt.min}"` : ''} placeholder="${esc(opt.ph || '')}"${change}/>`;
  }
  return `<div class="fg${opt.full || ['textarea', 'lignes', 'checks'].includes(type) ? ' rf-full' : ''}"${quandA}><label class="fl" for="${id}">${esc(lib)}${opt.req ? ' *' : ''}</label>${input}${opt.aide ? `<div class="sec-sub">${esc(opt.aide)}</div>` : ''}</div>`;
}
function ligneRf(colonnes, l = {}){
  return `<div class="rf-ligne">${colonnes.map(([k, lib, type = 'text', options]) => type === 'select'
    ? `<select class="fs" data-k="${k}" aria-label="${esc(lib)}">${options.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(l[k] ?? '') ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`
    : `<input class="fi" data-k="${k}" type="${type}" placeholder="${esc(lib)}" aria-label="${esc(lib)}" value="${esc(l[k] ?? '')}"/>`).join('')}<button type="button" class="tk-x" aria-label="Retirer la ligne" onclick="this.parentElement.remove()">×</button></div>`;
}
function ajouterLigneRf(cle){ const c = rfChamps.find(x => x[0] === cle); g('rf-' + cle).insertAdjacentHTML('beforeend', ligneRf(c[3].colonnes)); g('rf-' + cle).lastElementChild.querySelector('input,select')?.focus(); }
function rfVisibilite(){
  const s = g('rf-sorte')?.value || '';
  document.querySelectorAll('#rg-body [data-quand]').forEach(el => { el.hidden = !el.dataset.quand.split('|').includes(s); });
}
function ouvrirFormulaire(titre, champs, valeurs, onValider, { bouton = 'Enregistrer', intro = '', large = false } = {}){
  rfChamps = champs; rfValider = onValider; rfValeurs = valeurs || {};
  sg('rg-title', titre);
  g('rg-body').innerHTML = (intro ? `<div class="alert-box ab-blue" style="margin-bottom:12px"><span>ℹ</span><span>${intro}</span></div>` : '') + `<div class="rf-grid">${champs.map(c => champHTML(c, rfValeurs[c[0]])).join('')}</div>`;
  g('rg-ftr').innerHTML = `<button class="btn btn-outline" onclick="closeM('m-reg')">Annuler</button><button class="btn btn-green" id="rg-ok" onclick="validerFormulaire()">${esc(bouton)}</button>`;
  g('m-reg').querySelector('.modal').style.maxWidth = large ? '880px' : '660px';
  rfVisibilite(); openM('m-reg');
}
function fenetreReg(titre, html, pied = '', large = false){
  rfChamps = []; sg('rg-title', titre); g('rg-body').innerHTML = html;
  g('rg-ftr').innerHTML = pied || `<button class="btn btn-outline" onclick="closeM('m-reg')">Fermer</button>`;
  g('m-reg').querySelector('.modal').style.maxWidth = large ? '880px' : '660px';
  openM('m-reg');
}
async function validerFormulaire(){
  const b = g('rg-ok'); if (!b || b.disabled) return;
  const v = {};
  for (const [cle, lib, type = 'text', opt = {}] of rfChamps){
    const el = g('rf-' + cle), cache = el?.closest('[data-quand]')?.hidden;
    if (type === 'info') continue;
    if (type === 'check') v[cle] = !!el?.checked;
    else if (type === 'checks') v[cle] = [...document.querySelectorAll(`[data-rf="rf-${cle}"]:checked`)].map(x => x.value);
    else if (type === 'fichier') v[cle] = el?.files?.[0] ? el : (rfValeurs[cle] || null);
    else if (type === 'lignes'){ const cols = JSON.parse(el.dataset.cols); v[cle] = [...el.querySelectorAll('.rf-ligne')].map(r => Object.fromEntries(cols.map(k => [k, (r.querySelector(`[data-k="${k}"]`)?.value || '').trim()]))).filter(l => Object.values(l).some(Boolean)); }
    else if (type === 'number') v[cle] = el.value === '' ? '' : Number(el.value);
    else v[cle] = (el?.value || '').trim();
    if (opt.req && !cache && (v[cle] === '' || v[cle] === null || (Array.isArray(v[cle]) && !v[cle].length))){ toast('À remplir : ' + lib, 'red'); el?.focus(); return; }
  }
  b.disabled = true;
  try {
    for (const [cle, , type] of rfChamps) if (type === 'fichier' && v[cle] instanceof HTMLElement) v[cle] = await envoyerPiece(v[cle]);
    if ((await rfValider(v)) !== false) closeM('m-reg');
  } catch (e) { toast(e.message, 'red'); } finally { b.disabled = false; }
}

/* ════════ PAGES ET ONGLETS ════════ */
const PAGES_REG = {
  accueil: [['documents', 'Documents délivrés', ['admin', 'secretaire']], ['tirages', 'Tirages & fournitures', ['admin', 'secretaire']], ['courrier', 'Courrier', ['admin', 'secretaire']], ['visites', 'Visiteurs & sorties', ['admin', 'secretaire', 'censeur']], ['rdv', 'Rendez-vous', ['admin', 'secretaire']], ['dossiers', 'Dossiers des élèves', ['admin', 'secretaire']]],
  cours: [['sujets', 'Sujets & corrigés', ['admin', 'censeur', 'professeur']], ['progression', 'Progression du programme', ['admin', 'censeur', 'professeur']], ['preparations', 'Fiches de préparation', ['admin', 'censeur', 'professeur']], ['visitesClasse', 'Visites de classe', ['admin', 'censeur', 'professeur']]],
  direction: [['parapheur', 'Parapheur', ['admin']], ['personnel', 'Dossiers du personnel', ['admin']], ['rapport', 'Rapport de l\'école', ['admin']], ['budget', 'Budget', ['admin']]],
  reunions: [['notes', 'Notes de service', PERSONNEL_ECOLE], ['pv', 'Réunions & décisions', PERSONNEL_ECOLE]]
};
const ongletReg = {}, RENDUS_REG = {};
function compteOnglet(k){
  const n = ({
    documents: () => rg('document').filter(d => d.statut === (isDir() ? 'À signer' : 'Signé')).length + REG_DEMANDES.filter(d => d.type === 'document' && d.statut !== 'Traité').length,
    tirages: () => rg('sujet').filter(s => s.statut === 'Validé' && !s.data.tirage).length + rg('demande').filter(d => ['photocopies', 'materiel'].includes(d.data.sorte) && d.statut === 'En attente').length,
    courrier: () => rg('courrier').filter(c => c.statut === 'Enregistré' && c.data.sens === 'arrivee').length,
    parapheur: () => rg('document').filter(d => d.statut === 'À signer').length + rg('demande').filter(d => d.statut === 'En attente' && !['photocopies', 'materiel'].includes(d.data.sorte)).length,
    sujets: () => roleIs('professeur') ? rg('sujet').filter(s => s.auteurId === moiId() && s.statut === 'À revoir').length : rg('sujet').filter(s => s.statut === 'À valider').length,
    preparations: () => roleIs('professeur') ? 0 : rg('preparation').filter(p => p.statut === 'Soumise').length,
    notes: () => rg('note').filter(n => n.auteurId !== moiId() && !(n.data.lectures || []).some(l => l.id === moiId())).length
  }[k] || (() => 0))();
  return n ? ` <span class="rg-pastille">${n}</span>` : '';
}
function pageRegistre(page, onglet){
  const l = PAGES_REG[page].filter(o => o[2].includes(CU?.role)); if (!l.length) return;
  ongletReg[page] = l.some(o => o[0] === onglet) ? onglet : l.some(o => o[0] === ongletReg[page]) ? ongletReg[page] : l[0][0];
  const tabs = g('rg-tabs-' + page), body = g('rg-body-' + page);
  tabs.innerHTML = l.length > 1 ? l.map(([k, t]) => `<button class="ptab${k === ongletReg[page] ? ' on' : ''}" onclick="pageRegistre('${page}','${k}')">${esc(t)}${compteOnglet(k)}</button>`).join('') : '';
  tabs.style.display = l.length > 1 ? '' : 'none';
  if (!REG_CHARGE){ body.innerHTML = '<div class="sec-empty">Chargement des registres…</div>'; return; }
  try { RENDUS_REG[ongletReg[page]](body); } catch (e) { console.error('Registre ' + ongletReg[page], e); body.innerHTML = `<div class="sec-empty">Affichage impossible : ${esc(e.message)}</div>`; }
}
function ouvrirPageReg(page){
  pageRegistre(page);
  Promise.all([chargerRegistres(), equipeEcole()]).then(() => { if (g('page-' + page)?.classList.contains('on')) pageRegistre(page); });
}
Object.assign(PAGE_RENDERERS, { accueil: () => ouvrirPageReg('accueil'), cours: () => ouvrirPageReg('cours'), direction: () => ouvrirPageReg('direction'), reunions: () => ouvrirPageReg('reunions') });
const allerReg = (page, onglet) => { if (nav(page)) pageRegistre(page, onglet); };

/* ════════ SECRÉTARIAT : DOCUMENTS DÉLIVRÉS ════════ */
const SORTES_DOC = { inscription: 'Attestation d\'inscription', frequentation: 'Attestation de fréquentation', radiation: 'Certificat de radiation (exeat)', releve: 'Relevé de notes', duplicata: 'Duplicata de bulletin', reussite: 'Attestation de réussite', autre: 'Autre attestation' };
let docQ = '', docStatut = '';
RENDUS_REG.documents = body => {
  const docs = rg('document'), n = s => docs.filter(d => d.statut === s).length;
  const familles = REG_DEMANDES.filter(d => d.type === 'document' && d.statut !== 'Traité');
  body.innerHTML = totauxBureau([['À signer', n('À signer'), 'par la direction', n('À signer') && isDir()], ['Signés, à remettre', n('Signé'), 'à donner à la famille', n('Signé') && !isDir()], ['Remis', n('Remis'), 'cette année'], ['Demandes des familles', familles.length, 'depuis l\'application', familles.length]])
    + (familles.length ? carteBureau('Demandes des familles', 'Envoyées depuis l\'application des parents : préparez le document, la direction le signe, la famille est prévenue.', familles.map(d => { const e = eleveById(d.eleve_id); return `<div class="ca-row"><div><strong>${esc(e ? nomEleve(e) : 'Élève')}</strong> <span class="sec-sub">${esc(e ? nomClasse(e.classeId) : '')}</span><div class="sec-sub">${esc(d.texte)} · ${esc(d.auteur_nom || 'Parent')} · ${esc(quand(d.cree_le))}</div></div><div class="ca-r">${btnR('Préparer le document', `nouveauDocument({demandeId:'${esc(d.id)}'})`, 'btn-green')}</div></div>`; }).join('')) : '')
    + carteBureau('Registre des documents délivrés', 'Chaque document reçoit un numéro et, une fois signé, un code que l\'on peut vérifier en ligne.', `<div class="rg-barre"><div class="search-box"><svg class="search-ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><input class="search-in" id="doc-q" placeholder="Élève, numéro, document…" value="${esc(docQ)}" oninput="docQ=this.value;listeDocuments()"/></div><select class="fs" style="width:170px" onchange="docStatut=this.value;listeDocuments()" aria-label="Statut"><option value="">Tous les statuts</option>${['À signer', 'Signé', 'Remis', 'Annulé'].map(s => `<option${s === docStatut ? ' selected' : ''}>${s}</option>`).join('')}</select></div><div id="doc-liste"></div>`, `<button class="btn btn-green btn-sm" onclick="nouveauDocument()">+ Nouveau document</button>`);
  listeDocuments();
};
function listeDocuments(){
  const q = sansAcc(docQ), l = rg('document').filter(d => (!docStatut || d.statut === docStatut) && (!q || sansAcc([d.numero, d.data.eleveNom, d.data.titre, d.data.classe].join(' ')).includes(q)));
  const el = g('doc-liste'); if (!el) return;
  el.innerHTML = tableau(['N°', 'Date', 'Élève', 'Document', 'Statut', ''], l.map(d => `<tr><td class="mono">${esc(d.numero)}</td><td>${esc(quand(d.creeLe))}</td><td><strong>${esc(d.data.eleveNom || '')}</strong><div class="sec-sub">${esc(d.data.classe || '')}</div></td><td>${esc(d.data.titre || '')}${d.data.motif ? `<div class="sec-sub">${esc(d.data.motif)}</div>` : ''}</td><td>${badgeRegistre(d.statut)}${d.data.signature ? `<div class="sec-sub">par ${esc(d.data.signature.par)}</div>` : ''}</td><td>${actionsDocument(d)}</td></tr>`), 'Aucun document délivré pour le moment');
}
function actionsDocument(d){
  const id = esc(d.id);
  return actionsR([
    btnR(icon('printer') + (d.statut === 'À signer' ? ' Aperçu' : ' Imprimer'), `imprimerDocument('${id}')`),
    d.statut === 'À signer' && isDir() ? btnR('Signer', `signerDocument('${id}')`, 'btn-green') : '',
    d.statut === 'Signé' && canFin() ? btnR('Remis à la famille', `remettreDocument('${id}')`, 'btn-green') : '',
    ['Signé', 'Remis'].includes(d.statut) && isDir() ? btnR('Annuler', `annulerDocument('${id}')`, 'btn-danger') : '',
    d.statut === 'À signer' ? btnR(icon('edit'), `nouveauDocument({},'${id}')`) + btnR('×', `retirerFiche('${id}','Document retiré')`, 'btn-danger') : ''
  ]);
}
function nouveauDocument(pref = {}, ficheId = ''){
  const fiche = ficheId ? rgId(ficheId) : null, dem = pref.demandeId ? REG_DEMANDES.find(d => d.id === pref.demandeId) : null;
  const v = fiche ? { ...fiche.data, eleveId: fiche.eleveId } : { eleveId: dem?.eleve_id || pref.eleveId || '', sorte: SORTES_DOC[dem?.ref_id] ? dem.ref_id : (pref.sorte || 'inscription'), motif: dem ? String(dem.texte || '').replace(/^[^:]*:\s*/, '') : '', trimestre: typeof trimestreCourant === 'function' ? trimestreCourant() : 'T1', dateDepart: today(), signer: true };
  const champs = [['eleveId', 'Élève', 'select', { options: optEleves(), req: true, full: true }], ['sorte', 'Document', 'select', { options: optObj(SORTES_DOC), change: 'rfVisibilite()' }],
    ['motif', 'Pour servir à (facultatif)', 'text', { ph: 'Ex. dossier de bourse, allocations familiales…', max: 200 }],
    ['trimestre', 'Trimestre', 'select', { options: optTrimestres(), quand: ['releve', 'duplicata'] }],
    ['dateDepart', 'Date de départ', 'date', { quand: ['radiation'] }], ['ecoleAccueil', 'École d\'accueil', 'text', { quand: ['radiation'], max: 150 }],
    ['motifDepart', 'Motif du départ', 'select', { quand: ['radiation'], options: [['Changement d\'école', 'Changement d\'école'], ['Déménagement', 'Déménagement'], ['Raisons familiales', 'Raisons familiales'], ['Exclusion définitive', 'Exclusion définitive'], ['Autre', 'Autre']] }],
    ['resultat', 'Ce qui est attesté', 'textarea', { quand: ['reussite'], ph: 'Ex. a été admis(e) en classe supérieure avec une moyenne annuelle de 13,25/20.', rows: 2 }],
    ['titre', 'Titre du document', 'text', { quand: ['autre'], max: 120 }], ['texte', 'Texte de l\'attestation', 'textarea', { quand: ['autre'], rows: 4, ph: 'Je soussigné(e)… atteste que…' }],
    ...(isDir() && !fiche ? [['signer', 'Je le signe tout de suite', 'check']] : [])];
  ouvrirFormulaire(fiche ? 'Modifier le document ' + fiche.numero : 'Nouveau document', champs, v, async x => {
    const e = eleveById(x.eleveId); if (!e) throw new Error('Choisissez un élève');
    if (x.sorte === 'radiation'){ const s = EC.situationEleve(e.id, db.charges, db.paiements, today()); if (s.reste > 0 && canFin() && !confirm(`${nomEleve(e)} doit encore ${money(s.reste)}. Préparer quand même le certificat de radiation ?`)) return false; }
    const signer = x.signer; delete x.signer;
    const data = { ...x, titre: x.sorte === 'autre' ? (x.titre || 'Attestation') : SORTES_DOC[x.sorte], eleveNom: nomEleve(e), classe: nomClasse(e.classeId), matricule: e.matricule || '', anneeId: annee().id, demandeId: fiche?.data.demandeId || pref.demandeId || '' };
    delete data.eleveId;
    if (fiche) return !!(await modifierFiche(fiche.id, data, null, 'Document modifié'));
    const f = await creerFiche('document', data, { eleveId: e.id, message: signer ? '' : isDir() ? 'Document préparé : signez-le depuis le parapheur' : 'Document envoyé à la direction pour signature' });
    if (!f) return false;
    if (dem){ try { await apiCall('PATCH', '/ecole/demandes/' + dem.id, { reponse: `Votre demande est en préparation (document n° ${f.numero}). L'école vous prévient dès qu'il est signé.` }); REG_DEMANDES = REG_DEMANDES.filter(d => d.id !== dem.id); } catch (_) {} }
    if (signer) await signerDocument(f.id);
    rafraichirRegistres();
  }, { bouton: fiche ? 'Enregistrer' : 'Préparer le document', intro: isDir() ? '' : 'Le document part dans le parapheur de la direction. Une fois signé, vous l\'imprimez et le remettez à la famille.' });
}
async function signerDocument(id){
  const f = await gesteFiche(id, 'signer', {}, 'Document signé');
  if (f?.data?.demandeId){
    const e = eleveById(f.eleveId);
    await commitEcole(() => db.notifications.push({ id: nid('NO'), type: 'information', date: today(), titre: 'Document prêt : ' + f.data.titre, texte: `Le document demandé pour ${e ? e.prenom : 'votre enfant'} (n° ${f.numero}) est signé. Vous pouvez le retirer au secrétariat.`, publics: ['parents'], classeIds: [], eleveId: f.eleveId, par: CU?.label || '' }), '');
  }
  return f;
}
async function signerTout(){ const l = rg('document').filter(d => d.statut === 'À signer'); for (const d of l) await signerDocument(d.id); if (l.length) toast(l.length + ' document(s) signé(s)', 'green'); }
function remettreDocument(id){ ouvrirFormulaire('Remis à la famille', [['a', 'Remis à', 'text', { ph: 'Nom de la personne qui le reçoit', max: 120 }]], {}, x => gesteFiche(id, 'remettre', { a: x.a }, 'Document remis').then(Boolean), { bouton: 'Confirmer la remise' }); }
function annulerDocument(id){ ouvrirFormulaire('Annuler le document', [['motif', 'Motif de l\'annulation', 'textarea', { req: true, rows: 2 }]], {}, x => gesteFiche(id, 'annuler', { motif: x.motif }, 'Document annulé : la vérification en ligne l\'indique').then(Boolean), { bouton: 'Annuler le document', intro: 'Le numéro reste dans le registre. Toute personne qui vérifie le code verra que ce document est annulé.' }); }

const signatureDe = parId => rg('signature').find(s => s.auteurId === parId)?.data?.image || '';
function blocSignature(x){
  const img = x.signature ? signatureDe(x.signature.parId) : '';
  return `<div class="sign"><div style="border:0"></div><div style="border:0">${img ? `<img src="${esc(img)}" alt="" style="max-height:70px;max-width:220px;display:block;margin:0 auto 4px">` : '<div style="height:60px"></div>'}<div style="border-top:1px solid #94a3b8;padding-top:6px">Le Directeur / La Directrice${x.signature ? `<br><strong>${esc(x.signature.par)}</strong><br><small>Signé électroniquement le ${esc(fmtDate(jourDe(x.signature.le)))}</small>` : '<br>(signature et cachet)'}</div></div></div>`;
}
function piedDocument(d){
  const x = d.data;
  return `<div style="margin-top:26px;border-top:1px dashed #cbd5e1;padding-top:8px;font-size:10.5px;color:#475569;text-align:center">Document n° <strong>${esc(d.numero)}</strong>${x.signature ? ` · Code de vérification : <strong style="letter-spacing:1px">${esc(x.signature.code)}</strong> · à vérifier sur ${esc(location.origin)}/verifier` : ''}</div>`;
}
const filigrane = d => d.statut === 'À signer' ? '<div style="position:fixed;top:40%;left:0;right:0;text-align:center;font-size:64px;color:rgba(220,38,38,.12);transform:rotate(-24deg);font-weight:800;pointer-events:none">PROJET NON SIGNÉ</div>' : d.statut === 'Annulé' ? '<div style="position:fixed;top:40%;left:0;right:0;text-align:center;font-size:80px;color:rgba(220,38,38,.18);transform:rotate(-24deg);font-weight:800;pointer-events:none">ANNULÉ</div>' : '';
function tableauNotesEleve(e, tri){
  const c = classeById(e.classeId); if (!c) return '<p>Classe introuvable.</p>';
  const res = SC.resultatsClasse(db, c, tri), x = res.eleves.find(r => r.id === e.id);
  if (!x || res.maternelle) return '<p><em>Aucune note enregistrée pour ce trimestre.</em></p>';
  return `<table><thead><tr><th>Matière</th><th class="c">Coef.</th><th class="c">Moyenne /20</th><th class="c">Rang</th><th>Appréciation</th></tr></thead><tbody>${x.lignes.map(l => `<tr><td>${esc(l.nom)}</td><td class="c">${esc(l.coef)}</td><td class="c">${esc(fmtNote(l.moyenne))}</td><td class="c">${esc(l.rang || '—')}</td><td>${esc(l.appreciation || '')}</td></tr>`).join('')}<tr class="tot"><td>Moyenne générale</td><td class="c">${esc(x.totalCoef)}</td><td class="c">${esc(fmtNote(x.moyenne))}</td><td class="c">${esc(x.rang ? x.rang + (x.exaequo ? ' ex' : '') + ' / ' + res.stats.classes : '—')}</td><td></td></tr></tbody></table>`;
}
function imprimerDocument(id){
  const d = rgId(id); if (!d) return;
  const x = d.data, e = eleveById(d.eleveId) || { nom: x.eleveNom, prenom: '', matricule: x.matricule }, st = db.settings || {}, f = e.sexe === 'F';
  const qui = `l'élève <strong>${esc(x.eleveNom)}</strong>, ${f ? 'née' : 'né'} le <strong>${esc(fmtDate(e.dateNaissance || '') || '……………')}</strong> à <strong>${esc(e.lieuNaissance || '……………')}</strong>, matricule <strong>${esc(x.matricule || '')}</strong>`;
  const soussigne = `Je soussigné(e), Directeur / Directrice de l'établissement <strong>${esc(st.nom || '')}</strong>,`;
  const pour = x.motif ? `<p>Le présent document est délivré à la demande de l'intéressé(e) pour servir à : ${esc(x.motif)}.</p>` : '<p>En foi de quoi, le présent document est délivré pour servir et valoir ce que de droit.</p>';
  const lieu = `<p style="text-align:right">Fait à ${esc(st.ville || 'Pointe-Noire')}, le ${esc(fmtDate(x.signature ? jourDe(x.signature.le) : today()))}</p>`;
  const an = esc(annee().libelle || annee().id), tri = TRI_LABEL[x.trimestre] || x.trimestre || '';
  const textes = {
    inscription: `<p>${soussigne} atteste que ${qui}, est ${f ? 'régulièrement inscrite' : 'régulièrement inscrit'} en classe de <strong>${esc(x.classe)}</strong> au titre de l'${an}.</p>`,
    frequentation: `<p>${soussigne} atteste que ${qui}, inscrit${f ? 'e' : ''} en classe de <strong>${esc(x.classe)}</strong>, fréquente régulièrement les cours de l'établissement depuis le <strong>${esc(fmtDate(e.dateInscription || annee().debut))}</strong>.</p>`,
    radiation: `<p>${soussigne} certifie que ${qui}, inscrit${f ? 'e' : ''} en classe de <strong>${esc(x.classe)}</strong> au titre de l'${an}, a quitté l'établissement le <strong>${esc(fmtDate(x.dateDepart))}</strong>.</p><p>Motif : ${esc(x.motifDepart || '—')}${x.ecoleAccueil ? `. École d'accueil : <strong>${esc(x.ecoleAccueil)}</strong>` : ''}.</p><p>${f ? 'Elle' : 'Il'} est rayé${f ? 'e' : ''} des registres de l'établissement à compter de cette date.</p>`,
    releve: `<p>Relevé des moyennes de ${qui}, classe de <strong>${esc(x.classe)}</strong>, ${esc(tri)} de l'${an}.</p>${tableauNotesEleve(e, x.trimestre)}`,
    duplicata: `<p>Duplicata du bulletin du <strong>${esc(tri)}</strong> de ${qui}, classe de <strong>${esc(x.classe)}</strong>, ${an}.</p>${tableauNotesEleve(e, x.trimestre)}`,
    reussite: `<p>${soussigne} atteste que ${qui}, élève en classe de <strong>${esc(x.classe)}</strong> au titre de l'${an} :</p><p style="padding-left:16px"><strong>${esc(x.resultat || '')}</strong></p>`,
    autre: `<p style="white-space:pre-line">${esc(x.texte || '')}</p>`
  };
  const titre = (x.sorte === 'duplicata' ? 'DUPLICATA — ' : '') + String(x.titre || 'Attestation').toUpperCase();
  imprimer(x.titre + ' — ' + x.eleveNom, `${filigrane(d)}<h2 class="doc-title">${esc(titre)}</h2><div class="cert" style="${['releve', 'duplicata'].includes(x.sorte) ? 'max-width:720px;line-height:1.6' : ''}">${textes[x.sorte] || textes.autre}${['releve', 'duplicata'].includes(x.sorte) ? '' : pour}${lieu}${blocSignature(x)}</div>${piedDocument(d)}`);
}

/* ════════ SECRÉTARIAT : TIRAGES ET FOURNITURES ════════ */
RENDUS_REG.tirages = body => {
  const sujets = rg('sujet').filter(s => s.statut === 'Validé').sort((a, b) => (a.data.datePrevue || '9').localeCompare(b.data.datePrevue || '9'));
  const aTirer = sujets.filter(s => !s.data.tirage), faits = sujets.filter(s => s.data.tirage).slice(-15).reverse();
  const dem = rg('demande').filter(d => ['photocopies', 'materiel'].includes(d.data.sorte)), attente = dem.filter(d => d.statut === 'En attente');
  const ligneSujet = s => `<tr><td><strong>${esc(s.data.titre)}</strong><div class="sec-sub">${esc(s.data.sorte || '')} · ${esc(s.numero)}</div></td><td>${esc(nomClasse(s.data.classeId))}</td><td>${esc(nomMatiere(s.data.matiereId))}<div class="sec-sub">${esc(s.auteur)}</div></td><td>${s.data.datePrevue ? `<strong${s.data.datePrevue <= EC.addDays(today(), 1) && !s.data.tirage ? ' class="red"' : ''}>${esc(fmtDate(s.data.datePrevue))}</strong>` : '—'}</td><td>${esc(s.data.tirage ? s.data.tirage.copies + ' copie(s) le ' + quand(s.data.tirage.le) : (s.data.copies || effectif(s.data.classeId)) + ' copie(s)')}</td><td>${actionsR([lienPiece(s.data.fichierSujet, 'Sujet'), s.data.tirage ? '' : btnR('Tirage fait', `tirageFait('${esc(s.id)}')`, 'btn-green')])}</td></tr>`;
  body.innerHTML = totauxBureau([['Sujets à tirer', aTirer.length, 'validés par le censeur', aTirer.length], ['Demandes en attente', attente.length, 'photocopies et matériel', attente.length], ['Tirés récemment', faits.length, '']])
    + carteBureau('Sujets validés à tirer', 'Le censeur a validé ces sujets : imprimez le nombre de copies demandé, puis cochez « Tirage fait ».', tableau(['Sujet', 'Classe', 'Matière', 'Pour le', 'Copies', ''], aTirer.map(ligneSujet), 'Aucun sujet à tirer'))
    + carteBureau('Demandes de photocopies et de matériel', 'Envoyées par les professeurs depuis « Mon bureau ».', tableau(['Demande', 'De', 'Détail', 'Statut', ''], dem.slice(0, 40).map(ligneDemande), 'Aucune demande'))
    + (faits.length ? carteBureau('Derniers tirages', '', tableau(['Sujet', 'Classe', 'Matière', 'Pour le', 'Copies', ''], faits.map(ligneSujet))) : '');
};
function tirageFait(id){ const s = rgId(id); ouvrirFormulaire('Tirage fait : ' + s.data.titre, [['copies', 'Nombre de copies imprimées', 'number', { min: 0, def: s.data.copies || effectif(s.data.classeId) }]], {}, x => gesteFiche(id, 'tirer', { copies: x.copies }, 'Tirage enregistré').then(Boolean)); }

/* ════════ SECRÉTARIAT : COURRIER ════════ */
const NATURES_COURRIER = ['Lettre', 'Note officielle', 'Circulaire', 'Facture', 'Convocation', 'Invitation', 'Colis', 'Autre'];
let crQ = '', crSens = '';
RENDUS_REG.courrier = body => {
  const l = rg('courrier'), n = f => l.filter(f).length;
  body.innerHTML = totauxBureau([['À orienter', n(c => c.statut === 'Enregistré' && c.data.sens === 'arrivee'), 'par la direction', isDir() && n(c => c.statut === 'Enregistré' && c.data.sens === 'arrivee')], ['Transmis, en cours', n(c => c.statut === 'Transmis'), ''], ['Arrivés cette année', n(c => c.data.sens === 'arrivee'), ''], ['Départs', n(c => c.data.sens === 'depart'), '']])
    + carteBureau('Registre du courrier', 'Scannez ou photographiez la lettre : elle reste consultable, la direction l\'oriente vers la bonne personne.', `<div class="rg-barre"><div class="search-box"><svg class="search-ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><input class="search-in" placeholder="Objet, expéditeur, numéro…" value="${esc(crQ)}" oninput="crQ=this.value;listeCourrier()"/></div><select class="fs" style="width:150px" onchange="crSens=this.value;listeCourrier()" aria-label="Sens"><option value="">Arrivée et départ</option><option value="arrivee"${crSens === 'arrivee' ? ' selected' : ''}>Arrivée</option><option value="depart"${crSens === 'depart' ? ' selected' : ''}>Départ</option></select><button class="btn btn-outline btn-sm" onclick="imprimerRegistreCourrier()">${icon('printer')} Registre</button></div><div id="cr-liste"></div>`, `<div class="rg-act"><button class="btn btn-green btn-sm" onclick="nouveauCourrier('arrivee')">+ Courrier arrivé</button><button class="btn btn-outline btn-sm" onclick="nouveauCourrier('depart')">+ Courrier départ</button></div>`);
  listeCourrier();
};
const courrierFiltre = () => { const q = sansAcc(crQ); return rg('courrier').filter(c => (!crSens || c.data.sens === crSens) && (!q || sansAcc([c.numero, c.data.objet, c.data.correspondant, c.data.reference].join(' ')).includes(q))); };
function listeCourrier(){
  const el = g('cr-liste'); if (!el) return;
  el.innerHTML = tableau(['N°', 'Date', 'Sens', 'Correspondant', 'Objet', 'Statut', ''], courrierFiltre().map(c => `<tr class="rg-clic" onclick="voirCourrier('${esc(c.id)}')"><td class="mono">${esc(c.numero)}</td><td>${esc(fmtDate(c.data.date || jourDe(c.creeLe)))}</td><td>${c.data.sens === 'depart' ? '<span class="badge b-gray">Départ</span>' : '<span class="badge b-blue">Arrivée</span>'}</td><td>${esc(c.data.correspondant || '')}</td><td><strong>${esc(c.data.objet || '')}</strong>${c.data.confidentiel ? ' <span class="badge b-red">Confidentiel</span>' : ''}${c.data.transmisNom ? `<div class="sec-sub">→ ${esc(c.data.transmisNom)}</div>` : ''}</td><td>${badgeRegistre(c.statut)}</td><td>${actionsR([lienPiece(c.data.scan, 'Scan'), btnR('Ouvrir', `voirCourrier('${esc(c.id)}')`)])}</td></tr>`), 'Aucun courrier enregistré');
}
function nouveauCourrier(sens, ficheId = ''){
  const f = ficheId ? rgId(ficheId) : null, s = f?.data.sens || sens;
  ouvrirFormulaire((f ? 'Modifier le courrier ' + f.numero : s === 'depart' ? 'Courrier départ' : 'Courrier arrivé'), [
    ['date', s === 'depart' ? 'Date d\'envoi' : 'Date de réception', 'date', { def: today(), req: true }], ['nature', 'Nature', 'select', { options: NATURES_COURRIER.map(x => [x, x]) }],
    ['correspondant', s === 'depart' ? 'Destinataire' : 'Expéditeur', 'text', { req: true, max: 150, ph: 'Ex. Direction départementale de l\'enseignement' }], ['reference', 'Référence du courrier', 'text', { max: 80, ph: 'N° ou référence portée sur la lettre' }],
    ['objet', 'Objet', 'text', { req: true, max: 200, full: true }], ['resume', 'Résumé', 'textarea', { rows: 3, ph: 'Ce que dit la lettre, ce qui est demandé, la date limite…' }],
    ['echeance', 'Réponse attendue avant le', 'date', {}], ['scan', 'Scan ou photo de la lettre', 'fichier', {}], ['confidentiel', 'Confidentiel : seulement la direction et le secrétariat', 'check']
  ], f?.data || {}, async x => { const data = { ...x, sens: s }; return !!(f ? await modifierFiche(f.id, data, null, 'Courrier modifié') : await creerFiche('courrier', data, { message: s === 'arrivee' ? 'Courrier enregistré : la direction va l\'orienter' : 'Courrier départ enregistré' })); });
}
async function voirCourrier(id){
  await equipeEcole(); const c = rgId(id); if (!c) { toast('Courrier introuvable', 'red'); return; }
  const x = c.data, moiDest = x.transmisA === moiId();
  const info = (k, v) => v ? `<div class="rg-info"><span>${k}</span><strong>${v}</strong></div>` : '';
  fenetreReg(`${c.numero} · ${x.objet || ''}`, `<div class="rg-infos">${info('Sens', x.sens === 'depart' ? 'Départ' : 'Arrivée')}${info('Date', esc(fmtDate(x.date)))}${info(x.sens === 'depart' ? 'Destinataire' : 'Expéditeur', esc(x.correspondant))}${info('Nature', esc(x.nature))}${info('Référence', esc(x.reference))}${info('Réponse avant le', esc(fmtDate(x.echeance || '')))}${info('Statut', badgeRegistre(c.statut))}</div>
    ${x.resume ? `<p style="white-space:pre-line">${esc(x.resume)}</p>` : ''}${x.scan ? `<p>${lienPiece(x.scan, 'Ouvrir le scan : ' + x.scan.nom)}</p>` : ''}
    ${x.instruction ? `<div class="alert-box ab-blue" style="margin:10px 0"><span>✎</span><span><strong>Instruction de ${esc(x.instruction.par)}</strong> (${esc(quand(x.instruction.le))}) : ${esc(x.instruction.texte || '—')}${x.transmisNom ? `<br>Transmis à <strong>${esc(x.transmisNom)}</strong>` : ''}</span></div>` : ''}
    ${x.suite ? `<div class="alert-box ab-green" style="margin:10px 0"><span>✓</span><span><strong>Suite donnée par ${esc(x.suite.par)}</strong> (${esc(quand(x.suite.le))}) : ${esc(x.suite.texte || '—')}</span></div>` : ''}`,
    `<button class="btn btn-outline" onclick="closeM('m-reg')">Fermer</button>${canFin() && c.statut === 'Enregistré' ? `<button class="btn btn-danger" onclick="closeM('m-reg');retirerFiche('${esc(id)}','Courrier retiré')">Retirer</button>` : ''}${canFin() ? `<button class="btn btn-outline" onclick="nouveauCourrier('','${esc(id)}')">${icon('edit')} Modifier</button>` : ''}${isDir() ? `<button class="btn btn-outline" onclick="instruireCourrier('${esc(id)}')">Orienter</button>` : ''}${(canFin() || moiDest) && !['Traité', 'Classé'].includes(c.statut) ? `<button class="btn btn-green" onclick="traiterCourrier('${esc(id)}')">Suite donnée</button>` : ''}`);
}
async function instruireCourrier(id){
  await equipeEcole(); const c = rgId(id);
  ouvrirFormulaire('Orienter le courrier ' + c.numero, [['transmisA', 'Transmettre à', 'select', { options: optEquipe(PERSONNEL_ECOLE, '— Personne : je le garde —'), full: true }], ['instruction', 'Instruction', 'textarea', { rows: 3, ph: 'Ex. Préparer la réponse pour vendredi. Me la soumettre avant envoi.' }]], { transmisA: c.data.transmisA || '', instruction: c.data.instruction?.texte || '' },
    x => gesteFiche(id, 'instruire', x, x.transmisA ? 'Courrier transmis : la personne le voit dans ses tâches' : 'Instruction enregistrée').then(Boolean), { bouton: 'Orienter' });
}
function traiterCourrier(id){ ouvrirFormulaire('Suite donnée au courrier', [['suite', 'Ce qui a été fait', 'textarea', { rows: 3, req: true, ph: 'Ex. Réponse envoyée le 12/01 (courrier départ CR-2027-0004).' }], ['classer', 'Classer le courrier (plus rien à faire)', 'check', { def: true }]], {}, x => gesteFiche(id, 'traiter', x, 'Courrier traité').then(Boolean)); }
function imprimerRegistreCourrier(){
  imprimer('Registre du courrier', `<h2 class="doc-title">REGISTRE DU COURRIER</h2><table><thead><tr><th>N°</th><th>Date</th><th>Sens</th><th>Correspondant</th><th>Objet</th><th>Orienté vers</th><th>Statut</th></tr></thead><tbody>${courrierFiltre().map(c => `<tr><td>${esc(c.numero)}</td><td>${esc(fmtDate(c.data.date))}</td><td>${c.data.sens === 'depart' ? 'Départ' : 'Arrivée'}</td><td>${esc(c.data.correspondant || '')}</td><td>${esc(c.data.objet || '')}</td><td>${esc(c.data.transmisNom || '')}</td><td>${esc(c.statut)}</td></tr>`).join('')}</tbody></table>`, { paysage: true });
}

/* ════════ SECRÉTARIAT : VISITEURS ET SORTIES D'ÉLÈVES ════════ */
let vsJour = '';
const MOTIFS_SORTIE = ['Malade', 'Rendez-vous médical', 'Raison familiale', 'Décès dans la famille', 'Exclusion temporaire', 'Autre'];
RENDUS_REG.visites = body => {
  vsJour = vsJour || today();
  const visites = rg('visite').filter(v => v.data.date === vsJour).sort((a, b) => (a.data.arrivee || '').localeCompare(b.data.arrivee || ''));
  const sorties = rg('sortie').filter(s => s.data.date === vsJour).sort((a, b) => (a.data.heure || '').localeCompare(b.data.heure || ''));
  const enCours = rg('visite').filter(v => v.statut === 'En cours');
  body.innerHTML = `<div class="rg-barre"><label class="fl" for="vs-jour" style="margin:0">Jour</label><input class="fi" type="date" id="vs-jour" style="width:170px" value="${esc(vsJour)}" onchange="vsJour=this.value;pageRegistre('accueil')"/><button class="btn btn-outline btn-sm" onclick="imprimerRegistreJour()">${icon('printer')} Registre du jour</button></div>`
    + totauxBureau([['Visiteurs', visites.length, fmtDate(vsJour)], ['Encore dans l\'école', enCours.length, 'visiteurs sans heure de départ', enCours.length], ['Sorties d\'élèves', sorties.length, fmtDate(vsJour)]])
    + `<div class="ec-stats-grid">` + carteBureau('Visiteurs', 'Qui entre dans l\'école, pour voir qui, à quelle heure.', tableau(['Arrivée', 'Visiteur', 'Motif', 'Départ'], visites.map(v => `<tr><td class="mono">${esc(v.data.arrivee || '')}</td><td><strong>${esc(v.data.nom)}</strong><div class="sec-sub">${esc([v.data.tel, v.data.piece].filter(Boolean).join(' · '))}</div></td><td>${esc(v.data.motif || '')}${v.data.voir ? `<div class="sec-sub">Voir : ${esc(v.data.voir)}</div>` : ''}</td><td>${v.statut === 'En cours' ? btnR('Départ', `gesteFiche('${esc(v.id)}','partir',{heure:''},'Départ noté')`, 'btn-green') : `<span class="mono">${esc(v.data.depart || '')}</span>`} ${btnR('×', `retirerFiche('${esc(v.id)}')`, 'btn-danger')}</td></tr>`), 'Aucun visiteur ce jour'), `<button class="btn btn-green btn-sm" onclick="nouveauVisiteur()">+ Visiteur</button>`)
    + carteBureau('Sorties d\'élèves pendant les cours', 'Qui récupère l\'enfant, à quelle heure, pourquoi. Les parents sont prévenus.', tableau(['Heure', 'Élève', 'Récupéré par', 'Motif', ''], sorties.map(s => `<tr><td class="mono">${esc(s.data.heure || '')}</td><td><strong>${esc(s.data.eleveNom || '')}</strong><div class="sec-sub">${esc(s.data.classe || '')}</div></td><td>${esc(s.data.recupere || '')}<div class="sec-sub">${esc([s.data.lien, s.data.piece].filter(Boolean).join(' · '))}</div></td><td>${esc(s.data.motif || '')}${s.data.precisions ? `<div class="sec-sub">${esc(s.data.precisions)}</div>` : ''}</td><td>${actionsR([btnR(icon('printer'), `imprimerBilletSortie('${esc(s.id)}')`), btnR('×', `retirerFiche('${esc(s.id)}')`, 'btn-danger')])}</td></tr>`), 'Aucune sortie ce jour'), `<button class="btn btn-green btn-sm" onclick="nouvelleSortie()">+ Sortie d'élève</button>`) + '</div>';
};
function nouveauVisiteur(){
  ouvrirFormulaire('Nouveau visiteur', [['nom', 'Nom du visiteur', 'text', { req: true, max: 120 }], ['tel', 'Téléphone', 'tel', { max: 30 }], ['piece', 'Pièce d\'identité (n°)', 'text', { max: 60 }], ['arrivee', 'Heure d\'arrivée', 'time', { def: heureNow() }],
    ['motif', 'Motif de la visite', 'select', { options: [['Rencontre avec un parent', 'Rencontre parent'], ['Inscription', 'Inscription'], ['Paiement', 'Paiement'], ['Livraison', 'Livraison / fournisseur'], ['Administration', 'Administration / inspection'], ['Autre', 'Autre']].map(([v, l]) => [v, l]) }], ['voir', 'Personne à voir', 'text', { max: 120, ph: 'Ex. Le directeur, M. Samba…' }]],
    { }, async x => !!(await creerFiche('visite', { ...x, date: vsJour || today() }, { message: 'Visiteur enregistré' })));
}
function nouvelleSortie(pref = {}){
  ouvrirFormulaire('Sortie d\'un élève', [['eleveId', 'Élève', 'select', { options: optEleves(), req: true, full: true }], ['heure', 'Heure de sortie', 'time', { def: heureNow() }], ['motif', 'Motif', 'select', { options: MOTIFS_SORTIE.map(m => [m, m]) }],
    ['recupere', 'Récupéré par', 'text', { req: true, max: 120, ph: 'Nom de la personne' }], ['lien', 'Lien avec l\'élève', 'select', { options: [['Père', 'Père'], ['Mère', 'Mère'], ['Tuteur / tutrice', 'Tuteur / tutrice'], ['Autre membre de la famille', 'Autre membre de la famille'], ['Seul(e), autorisé(e) par le parent', 'Seul(e), autorisé(e) par le parent']] }],
    ['piece', 'Pièce d\'identité ou téléphone', 'text', { max: 60 }], ['precisions', 'Précisions', 'text', { max: 200, full: true }], ['prevenir', 'Prévenir les parents dans leur application', 'check', { def: true }]], pref,
    async x => {
      const e = eleveById(x.eleveId); if (!e) throw new Error('Choisissez un élève');
      const prevenir = x.prevenir; delete x.prevenir;
      const f = await creerFiche('sortie', { ...x, date: vsJour || today(), eleveNom: nomEleve(e), classe: nomClasse(e.classeId), autorisePar: CU?.label || '' }, { eleveId: e.id, message: 'Sortie enregistrée' });
      if (!f) return false;
      if (prevenir) await commitEcole(() => db.notifications.push({ id: nid('NO'), type: 'information', date: today(), titre: 'Sortie de ' + e.prenom + ' à ' + x.heure, texte: `${e.prenom} a quitté l'école à ${x.heure} avec ${x.recupere} (${x.lien}). Motif : ${x.motif}${x.precisions ? ' — ' + x.precisions : ''}. Autorisé par ${CU?.label || 'l\'école'}.`, publics: ['parents'], classeIds: [], eleveId: e.id, par: CU?.label || '' }), 'Les parents sont prévenus');
    });
}
function imprimerBilletSortie(id){
  const s = rgId(id), x = s.data;
  imprimer('Billet de sortie — ' + x.eleveNom, `<h2 class="doc-title">BILLET DE SORTIE N° ${esc(s.numero)}</h2><div class="cert" style="line-height:1.9"><p>L'élève <strong>${esc(x.eleveNom)}</strong>, classe de <strong>${esc(x.classe)}</strong>, est autorisé(e) à quitter l'établissement le <strong>${esc(fmtDate(x.date))}</strong> à <strong>${esc(x.heure)}</strong>.</p><p>Motif : ${esc(x.motif)}${x.precisions ? ' — ' + esc(x.precisions) : ''}<br>Récupéré(e) par : <strong>${esc(x.recupere)}</strong> (${esc(x.lien)})${x.piece ? ' · ' + esc(x.piece) : ''}</p><div class="sign"><div>Signature de la personne qui récupère l'élève</div><div>Pour l'école : ${esc(x.autorisePar || '')}</div></div></div>`);
}
function imprimerRegistreJour(){
  const j = vsJour || today(), v = rg('visite').filter(x => x.data.date === j), s = rg('sortie').filter(x => x.data.date === j);
  imprimer('Registre du ' + fmtDate(j), `<h2 class="doc-title">REGISTRE DES VISITES ET SORTIES — ${esc(fmtDate(j))}</h2><h3>Visiteurs</h3><table><thead><tr><th>Arrivée</th><th>Départ</th><th>Nom</th><th>Téléphone / pièce</th><th>Motif</th><th>Personne vue</th></tr></thead><tbody>${v.map(x => `<tr><td>${esc(x.data.arrivee || '')}</td><td>${esc(x.data.depart || '')}</td><td>${esc(x.data.nom)}</td><td>${esc([x.data.tel, x.data.piece].filter(Boolean).join(' · '))}</td><td>${esc(x.data.motif || '')}</td><td>${esc(x.data.voir || '')}</td></tr>`).join('') || '<tr><td colspan="6">Aucun visiteur</td></tr>'}</tbody></table><h3>Sorties d'élèves</h3><table><thead><tr><th>Heure</th><th>Élève</th><th>Classe</th><th>Récupéré par</th><th>Motif</th><th>Autorisé par</th></tr></thead><tbody>${s.map(x => `<tr><td>${esc(x.data.heure)}</td><td>${esc(x.data.eleveNom)}</td><td>${esc(x.data.classe)}</td><td>${esc(x.data.recupere)} (${esc(x.data.lien)})</td><td>${esc(x.data.motif)}</td><td>${esc(x.data.autorisePar || '')}</td></tr>`).join('') || '<tr><td colspan="6">Aucune sortie</td></tr>'}</tbody></table>`, { paysage: true });
}

/* ════════ SECRÉTARIAT : RENDEZ-VOUS ════════ */
let rdvPasses = false;
RENDUS_REG.rdv = body => {
  const l = rg('rdv').filter(r => rdvPasses ? r.data.date < today() : r.data.date >= today()).sort((a, b) => (a.data.date + a.data.heure).localeCompare(b.data.date + b.data.heure) * (rdvPasses ? -1 : 1));
  const familles = REG_DEMANDES.filter(d => d.type === 'rendezvous' && d.statut !== 'Traité');
  const auj = rg('rdv').filter(r => r.data.date === today() && r.statut === 'Prévu');
  body.innerHTML = totauxBureau([['Aujourd\'hui', auj.length, 'rendez-vous prévus', auj.length], ['À venir', rg('rdv').filter(r => r.data.date > today() && r.statut === 'Prévu').length, ''], ['Demandes des familles', familles.length, 'à planifier', familles.length]])
    + (familles.length ? carteBureau('Demandes de rendez-vous des familles', 'Fixez la date : la famille voit la réponse dans son application.', familles.map(d => { const e = eleveById(d.eleve_id); return `<div class="ca-row"><div><strong>${esc(d.auteur_nom || 'Parent')}</strong> <span class="sec-sub">pour ${esc(e ? nomEleve(e) + ' (' + nomClasse(e.classeId) + ')' : '')}</span><div class="sec-sub">${esc(d.texte)} · ${esc(quand(d.cree_le))}</div></div><div class="ca-r">${btnR('Planifier', `nouveauRdv({demandeId:'${esc(d.id)}'})`, 'btn-green')}</div></div>`; }).join('')) : '')
    + carteBureau('Agenda des rendez-vous', 'Avec la direction, un professeur ou le secrétariat. La personne concernée le voit dans ses tâches le jour venu.', `<div class="rg-barre"><label class="sec-check"><input type="checkbox"${rdvPasses ? ' checked' : ''} onchange="rdvPasses=this.checked;pageRegistre('accueil')"/> Voir les rendez-vous passés</label></div>` + tableau(['Date', 'Avec', 'Famille', 'Motif', 'Statut', ''], l.map(r => `<tr><td><strong>${esc(fmtDate(r.data.date))}</strong> <span class="mono">${esc(r.data.heure || '')}</span></td><td>${esc(r.data.avecNom || '')}</td><td>${esc(r.data.parent || '')}<div class="sec-sub">${esc([r.data.eleveNom, r.data.tel].filter(Boolean).join(' · '))}</div></td><td>${esc(r.data.motif || '')}${r.data.compteRendu ? `<div class="sec-sub">CR : ${esc(r.data.compteRendu)}</div>` : ''}</td><td>${badgeRegistre(r.statut)}</td><td>${r.statut === 'Prévu' ? actionsR([btnR('Fait', `finRdv('${esc(r.id)}','Fait')`, 'btn-green'), btnR('Absent', `gesteFiche('${esc(r.id)}','rdv',{statut:'Absent'},'Noté')`), btnR('Annuler', `gesteFiche('${esc(r.id)}','rdv',{statut:'Annulé'},'Rendez-vous annulé')`)]) : btnR('×', `retirerFiche('${esc(r.id)}')`, 'btn-danger')}</td></tr>`), rdvPasses ? 'Aucun rendez-vous passé' : 'Aucun rendez-vous à venir'), `<button class="btn btn-green btn-sm" onclick="nouveauRdv()">+ Rendez-vous</button>`);
};
async function nouveauRdv(pref = {}){
  await equipeEcole();
  const dem = pref.demandeId ? REG_DEMANDES.find(d => d.id === pref.demandeId) : null, e = dem ? eleveById(dem.eleve_id) : null;
  const parent = e ? (e.parents || []).find(p => p.nom === dem.auteur_nom) || e.parents?.[0] : null;
  ouvrirFormulaire('Nouveau rendez-vous', [['date', 'Date', 'date', { req: true, def: EC.addDays(today(), 1) }], ['heure', 'Heure', 'time', { req: true, def: '08:00' }], ['avecId', 'Avec', 'select', { options: optEquipe(PERSONNEL_ECOLE), req: true, full: true }],
    ['eleveId', 'Élève concerné', 'select', { options: optEleves() }], ['parent', 'Parent', 'text', { max: 120 }], ['tel', 'Téléphone', 'tel', { max: 30 }], ['motif', 'Motif', 'textarea', { rows: 2 }]],
    { eleveId: e?.id || '', parent: dem?.auteur_nom || parent?.nom || '', tel: parent?.tel || '', motif: dem?.texte || '', avecId: (REG_EQUIPE || []).find(u => u.role === 'admin')?.id || '' },
    async x => {
      const el = eleveById(x.eleveId), avecNom = nomPersonne(x.avecId);
      const f = await creerFiche('rdv', { ...x, avecNom, eleveNom: el ? nomEleve(el) : '' }, { eleveId: x.eleveId, message: 'Rendez-vous enregistré' });
      if (!f) return false;
      if (dem){ try { await apiCall('PATCH', '/ecole/demandes/' + dem.id, { reponse: `Rendez-vous fixé le ${fmtDate(x.date)} à ${x.heure} avec ${avecNom}. Présentez-vous au secrétariat.` }); REG_DEMANDES = REG_DEMANDES.filter(d => d.id !== dem.id); rafraichirRegistres(); } catch (_) {} }
    });
}
function finRdv(id, statut){ ouvrirFormulaire('Compte rendu du rendez-vous', [['compteRendu', 'Ce qui a été dit et décidé (facultatif)', 'textarea', { rows: 3 }]], {}, x => gesteFiche(id, 'rdv', { statut, compteRendu: x.compteRendu }, 'Rendez-vous terminé').then(Boolean), { bouton: 'Terminer' }); }

/* ════════ SECRÉTARIAT : DOSSIERS DES ÉLÈVES ════════ */
const PIECES_ELEVE = [['naissance', 'Acte de naissance'], ['photo', 'Photos d\'identité'], ['bulletin', 'Bulletins de l\'année précédente', e => !/mater/i.test(EC.niveau(classeById(e.classeId)?.niveau)?.cycle || '')], ['radiation', 'Certificat de radiation de l\'ancienne école', e => !!e.nouveau && !!e.ancienneEcole], ['vaccination', 'Carnet de vaccination', e => /mater|prim/i.test(EC.niveau(classeById(e.classeId)?.niveau)?.cycle || '')]];
const piecesRequises = e => PIECES_ELEVE.filter(p => !p[2] || p[2](e));
const piecesDe = id => rg('piece').filter(p => p.eleveId === id);
const manquantes = e => { const l = piecesDe(e.id); return piecesRequises(e).filter(([k]) => !l.some(p => p.data.sorte === k)); };
let dsClasse = '', dsIncomplets = true;
RENDUS_REG.dossiers = body => {
  const tous = actifs(), inc = tous.filter(e => manquantes(e).length);
  const l = tous.filter(e => (!dsClasse || e.classeId === dsClasse) && (!dsIncomplets || manquantes(e).length)).sort((a, b) => nomClasse(a.classeId).localeCompare(nomClasse(b.classeId), 'fr') || nomEleve(a).localeCompare(nomEleve(b), 'fr'));
  body.innerHTML = totauxBureau([['Dossiers complets', tous.length - inc.length, 'sur ' + tous.length + ' élèves'], ['Incomplets', inc.length, 'au moins une pièce manque', inc.length], ['Pièces numérisées', rg('piece').filter(p => p.data.fichier).length, 'consultables sans chercher le papier']])
    + carteBureau('Pièces des dossiers', 'Photographiez la pièce avec le téléphone ou scannez-la : elle est rangée dans le dossier de l\'élève.', `<div class="rg-barre"><select class="fs" style="width:200px" onchange="dsClasse=this.value;pageRegistre('accueil')" aria-label="Classe">${optClasses('Toutes les classes').map(([v, t]) => `<option value="${esc(v)}"${v === dsClasse ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select><label class="sec-check"><input type="checkbox"${dsIncomplets ? ' checked' : ''} onchange="dsIncomplets=this.checked;pageRegistre('accueil')"/> Seulement les dossiers incomplets</label></div>`
    + tableau(['Élève', 'Classe', 'Pièces', 'Manquantes', ''], l.slice(0, 300).map(e => { const m = manquantes(e), r = piecesRequises(e).length; return `<tr class="rg-clic" onclick="dossierEleve('${esc(e.id)}')"><td><strong>${esc(nomEleve(e))}</strong>${e.nouveau ? ' <span class="badge b-blue">Nouveau</span>' : ''}</td><td>${esc(nomClasse(e.classeId))}</td><td><span class="badge ${m.length ? 'b-amber' : 'b-green'}">${r - m.length} / ${r}</span></td><td class="sec-sub">${esc(m.map(p => p[1]).join(', ') || 'Complet')}</td><td>${btnR('Dossier', `dossierEleve('${esc(e.id)}')`)}</td></tr>`; }), dsIncomplets ? 'Tous les dossiers sont complets ✓' : 'Aucun élève'));
};
function dossierEleve(id){
  const e = eleveById(id); if (!e) return;
  const pieces = piecesDe(id), req = piecesRequises(e), autres = pieces.filter(p => !req.some(([k]) => k === p.data.sorte));
  const ligne = (k, lib) => { const p = pieces.find(x => x.data.sorte === k); return `<div class="ca-row"><div><strong>${esc(lib)}</strong><div class="sec-sub">${p ? `Reçue le ${esc(quand(p.creeLe))} par ${esc(p.auteur)}${p.data.fichier ? '' : ' (sur papier)'}` : 'Manquante'}</div></div><div class="ca-r">${p ? actionsR([lienPiece(p.data.fichier, 'Voir'), btnR('×', `retirerPiece('${esc(p.id)}','${esc(id)}')`, 'btn-danger')]) : `<label class="btn btn-outline btn-xs">${icon('camera')} Scan / photo<input type="file" hidden accept="${TYPES_FICHIERS}" onchange="ajouterPiece('${esc(id)}','${k}','${esc(lib)}',this)"/></label>${btnR('Reçue sur papier', `ajouterPiece('${esc(id)}','${k}','${esc(lib)}',null)`)}`}</div></div>`; };
  fenetreReg('Dossier de ' + nomEleve(e), `<div class="sec-sub" style="margin-bottom:8px">${esc(nomClasse(e.classeId))} · matricule ${esc(e.matricule || '')}</div>${req.map(([k, l]) => ligne(k, l)).join('')}${autres.map(p => `<div class="ca-row"><div><strong>${esc(p.data.libelle || 'Autre pièce')}</strong><div class="sec-sub">Reçue le ${esc(quand(p.creeLe))}</div></div><div class="ca-r">${actionsR([lienPiece(p.data.fichier, 'Voir'), btnR('×', `retirerPiece('${esc(p.id)}','${esc(id)}')`, 'btn-danger')])}</div></div>`).join('')}
    <div class="rg-barre" style="margin-top:12px"><input class="fi" id="ds-autre" placeholder="Autre pièce : certificat médical, jugement…" maxlength="80"/><label class="btn btn-outline btn-sm">${icon('upload')} Ajouter<input type="file" hidden accept="${TYPES_FICHIERS}" onchange="ajouterPiece('${esc(id)}','autre',g('ds-autre').value||'Autre pièce',this)"/></label></div>`);
}
async function ajouterPiece(eleveId, sorte, libelle, input){
  try { const fichier = input ? await envoyerPiece(input) : null; if (await creerFiche('piece', { sorte, libelle, fichier }, { eleveId, message: 'Pièce ajoutée au dossier' })) dossierEleve(eleveId); }
  catch (e) { toast(e.message, 'red'); }
}
function retirerPiece(id, eleveId){ confirmDo('Retirer cette pièce du dossier ?', async () => { if (await regAppel('DELETE', '/registres/' + id, undefined, 'Pièce retirée')) dossierEleve(eleveId); }); }

/* ════════ PROFESSEURS : SUJETS ET CORRIGÉS ════════ */
const SORTES_SUJET = ['Interrogation', 'Devoir surveillé', 'Composition', 'Examen blanc', 'Devoir de maison'];
let sjFiltre = '';
RENDUS_REG.sujets = body => {
  const prof = roleIs('professeur'), tous = rg('sujet').sort((a, b) => (b.data.datePrevue || '').localeCompare(a.data.datePrevue || ''));
  const mes = tous.filter(s => s.auteurId === moiId()), banque = tous.filter(s => s.auteurId !== moiId() && s.statut === 'Validé');
  const aValider = tous.filter(s => s.statut === 'À valider');
  const ligne = (s, avecProf) => `<tr><td><strong>${esc(s.data.titre)}</strong><div class="sec-sub">${esc(s.data.sorte || '')} · ${esc(s.numero)}${s.data.duree ? ' · ' + esc(s.data.duree) : ''}</div>${s.data.avis?.commentaire ? `<div class="sec-sub rg-avis">« ${esc(s.data.avis.commentaire)} » — ${esc(s.data.avis.par)}</div>` : ''}</td><td>${esc(nomClasse(s.data.classeId))}</td><td>${esc(nomMatiere(s.data.matiereId))}${avecProf ? `<div class="sec-sub">${esc(s.auteur)}</div>` : ''}</td><td>${esc(fmtDate(s.data.datePrevue || '') || '—')}</td><td>${badgeRegistre(s.statut)}${s.data.tirage ? '<div class="sec-sub">Tiré</div>' : ''}</td><td>${actionsSujet(s)}</td></tr>`;
  const ent = ['Sujet', 'Classe', 'Matière', 'Pour le', 'Statut', ''];
  if (prof){
    body.innerHTML = totauxBureau([['Mes sujets', mes.length, ''], ['À revoir', mes.filter(s => s.statut === 'À revoir').length, 'remarques du censeur', mes.filter(s => s.statut === 'À revoir').length], ['En attente du censeur', mes.filter(s => s.statut === 'À valider').length, ''], ['Banque de sujets', banque.length, 'validés, de mes matières']])
      + carteBureau('Mes sujets', 'Déposez le sujet et son corrigé, envoyez-le au censeur : une fois validé, le secrétariat fait le tirage.', tableau(ent, mes.map(s => ligne(s))), `<button class="btn btn-green btn-sm" onclick="nouveauSujet()">+ Nouveau sujet</button>`)
      + carteBureau('Banque de sujets', 'Sujets validés de vos collègues, dans vos matières : pour vous inspirer ou réutiliser.', tableau(ent, banque.map(s => ligne(s, true)), 'La banque se remplit à mesure que les sujets sont validés'));
    return;
  }
  const q = sansAcc(sjFiltre), l = tous.filter(s => !q || sansAcc([s.data.titre, s.auteur, nomClasse(s.data.classeId), nomMatiere(s.data.matiereId), s.statut].join(' ')).includes(q));
  body.innerHTML = totauxBureau([['À valider', aValider.length, 'avant le tirage', aValider.length], ['Validés', tous.filter(s => s.statut === 'Validé').length, ''], ['À revoir', tous.filter(s => s.statut === 'À revoir').length, 'chez le professeur'], ['Tirés', tous.filter(s => s.data.tirage).length, '']])
    + (aValider.length ? carteBureau('Sujets à valider', 'Lisez le sujet et le corrigé, validez ou renvoyez avec vos remarques.', tableau(ent, aValider.map(s => ligne(s, true)))) : '')
    + carteBureau('Tous les sujets de l\'école', '', `<div class="rg-barre"><div class="search-box"><svg class="search-ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><input class="search-in" placeholder="Professeur, classe, matière, statut…" value="${esc(sjFiltre)}" onchange="sjFiltre=this.value;pageRegistre('cours')"/></div></div>` + tableau(ent, l.map(s => ligne(s, true)), 'Aucun sujet déposé'), `<button class="btn btn-outline btn-sm" onclick="nouveauSujet()">+ Déposer un sujet</button>`);
};
function actionsSujet(s){
  const id = esc(s.id), mien = s.auteurId === moiId(), modif = ['Brouillon', 'À revoir', 'À valider'].includes(s.statut);
  return actionsR([lienPiece(s.data.fichierSujet, 'Sujet'), lienPiece(s.data.fichierCorrige, 'Corrigé'),
    mien && ['Brouillon', 'À revoir'].includes(s.statut) ? btnR('Envoyer au censeur', `modifierFiche('${id}',rgId('${id}').data,'À valider','Sujet envoyé au censeur')`, 'btn-green') : '',
    roleIs('admin', 'censeur') && s.statut === 'À valider' ? btnR('Valider', `validerSujet('${id}','Validé')`, 'btn-green') + btnR('À revoir', `validerSujet('${id}','À revoir')`) : '',
    mien && modif ? btnR(icon('edit'), `nouveauSujet('${id}')`) + btnR('×', `retirerFiche('${id}','Sujet retiré')`, 'btn-danger') : '']);
}
function nouveauSujet(ficheId = ''){
  const f = ficheId ? rgId(ficheId) : null;
  ouvrirFormulaire(f ? 'Modifier le sujet' : 'Nouveau sujet', [['titre', 'Titre', 'text', { req: true, max: 150, full: true, ph: 'Ex. Composition du 2e trimestre — Équations' }], ['sorte', 'Type d\'épreuve', 'select', { options: SORTES_SUJET.map(x => [x, x]) }], ['trimestre', 'Trimestre', 'select', { options: optTrimestres() }],
    ['classeId', 'Classe', 'select', { options: optClasses(), req: true }], ['matiereId', 'Matière', 'select', { options: optMatieres(), req: true }], ['datePrevue', 'Date de l\'épreuve', 'date', {}], ['duree', 'Durée', 'text', { max: 30, ph: 'Ex. 2 h' }],
    ['copies', 'Copies à tirer', 'number', { min: 0 }], ['fichierSujet', 'Sujet (fichier)', 'fichier', {}], ['fichierCorrige', 'Corrigé et barème (fichier)', 'fichier', {}], ['consignes', 'Consignes pour le tirage ou la surveillance', 'textarea', { rows: 2 }],
    ...(f ? [] : [['soumettre', 'Envoyer tout de suite au censeur pour validation', 'check', { def: true }]])],
    f?.data || { trimestre: typeof trimestreCourant === 'function' ? trimestreCourant() : 'T1', sorte: 'Devoir surveillé' },
    async x => {
      if (!x.fichierSujet) throw new Error('Joignez le fichier du sujet');
      if (x.copies === '') x.copies = effectif(x.classeId);
      const soumettre = x.soumettre; delete x.soumettre;
      return !!(f ? await modifierFiche(f.id, x, null, 'Sujet modifié') : await creerFiche('sujet', x, { statut: soumettre ? 'À valider' : 'Brouillon', message: soumettre ? 'Sujet envoyé au censeur' : 'Sujet enregistré en brouillon' }));
    });
}
function validerSujet(id, statut){
  if (statut === 'Validé') return confirmDo('Valider ce sujet ? Le secrétariat pourra faire le tirage.', () => gesteFiche(id, 'valider', { statut, commentaire: '' }, 'Sujet validé : il part au tirage'), { irreversible: false, label: 'Valider' });
  ouvrirFormulaire('Renvoyer le sujet au professeur', [['commentaire', 'Ce qu\'il faut revoir', 'textarea', { req: true, rows: 3 }]], {}, x => gesteFiche(id, 'valider', { statut, commentaire: x.commentaire }, 'Sujet renvoyé avec vos remarques').then(Boolean), { bouton: 'Renvoyer' });
}

/* ════════ PROFESSEURS : PROGRESSION DU PROGRAMME ════════ */
const progressionDe = (classeId, matiereId, profId = moiId()) => rg('progression').find(p => p.data.classeId === classeId && p.data.matiereId === matiereId && (!profId || p.auteurId === profId));
function etatProgression(p){
  const l = p?.data.chapitres || [], n = l.length, faits = l.filter(c => c.fait).length, attendus = l.filter(c => c.prevu && c.prevu <= today()).length;
  const pf = n ? Math.round(faits / n * 100) : 0, pa = n ? Math.round(attendus / n * 100) : 0;
  return { n, faits, attendus, pf, pa, etat: !n ? ['Non commencée', 'b-gray'] : pf + 15 <= pa ? ['En retard', 'b-red'] : pf > pa + 10 ? ['En avance', 'b-blue'] : ['À jour', 'b-green'] };
}
const barreProg = e => `<div class="rg-prog" title="${e.pf} % fait, ${e.pa} % attendu à ce jour"><div class="rg-prog-f" style="width:${e.pf}%"></div><div class="rg-prog-a" style="left:${e.pa}%"></div></div>`;
RENDUS_REG.progression = body => {
  if (roleIs('professeur')){
    const paires = mesAffectations().filter(a => classeById(a.classeId)).sort((a, b) => nomClasse(a.classeId).localeCompare(nomClasse(b.classeId), 'fr'));
    body.innerHTML = `<div class="alert-box ab-blue" style="margin-bottom:12px"><span>ℹ</span><span>Listez les chapitres du programme avec la date où ils devraient être finis, puis cochez au fil des cours. Le censeur suit l'avancement sans vous le demander.</span></div>`
      + (paires.map(a => { const p = progressionDe(a.classeId, a.matiereId), e = etatProgression(p), titre = `${esc(nomMatiere(a.matiereId))} — ${esc(nomClasse(a.classeId))}`;
        if (!p) return carteBureau(titre, 'Pas encore de progression.', '', btnR('Commencer', `creerFiche('progression',{classeId:'${esc(a.classeId)}',matiereId:'${esc(a.matiereId)}',chapitres:[]},{message:'Progression créée : ajoutez vos chapitres'})`, 'btn-green'));
        return carteBureau(titre, `${e.faits} / ${e.n} chapitre(s) faits · ${e.pa} % attendu à ce jour <span class="badge ${e.etat[1]}">${e.etat[0]}</span>`, barreProg(e) + `<div class="rg-chap">${(p.data.chapitres || []).map((c, i) => `<label class="tk-perso${c.fait ? ' fait' : ''}${!c.fait && c.prevu && c.prevu < today() ? ' retard' : ''}"><input type="checkbox"${c.fait ? ' checked' : ''} onchange="cocherChapitre('${esc(p.id)}',${i},this.checked)"/><span>${esc(c.titre)}</span><em>${c.fait ? 'fait le ' + esc(fmtDate(c.faitLe || '')) : c.prevu ? 'avant le ' + esc(fmtDate(c.prevu)) : ''}</em><button type="button" class="tk-x" aria-label="Retirer" onclick="event.preventDefault();retirerChapitre('${esc(p.id)}',${i})">×</button></label>`).join('') || '<div class="sec-empty">Aucun chapitre : ajoutez-les ci-dessous.</div>'}</div>`
          + `<div class="tk-ajout"><input class="fi" id="ch-t-${esc(p.id)}" placeholder="Nouveau chapitre" maxlength="150" onkeydown="if(event.key==='Enter')ajouterChapitre('${esc(p.id)}')"/><input class="fi" type="date" id="ch-d-${esc(p.id)}" title="À finir avant le" aria-label="À finir avant le"/><button class="btn btn-green btn-sm" onclick="ajouterChapitre('${esc(p.id)}')">Ajouter</button></div>`,
          btnR('Coller une liste', `collerChapitres('${esc(p.id)}')`)); }).join('') || '<div class="sec-empty">Aucune matière ne vous est attribuée.</div>');
    return;
  }
  const lignes = [];
  classesAvecEleves().forEach(c => SC.matieresClasse(db, c).forEach(m => {
    const a = SC.profDe(db, c.id, m.matiereId), p = progressionDe(c.id, m.matiereId, ''), e = etatProgression(p);
    lignes.push({ c, m, a, p, e });
  }));
  const ret = lignes.filter(x => x.e.etat[0] === 'En retard'), sans = lignes.filter(x => !x.p || !x.e.n);
  body.innerHTML = totauxBureau([['Suivies', lignes.length - sans.length, 'sur ' + lignes.length + ' matières de classe'], ['En retard', ret.length, '15 points ou plus de retard', ret.length], ['Sans progression', sans.length, 'le professeur n\'a rien saisi']])
    + carteBureau('Avancement du programme', 'Barre verte : chapitres faits. Trait : ce qui devrait être fait à ce jour.', tableau(['Classe', 'Matière', 'Professeur', 'Avancement', 'État', ''], lignes.sort((x, y) => (x.e.etat[0] === 'En retard' ? 0 : 1) - (y.e.etat[0] === 'En retard' ? 0 : 1) || nomClasse(x.c.id).localeCompare(nomClasse(y.c.id), 'fr')).map(x => `<tr><td>${esc(x.c.nom)}</td><td>${esc(x.m.matiere.nom)}</td><td>${esc(x.a?.profNom || '—')}</td><td style="min-width:160px">${x.e.n ? barreProg(x.e) + `<div class="sec-sub">${x.e.faits}/${x.e.n} faits · ${x.e.pa} % attendu</div>` : '—'}</td><td><span class="badge ${x.e.etat[1]}">${x.e.etat[0]}</span></td><td>${x.p ? btnR('Détail', `detailProgression('${esc(x.p.id)}')`) : ''}</td></tr>`)));
};
function majChapitres(id, fn, message){ const p = rgId(id); const ch = (p.data.chapitres || []).map(c => ({ ...c })); fn(ch); return modifierFiche(id, { ...p.data, chapitres: ch }, null, message); }
const cocherChapitre = (id, i, fait) => majChapitres(id, ch => { ch[i].fait = fait; ch[i].faitLe = fait ? today() : ''; });
const retirerChapitre = (id, i) => majChapitres(id, ch => ch.splice(i, 1));
function ajouterChapitre(id){ const t = (gv('ch-t-' + id) || '').trim(); if (!t) return; majChapitres(id, ch => ch.push({ titre: t.slice(0, 150), prevu: gv('ch-d-' + id) || '', fait: false })); }
function collerChapitres(id){
  ouvrirFormulaire('Coller la liste des chapitres', [['liste', 'Un chapitre par ligne. Ajoutez la date après un point-virgule si vous voulez : « Les fractions ; 15/11/2026 »', 'textarea', { rows: 10, req: true }]], {}, x => {
    const conv = s => { const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : /^\d{4}-\d{2}-\d{2}$/.test((s || '').trim()) ? s.trim() : ''; };
    const l = x.liste.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(s => { const [t, d] = s.split(';'); return { titre: t.replace(/^[-•*\d.)\s]+/, '').trim().slice(0, 150), prevu: conv(d), fait: false }; }).filter(c => c.titre);
    return majChapitres(id, ch => ch.push(...l), l.length + ' chapitre(s) ajouté(s)').then(Boolean);
  });
}
function detailProgression(id){
  const p = rgId(id), e = etatProgression(p);
  fenetreReg(`${nomMatiere(p.data.matiereId)} — ${nomClasse(p.data.classeId)}`, `<div class="sec-sub" style="margin-bottom:8px">${esc(p.auteur)} · ${e.faits}/${e.n} chapitres faits · ${e.pa} % attendu</div>${barreProg(e)}${(p.data.chapitres || []).map(c => `<div class="ca-row"><div>${c.fait ? '✓' : '○'} <strong>${esc(c.titre)}</strong></div><div class="ca-r sec-sub">${c.fait ? 'fait le ' + esc(fmtDate(c.faitLe || '')) : c.prevu ? `<span${c.prevu < today() ? ' class="red"' : ''}>prévu avant le ${esc(fmtDate(c.prevu))}</span>` : ''}</div></div>`).join('') || '<div class="sec-empty">Aucun chapitre</div>'}`);
}

/* ════════ PROFESSEURS : FICHES DE PRÉPARATION ════════ */
RENDUS_REG.preparations = body => {
  const prof = roleIs('professeur'), tous = rg('preparation').sort((a, b) => (b.data.date || '').localeCompare(a.data.date || ''));
  const l = prof ? tous.filter(p => p.auteurId === moiId()) : tous, soumises = tous.filter(p => p.statut === 'Soumise');
  const ent = ['Date', 'Leçon', 'Classe', prof ? 'Matière' : 'Professeur', 'Statut', ''];
  const ligne = p => `<tr><td>${esc(fmtDate(p.data.date || ''))}</td><td><strong>${esc(p.data.lecon || '')}</strong>${p.data.visa?.commentaire ? `<div class="sec-sub rg-avis">« ${esc(p.data.visa.commentaire)} » — ${esc(p.data.visa.par)}</div>` : ''}</td><td>${esc(nomClasse(p.data.classeId))}</td><td>${esc(prof ? nomMatiere(p.data.matiereId) : p.auteur)}</td><td>${badgeRegistre(p.statut)}</td><td>${actionsR([btnR(icon('printer'), `imprimerPreparation('${esc(p.id)}')`), p.auteurId === moiId() && p.statut === 'Brouillon' ? btnR('Soumettre', `modifierFiche('${esc(p.id)}',rgId('${esc(p.id)}').data,'Soumise','Fiche soumise au censeur')`, 'btn-green') : '', roleIs('admin', 'censeur') && p.statut === 'Soumise' ? btnR('Viser', `viserPreparation('${esc(p.id)}','Visée')`, 'btn-green') + btnR('Renvoyer', `viserPreparation('${esc(p.id)}','Brouillon')`) : '', p.auteurId === moiId() && p.statut !== 'Visée' ? btnR(icon('edit'), `nouvellePreparation('${esc(p.id)}')`) + btnR('×', `retirerFiche('${esc(p.id)}')`, 'btn-danger') : ''])}</td></tr>`;
  body.innerHTML = totauxBureau(prof ? [['Mes fiches', l.length, ''], ['Visées', l.filter(p => p.statut === 'Visée').length, 'par le censeur'], ['À reprendre', l.filter(p => p.statut === 'Brouillon' && p.data.visa).length, 'remarques du censeur', l.filter(p => p.statut === 'Brouillon' && p.data.visa).length]] : [['À viser', soumises.length, '', soumises.length], ['Visées', tous.filter(p => p.statut === 'Visée').length, ''], ['Fiches déposées', tous.length, '']])
    + (!prof && soumises.length ? carteBureau('Fiches à viser', '', tableau(ent, soumises.map(ligne))) : '')
    + carteBureau(prof ? 'Mes fiches de préparation' : 'Toutes les fiches', prof ? 'Fini le cahier de préparation : la fiche se remplit ici, le censeur la vise, elle s\'imprime pour l\'inspection.' : '', tableau(ent, (prof ? l : tous).slice(0, 200).map(ligne), 'Aucune fiche'), prof || roleIs('censeur') ? `<button class="btn btn-green btn-sm" onclick="nouvellePreparation()">+ Nouvelle fiche</button>` : '');
};
function nouvellePreparation(ficheId = ''){
  const f = ficheId ? rgId(ficheId) : null;
  ouvrirFormulaire(f ? 'Modifier la fiche' : 'Fiche de préparation', [['date', 'Date du cours', 'date', { req: true, def: today() }], ['duree', 'Durée', 'text', { max: 20, ph: 'Ex. 55 min' }], ['classeId', 'Classe', 'select', { options: optClasses(), req: true }], ['matiereId', 'Matière', 'select', { options: optMatieres(), req: true }],
    ['lecon', 'Titre de la leçon', 'text', { req: true, max: 150, full: true }], ['objectifs', 'Objectifs (l\'élève sera capable de…)', 'textarea', { rows: 3 }], ['prerequis', 'Prérequis', 'textarea', { rows: 2 }], ['materiel', 'Matériel didactique', 'text', { max: 200, full: true }],
    ['deroulement', 'Déroulement (étapes, durée, activités du maître et des élèves)', 'textarea', { rows: 7 }], ['evaluation', 'Évaluation', 'textarea', { rows: 2 }], ['devoirs', 'Exercices / devoirs donnés', 'textarea', { rows: 2 }],
    ...(f ? [] : [['soumettre', 'Soumettre au censeur pour visa', 'check']])], f?.data || {}, async x => { const s = x.soumettre; delete x.soumettre; return !!(f ? await modifierFiche(f.id, x, null, 'Fiche modifiée') : await creerFiche('preparation', x, { statut: s ? 'Soumise' : 'Brouillon', message: s ? 'Fiche soumise au censeur' : 'Fiche enregistrée' })); }, { large: true });
}
function viserPreparation(id, statut){
  ouvrirFormulaire(statut === 'Visée' ? 'Viser la fiche' : 'Renvoyer la fiche', [['commentaire', statut === 'Visée' ? 'Observation (facultatif)' : 'Ce qu\'il faut reprendre', 'textarea', { rows: 3, req: statut !== 'Visée' }]], {}, x => gesteFiche(id, 'valider', { statut, commentaire: x.commentaire }, statut === 'Visée' ? 'Fiche visée' : 'Fiche renvoyée au professeur').then(Boolean), { bouton: statut === 'Visée' ? 'Viser' : 'Renvoyer' });
}
function imprimerPreparation(id){
  const p = rgId(id), x = p.data, bloc = (t, v) => v ? `<h3>${t}</h3><p style="white-space:pre-line;margin:0">${esc(v)}</p>` : '';
  imprimer('Fiche de préparation — ' + x.lecon, `<h2 class="doc-title">FICHE DE PRÉPARATION</h2><table><tbody><tr><td><strong>Professeur</strong> : ${esc(p.auteur)}</td><td><strong>Classe</strong> : ${esc(nomClasse(x.classeId))}</td><td><strong>Matière</strong> : ${esc(nomMatiere(x.matiereId))}</td></tr><tr><td><strong>Date</strong> : ${esc(fmtDate(x.date))}</td><td><strong>Durée</strong> : ${esc(x.duree || '')}</td><td><strong>Leçon</strong> : ${esc(x.lecon)}</td></tr></tbody></table>${bloc('Objectifs', x.objectifs)}${bloc('Prérequis', x.prerequis)}${bloc('Matériel didactique', x.materiel)}${bloc('Déroulement', x.deroulement)}${bloc('Évaluation', x.evaluation)}${bloc('Exercices / devoirs', x.devoirs)}<div class="sign"><div>Le professeur</div><div>Visa du censeur${x.visa ? `<br><strong>${esc(x.visa.par)}</strong> le ${esc(quand(x.visa.le))}${x.visa.commentaire ? '<br>' + esc(x.visa.commentaire) : ''}` : ''}</div></div>`);
}

/* ════════ CENSEUR, DIRECTION : VISITES DE CLASSE ════════ */
const CRITERES_VISITE = [['c_prep', 'Préparation de la leçon'], ['c_contenu', 'Maîtrise du contenu'], ['c_methode', 'Méthode et démarche'], ['c_classe', 'Gestion de la classe'], ['c_eleves', 'Participation des élèves'], ['c_tableau', 'Tenue du tableau'], ['c_eval', 'Évaluation des acquis'], ['c_docs', 'Documents (cahier de textes, notes)']];
const NIVEAUX_VISITE = [['', '—'], ['1', '1 · Insuffisant'], ['2', '2 · Passable'], ['3', '3 · Bien'], ['4', '4 · Très bien']];
const moyenneVisite = x => { const n = CRITERES_VISITE.map(([k]) => Number(x[k])).filter(v => v > 0); return n.length ? Math.round(n.reduce((s, v) => s + v, 0) / n.length * 10) / 10 : null; };
RENDUS_REG.visitesClasse = body => {
  const prof = roleIs('professeur'), l = rg('visite_classe').filter(v => !prof || v.data.profId === moiId()).sort((a, b) => (b.data.date || '').localeCompare(a.data.date || ''));
  const ligne = v => { const m = moyenneVisite(v.data); return `<tr class="rg-clic" onclick="voirVisiteClasse('${esc(v.id)}')"><td>${esc(fmtDate(v.data.date || ''))}</td>${prof ? '' : `<td><strong>${esc(v.data.profNom || '')}</strong></td>`}<td>${esc(nomClasse(v.data.classeId))}</td><td>${esc(nomMatiere(v.data.matiereId))}<div class="sec-sub">${esc(v.data.lecon || '')}</div></td><td>${m ? `<strong>${String(m).replace('.', ',')}</strong> / 4` : '—'}</td><td>${badgeRegistre(v.statut)}${v.data.vuLe ? `<div class="sec-sub">Lu le ${esc(quand(v.data.vuLe))}</div>` : v.statut === 'Transmise' ? '<div class="sec-sub">Pas encore lu</div>' : ''}</td></tr>`; };
  body.innerHTML = (prof ? '' : totauxBureau([['Visites cette année', l.length, ''], ['Professeurs visités', new Set(l.map(v => v.data.profId)).size, ''], ['Brouillons', l.filter(v => v.statut === 'Brouillon').length, 'pas encore transmis']]))
    + carteBureau(prof ? 'Mes visites de classe' : 'Visites de classe', prof ? 'Les observations du censeur ou de la direction après une visite de votre cours.' : 'La grille remplace le carnet d\'inspection : le professeur lit l\'observation et en accuse réception.', tableau(['Date', ...(prof ? [] : ['Professeur']), 'Classe', 'Matière', 'Note', 'Statut'], l.map(ligne), 'Aucune visite'), prof ? '' : `<button class="btn btn-green btn-sm" onclick="nouvelleVisiteClasse()">+ Nouvelle visite</button>`);
};
async function nouvelleVisiteClasse(ficheId = ''){
  await equipeEcole(); const f = ficheId ? rgId(ficheId) : null;
  ouvrirFormulaire(f ? 'Modifier la visite' : 'Visite de classe', [['profId', 'Professeur visité', 'select', { options: optEquipe(['professeur', 'censeur']), req: true }], ['date', 'Date', 'date', { req: true, def: today() }], ['classeId', 'Classe', 'select', { options: optClasses(), req: true }], ['matiereId', 'Matière', 'select', { options: optMatieres(), req: true }], ['lecon', 'Leçon observée', 'text', { max: 150, full: true }],
    ['info', '<strong>Grille d\'observation</strong> — de 1 (insuffisant) à 4 (très bien)', 'info'], ...CRITERES_VISITE.map(([k, l]) => [k, l, 'select', { options: NIVEAUX_VISITE }]),
    ['forts', 'Points forts', 'textarea', { rows: 2 }], ['ameliorer', 'Points à améliorer', 'textarea', { rows: 2 }], ['recommandations', 'Recommandations', 'textarea', { rows: 2 }], ['transmettre', 'Transmettre au professeur maintenant', 'check', { def: true }]],
    f?.data || {}, async x => { const t = x.transmettre; delete x.transmettre; delete x.info; const data = { ...x, profNom: nomPersonne(x.profId) }; return !!(f ? await modifierFiche(f.id, data, t ? 'Transmise' : null, 'Visite enregistrée') : await creerFiche('visite_classe', data, { statut: t ? 'Transmise' : 'Brouillon', message: t ? 'Visite transmise au professeur' : 'Visite enregistrée en brouillon' })); }, { large: true });
}
function voirVisiteClasse(id){
  const v = rgId(id), x = v.data, prof = x.profId === moiId();
  if (prof && !x.vuLe) gesteFiche(id, 'lu', {}, '');
  const bloc = (t, s) => s ? `<h4 style="margin:12px 0 4px">${t}</h4><p style="white-space:pre-line;margin:0">${esc(s)}</p>` : '';
  fenetreReg(`Visite du ${fmtDate(x.date)} — ${x.profNom}`, `<div class="sec-sub">${esc(nomClasse(x.classeId))} · ${esc(nomMatiere(x.matiereId))}${x.lecon ? ' · ' + esc(x.lecon) : ''} · par ${esc(v.auteur)}</div><table class="rg-grille"><tbody>${CRITERES_VISITE.map(([k, l]) => `<tr><td>${esc(l)}</td><td><strong>${esc(NIVEAUX_VISITE.find(n => n[0] === String(x[k] || ''))?.[1] || '—')}</strong></td></tr>`).join('')}<tr class="tot"><td>Moyenne</td><td><strong>${esc(String(moyenneVisite(x) ?? '—').replace('.', ','))} / 4</strong></td></tr></tbody></table>${bloc('Points forts', x.forts)}${bloc('Points à améliorer', x.ameliorer)}${bloc('Recommandations', x.recommandations)}`,
    `<button class="btn btn-outline" onclick="closeM('m-reg')">Fermer</button><button class="btn btn-outline" onclick="imprimerVisiteClasse('${esc(id)}')">${icon('printer')} Imprimer</button>${v.auteurId === moiId() && v.statut === 'Brouillon' ? `<button class="btn btn-outline" onclick="nouvelleVisiteClasse('${esc(id)}')">${icon('edit')} Modifier</button>` : ''}`);
}
function imprimerVisiteClasse(id){
  const v = rgId(id), x = v.data;
  imprimer('Visite de classe — ' + x.profNom, `<h2 class="doc-title">RAPPORT DE VISITE DE CLASSE</h2><table><tbody><tr><td><strong>Professeur</strong> : ${esc(x.profNom)}</td><td><strong>Date</strong> : ${esc(fmtDate(x.date))}</td></tr><tr><td><strong>Classe</strong> : ${esc(nomClasse(x.classeId))}</td><td><strong>Matière</strong> : ${esc(nomMatiere(x.matiereId))}</td></tr><tr><td colspan="2"><strong>Leçon</strong> : ${esc(x.lecon || '')}</td></tr></tbody></table><h3>Grille d'observation</h3><table><tbody>${CRITERES_VISITE.map(([k, l]) => `<tr><td>${esc(l)}</td><td>${esc(NIVEAUX_VISITE.find(n => n[0] === String(x[k] || ''))?.[1] || '—')}</td></tr>`).join('')}</tbody></table>${['forts', 'ameliorer', 'recommandations'].map((k, i) => x[k] ? `<h3>${['Points forts', 'Points à améliorer', 'Recommandations'][i]}</h3><p style="white-space:pre-line">${esc(x[k])}</p>` : '').join('')}<div class="sign"><div>Le professeur${x.vuLe ? '<br>Lu le ' + esc(quand(x.vuLe)) : ''}</div><div>${esc(v.auteur)}</div></div>`);
}

/* ════════ DIRECTION : PARAPHEUR ════════ */
const SORTES_DEMANDE = { permission: 'Permission d\'absence', photocopies: 'Photocopies', materiel: 'Matériel / fournitures', autre: 'Autre demande' };
const detailDemande = d => { const x = d.data; return d.data.sorte === 'permission' ? `Du ${fmtDate(x.du)} au ${fmtDate(x.au || x.du)}${x.heures ? ' (' + x.heures + ')' : ''} — ${x.motif || ''}` : x.sorte === 'photocopies' ? `${x.nombre || '?'} copie(s)${x.classeId ? ' pour ' + nomClasse(x.classeId) : ''}${x.pourLe ? ', pour le ' + fmtDate(x.pourLe) : ''}${x.precisions ? ' — ' + x.precisions : ''}` : x.sorte === 'materiel' ? `${x.quantite || ''} ${x.objet || ''}${x.precisions ? ' — ' + x.precisions : ''}` : `${x.objet || ''}${x.precisions ? ' — ' + x.precisions : ''}`; };
function ligneDemande(d){
  const id = esc(d.id), x = d.data, peutDecider = d.statut === 'En attente' && (isDir() || (roleIs('secretaire') && ['photocopies', 'materiel'].includes(x.sorte)));
  return `<tr><td><strong>${esc(SORTES_DEMANDE[x.sorte] || x.sorte)}</strong><div class="sec-sub">${esc(d.numero)} · ${esc(quand(d.creeLe))}</div></td><td>${esc(d.auteur)}<div class="sec-sub">${esc(ROLE_LABELS?.[d.auteurRole] || d.auteurRole)}</div></td><td>${esc(detailDemande(d))}${x.fichier ? ' ' + lienPiece(x.fichier, 'Document') : ''}${x.decision?.reponse ? `<div class="sec-sub rg-avis">${esc(x.decision.par)} : ${esc(x.decision.reponse)}</div>` : ''}</td><td>${badgeRegistre(d.statut)}</td><td>${actionsR([
    peutDecider && x.sorte !== 'photocopies' && x.sorte !== 'materiel' ? btnR('Accorder', `deciderDemande('${id}','Accordée')`, 'btn-green') : '',
    peutDecider && ['photocopies', 'materiel'].includes(x.sorte) ? btnR('Fait', `deciderDemande('${id}','Faite')`, 'btn-green') : '',
    peutDecider ? btnR('Refuser', `deciderDemande('${id}','Refusée')`) : '',
    d.auteurId === moiId() && d.statut === 'En attente' ? btnR('×', `retirerFiche('${id}','Demande retirée')`, 'btn-danger') : '',
    roleIs('admin', 'censeur') && x.sorte === 'permission' && d.statut === 'Accordée' && (x.au || x.du) >= today() && d.auteurRole === 'professeur' ? btnR('Remplacement', `nav('bureau');switchBureau('censeur')`) : ''])}</td></tr>`;
}
function deciderDemande(id, statut){
  const d = rgId(id);
  ouvrirFormulaire(`${statut === 'Refusée' ? 'Refuser' : statut === 'Faite' ? 'Demande faite' : 'Accorder'} : ${SORTES_DEMANDE[d.data.sorte]} — ${d.auteur}`, [['reponse', statut === 'Refusée' ? 'Motif du refus' : 'Message (facultatif)', 'textarea', { rows: 2, req: statut === 'Refusée' }]], {}, x => gesteFiche(id, 'decider', { statut, reponse: x.reponse }, 'Réponse envoyée à ' + d.auteur).then(Boolean), { bouton: 'Confirmer', intro: d.data.sorte === 'permission' && statut === 'Accordée' && d.auteurRole === 'professeur' ? 'Le censeur verra l\'absence accordée dans ses tâches pour organiser le remplacement.' : '' });
}
RENDUS_REG.parapheur = body => {
  const docs = rg('document').filter(d => d.statut === 'À signer'), dem = rg('demande').filter(d => d.statut === 'En attente' && !['photocopies', 'materiel'].includes(d.data.sorte));
  const cour = rg('courrier').filter(c => c.statut === 'Enregistré' && c.data.sens === 'arrivee'), sujets = rg('sujet').filter(s => s.statut === 'À valider');
  const sig = rg('signature').find(s => s.auteurId === moiId());
  body.innerHTML = totauxBureau([['Documents à signer', docs.length, 'préparés par le secrétariat', docs.length], ['Demandes du personnel', dem.length, 'permissions et autres', dem.length], ['Courrier à orienter', cour.length, 'arrivé, pas encore lu'], ['Sujets à valider', sujets.length, 'chez le censeur']])
    + `<div class="tk-grid"><div>`
    + carteBureau('Documents à signer', 'Relisez l\'aperçu, signez : le secrétariat imprime et remet le document.', docs.map(d => `<div class="ca-row"><div><strong>${esc(d.data.titre)}</strong> — ${esc(d.data.eleveNom)} <span class="sec-sub">${esc(d.data.classe)}</span><div class="sec-sub">${esc(d.numero)} · préparé par ${esc(d.auteur)} le ${esc(quand(d.creeLe))}${d.data.motif ? ' · ' + esc(d.data.motif) : ''}</div></div><div class="ca-r">${btnR('Aperçu', `imprimerDocument('${esc(d.id)}')`)}${btnR('Signer', `signerDocument('${esc(d.id)}')`, 'btn-green')}</div></div>`).join('') || '<div class="sec-empty">Rien à signer ✓</div>', docs.length > 1 ? `<button class="btn btn-green btn-sm" onclick="confirmDo('Signer les ${docs.length} documents ?',signerTout,{irreversible:false,label:'Tout signer'})">Tout signer</button>` : '')
    + carteBureau('Demandes du personnel', 'Permissions d\'absence et demandes adressées à la direction.', dem.length ? tableau(['Demande', 'De', 'Détail', 'Statut', ''], dem.map(ligneDemande)) : '<div class="sec-empty">Aucune demande en attente ✓</div>')
    + carteBureau('Courrier à orienter', 'Lisez, donnez une instruction, transmettez à la bonne personne.', cour.map(c => `<div class="ca-row rg-clic" onclick="voirCourrier('${esc(c.id)}')"><div><strong>${esc(c.data.objet)}</strong><div class="sec-sub">${esc(c.numero)} · de ${esc(c.data.correspondant || '')} · reçu le ${esc(fmtDate(c.data.date))}${c.data.echeance ? ` · réponse avant le ${esc(fmtDate(c.data.echeance))}` : ''}</div></div><div class="ca-r">${lienPiece(c.data.scan, 'Scan')}${btnR('Orienter', `instruireCourrier('${esc(c.id)}')`, 'btn-green')}</div></div>`).join('') || '<div class="sec-empty">Aucun courrier en attente ✓</div>')
    + `</div><div>` + carteBureau('Ma signature', 'Elle s\'imprime sur les documents que vous signez, avec un code de vérification.', `<div class="rg-sig">${sig ? `<img src="${esc(sig.data.image)}" alt="Signature enregistrée"/>` : '<div class="sec-empty">Aucune signature enregistrée : les documents gardent un espace pour signer à la main.</div>'}</div><div class="rg-act" style="margin-top:8px"><button class="btn btn-outline btn-sm" onclick="dessinerSignature()">${icon('edit')} Dessiner</button><label class="btn btn-outline btn-sm">${icon('image')} Importer une image<input type="file" hidden accept=".png,.jpg,.jpeg,.webp" onchange="importerSignature(this)"/></label>${sig ? `<button class="btn btn-outline btn-sm" onclick="retirerFiche('${esc(sig.id)}','Signature retirée')">Retirer</button>` : ''}</div>`)
    + carteBureau('Signés récemment', '', rg('document').filter(d => d.data.signature).sort((a, b) => b.data.signature.le.localeCompare(a.data.signature.le)).slice(0, 8).map(d => `<div class="ca-row"><div><strong>${esc(d.data.titre)}</strong><div class="sec-sub">${esc(d.data.eleveNom)} · ${esc(d.numero)}</div></div><div class="ca-r">${badgeRegistre(d.statut)}</div></div>`).join('') || '<div class="sec-empty">Aucun document signé</div>')
    + `</div></div>`;
};
function dessinerSignature(){
  fenetreReg('Dessiner ma signature', `<p class="sec-sub">Signez avec la souris ou le doigt dans le cadre.</p><canvas id="sig-c" width="560" height="180" class="rg-canvas"></canvas>`, `<button class="btn btn-outline" onclick="closeM('m-reg')">Annuler</button><button class="btn btn-outline" onclick="const c=g('sig-c');c.getContext('2d').clearRect(0,0,c.width,c.height)">Effacer</button><button class="btn btn-green" onclick="garderSignature(g('sig-c'))">Enregistrer</button>`);
  const c = g('sig-c'), ctx = c.getContext('2d'); let trace = false;
  ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b1f6b';
  const pt = ev => { const r = c.getBoundingClientRect(); return [(ev.clientX - r.left) * c.width / r.width, (ev.clientY - r.top) * c.height / r.height]; };
  c.onpointerdown = ev => { trace = true; c.setPointerCapture(ev.pointerId); ctx.beginPath(); ctx.moveTo(...pt(ev)); };
  c.onpointermove = ev => { if (!trace) return; ctx.lineTo(...pt(ev)); ctx.stroke(); };
  c.onpointerup = c.onpointercancel = () => { trace = false; };
}
async function garderSignature(source){
  // Recadrée et réduite : une signature pèse quelques dizaines de Ko.
  const w = Math.min(600, source.width), h = Math.round(source.height * w / source.width), c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(source, 0, 0, w, h);
  const image = c.toDataURL('image/png');
  if (image.length < 2500){ toast('La signature est vide', 'amber'); return; }
  if (await creerFiche('signature', { image }, { message: 'Signature enregistrée' })) closeM('m-reg');
}
function importerSignature(input){
  const f = input.files?.[0]; if (!f) return;
  const r = new FileReader(); r.onload = () => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); garderSignature(c); }; img.src = r.result; }; r.readAsDataURL(f);
}

/* ════════ DIRECTION : DOSSIERS DU PERSONNEL ════════ */
const PIECES_PERSONNEL = [['contrat', 'Contrat de travail'], ['diplome', 'Diplômes'], ['identite', 'Pièce d\'identité'], ['cv', 'CV'], ['casier', 'Casier judiciaire'], ['medical', 'Certificat médical'], ['autre', 'Autre document']];
const piecesPersonnel = id => rg('personnel').filter(p => p.data.employeId === id);
const finContrat = id => piecesPersonnel(id).filter(p => p.data.sorte === 'contrat' && p.data.echeance).map(p => p.data.echeance).sort().pop() || '';
RENDUS_REG.personnel = body => {
  const emp = (db.employes || []).filter(e => e.actif !== false);
  const bientot = emp.filter(e => { const f = finContrat(e.id); return f && f <= EC.addDays(today(), 45); });
  const incomplets = emp.filter(e => PIECES_PERSONNEL.slice(0, 4).some(([k]) => !piecesPersonnel(e.id).some(p => p.data.sorte === k)));
  body.innerHTML = totauxBureau([['Personnel', emp.length, ''], ['Contrats à renouveler', bientot.length, 'dans les 45 jours ou échus', bientot.length], ['Dossiers incomplets', incomplets.length, 'contrat, diplômes, identité ou CV']])
    + carteBureau('Dossiers du personnel', 'Contrats, diplômes et pièces de chaque employé, au même endroit. Kinta prévient avant la fin d\'un contrat.', tableau(['Employé', 'Poste', 'Pièces', 'Fin du contrat', ''], emp.map(e => { const l = piecesPersonnel(e.id), f = finContrat(e.id), req = PIECES_PERSONNEL.slice(0, 4).filter(([k]) => l.some(p => p.data.sorte === k)).length; return `<tr class="rg-clic" onclick="dossierPersonnel('${esc(e.id)}')"><td><strong>${esc((e.prenom || '') + ' ' + (e.nom || ''))}</strong></td><td>${esc(e.poste || '')}</td><td><span class="badge ${req < 4 ? 'b-amber' : 'b-green'}">${req} / 4</span> <span class="sec-sub">${l.length} document(s)</span></td><td>${f ? `<span class="badge ${f < today() ? 'b-red' : f <= EC.addDays(today(), 45) ? 'b-amber' : 'b-gray'}">${esc(fmtDate(f))}</span>` : '—'}</td><td>${btnR('Dossier', `dossierPersonnel('${esc(e.id)}')`)}</td></tr>`; }), 'Ajoutez d\'abord le personnel dans « Personnel »'));
};
function dossierPersonnel(id){
  const e = (db.employes || []).find(x => x.id === id), l = piecesPersonnel(id);
  fenetreReg('Dossier de ' + (e ? (e.prenom || '') + ' ' + (e.nom || '') : ''), `<div class="sec-sub" style="margin-bottom:8px">${esc(e?.poste || '')}${e?.tel ? ' · ' + esc(e.tel) : ''}</div>${PIECES_PERSONNEL.map(([k, lib]) => { const ps = l.filter(p => p.data.sorte === k); return `<div class="ca-row"><div><strong>${esc(lib)}</strong>${ps.map(p => `<div class="sec-sub">${esc(p.data.libelle || lib)}${p.data.echeance ? ' · jusqu\'au ' + esc(fmtDate(p.data.echeance)) : ''} · ajouté le ${esc(quand(p.creeLe))} ${lienPiece(p.data.fichier, 'Voir')} <button class="tk-x" style="display:inline" aria-label="Retirer" onclick="retirerPiecePersonnel('${esc(p.id)}','${esc(id)}')">×</button></div>`).join('') || '<div class="sec-sub">Aucun</div>'}</div><div class="ca-r">${btnR('+ Ajouter', `nouvellePiecePersonnel('${esc(id)}','${k}')`)}</div></div>`; }).join('')}`);
}
function nouvellePiecePersonnel(employeId, sorte){
  ouvrirFormulaire('Ajouter : ' + (PIECES_PERSONNEL.find(p => p[0] === sorte)?.[1] || 'document'), [['libelle', 'Intitulé', 'text', { max: 120, ph: sorte === 'contrat' ? 'Ex. CDD 2026-2027' : sorte === 'diplome' ? 'Ex. Licence de mathématiques' : '' }], ['fichier', 'Fichier (scan ou photo)', 'fichier', {}], ['echeance', sorte === 'contrat' ? 'Fin du contrat' : 'Valable jusqu\'au', 'date', {}], ['note', 'Note', 'text', { max: 200 }]], {},
    async x => { const ok = await creerFiche('personnel', { ...x, employeId, sorte }, { message: 'Document ajouté au dossier' }); if (ok) setTimeout(() => dossierPersonnel(employeId), 50); return !!ok; });
}
function retirerPiecePersonnel(id, employeId){ confirmDo('Retirer ce document du dossier ?', async () => { if (await regAppel('DELETE', '/registres/' + id, undefined, 'Document retiré')) dossierPersonnel(employeId); }); }

/* ════════ DIRECTION : RAPPORT DE L'ÉCOLE (statistiques pour l'administration) ════════ */
let rpTri = '';
function donneesRapport(tri){
  const el = actifs(), classes = classesAvecEleves(), parNiveau = new Map();
  for (const c of classes){
    const n = EC.niveau(c.niveau), cle = n?.nom || c.niveau, x = parNiveau.get(cle) || { niveau: cle, cycle: n?.cycle || '', classes: 0, g: 0, f: 0, nouveaux: 0, moyennes: [], examen: n?.examen ? (typeof examenDe === 'function' ? examenDe(c) : n.examen) : '' };
    const e = el.filter(x => x.classeId === c.id); x.classes++; x.g += e.filter(v => v.sexe !== 'F').length; x.f += e.filter(v => v.sexe === 'F').length; x.nouveaux += e.filter(v => v.nouveau).length;
    try { const r = SC.resultatsClasse(db, c, tri); if (!r.maternelle) x.moyennes.push(...r.eleves.map(v => v.moyenne).filter(m => m !== null)); } catch (_) {}
    parNiveau.set(cle, x);
  }
  const ages = new Map(); el.forEach(e => { const a = e.dateNaissance ? Number(today().slice(0, 4)) - Number(e.dateNaissance.slice(0, 4)) : null; const k = a === null ? 'Non renseigné' : a + ' ans'; ages.set(k, (ages.get(k) || 0) + 1); });
  const abs = (db.absences || []).filter(a => a.date >= annee().debut), emp = (db.employes || []).filter(e => e.actif !== false), postes = new Map(); emp.forEach(e => postes.set(e.poste || 'Non précisé', (postes.get(e.poste || 'Non précisé') || 0) + 1));
  return { el, niveaux: [...parNiveau.values()], ages: [...ages].sort((a, b) => parseInt(a[0]) - parseInt(b[0])), abs, emp, postes: [...postes] };
}
function rapportHTML(tri){
  const d = donneesRapport(tri), tot = k => d.niveaux.reduce((s, x) => s + x[k], 0), taux = l => l.length ? Math.round(l.filter(m => m >= 10).length / l.length * 100) + ' %' : '—';
  const moy = l => l.length ? fmtNote(Math.round(l.reduce((s, v) => s + v, 0) / l.length * 100) / 100) : '—';
  return `<h3>1. Effectifs par niveau</h3><table><thead><tr><th>Niveau</th><th>Cycle</th><th class="c">Classes</th><th class="c">Garçons</th><th class="c">Filles</th><th class="c">Total</th><th class="c">Nouveaux</th></tr></thead><tbody>${d.niveaux.map(x => `<tr><td>${esc(x.niveau)}</td><td>${esc(x.cycle)}</td><td class="c">${x.classes}</td><td class="c">${x.g}</td><td class="c">${x.f}</td><td class="c"><strong>${x.g + x.f}</strong></td><td class="c">${x.nouveaux}</td></tr>`).join('')}<tr class="tot"><td colspan="2">Total</td><td class="c">${tot('classes')}</td><td class="c">${tot('g')}</td><td class="c">${tot('f')}</td><td class="c">${tot('g') + tot('f')}</td><td class="c">${tot('nouveaux')}</td></tr></tbody></table>
  <h3>2. Résultats — ${esc(TRI_LABEL[tri] || tri)}</h3><table><thead><tr><th>Niveau</th><th class="c">Élèves classés</th><th class="c">Moyenne du niveau</th><th class="c">Moyenne ≥ 10</th><th>Examen</th></tr></thead><tbody>${d.niveaux.filter(x => !/mater/i.test(x.cycle)).map(x => `<tr><td>${esc(x.niveau)}</td><td class="c">${x.moyennes.length}</td><td class="c">${moy(x.moyennes)}</td><td class="c"><strong>${taux(x.moyennes)}</strong></td><td>${esc(x.examen ? x.examen + ' (' + (x.g + x.f) + ' candidats)' : '')}</td></tr>`).join('')}<tr class="tot"><td>Établissement</td><td class="c">${d.niveaux.reduce((s, x) => s + x.moyennes.length, 0)}</td><td class="c">${moy(d.niveaux.flatMap(x => x.moyennes))}</td><td class="c">${taux(d.niveaux.flatMap(x => x.moyennes))}</td><td></td></tr></tbody></table>
  <h3>3. Âges des élèves</h3><table><tbody><tr>${d.ages.map(([a, n]) => `<td class="c">${esc(a)}<br><strong>${n}</strong></td>`).join('')}</tr></tbody></table>
  <h3>4. Assiduité depuis la rentrée</h3><table><tbody><tr><td>Absences enregistrées</td><td class="c"><strong>${d.abs.filter(a => a.type === 'absence').length}</strong></td><td>dont justifiées</td><td class="c">${d.abs.filter(a => a.type === 'absence' && a.justifie).length}</td><td>Retards</td><td class="c">${d.abs.filter(a => a.type === 'retard').length}</td></tr></tbody></table>
  <h3>5. Personnel</h3><table><thead><tr><th>Poste</th><th class="c">Effectif</th></tr></thead><tbody>${d.postes.map(([p, n]) => `<tr><td>${esc(p)}</td><td class="c">${n}</td></tr>`).join('') || '<tr><td colspan="2">Personnel non enregistré</td></tr>'}<tr class="tot"><td>Total</td><td class="c">${d.emp.length}</td></tr></tbody></table>`;
}
RENDUS_REG.rapport = body => {
  rpTri = rpTri || (typeof trimestreCourant === 'function' ? trimestreCourant() : 'T1');
  body.innerHTML = carteBureau('Rapport de l\'établissement', 'Effectifs, résultats, âges, assiduité, personnel : calculés à partir des données de l\'école, prêts à imprimer pour l\'inspection ou la direction départementale.', `<div class="rg-barre"><select class="fs" style="width:200px" onchange="rpTri=this.value;pageRegistre('direction')" aria-label="Trimestre">${optTrimestres().map(([v, t]) => `<option value="${v}"${v === rpTri ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div><div class="rg-rapport">${rapportHTML(rpTri)}</div>`, `<button class="btn btn-green btn-sm" onclick="imprimerRapport()">${icon('printer')} Imprimer le rapport</button>`);
};
function imprimerRapport(){ imprimer('Rapport de l\'établissement', '<h2 class="doc-title">RAPPORT DE L\'ÉTABLISSEMENT — ' + esc(TRI_LABEL[rpTri] || rpTri) + '</h2>' + rapportHTML(rpTri)); }

/* ════════ DIRECTION : BUDGET DE L'ANNÉE ════════ */
const CATEGORIES_BUDGET = ['Salaires', 'Loyer', 'Électricité', 'Eau', 'Transport', 'Fournitures scolaires', 'Entretien et réparations', 'Communication', 'Investissement', 'Autres'];
const budgetAnnee = () => rg('budget').find(b => b.data.anneeId === annee().id);
function realiseBudget(){
  const deb = annee().debut || '0000', fin = annee().fin || '9999', par = new Map(), ajoute = (k, v) => par.set(k, (par.get(k) || 0) + (Number(v) || 0));
  (db.depenses || []).filter(d => d.date >= deb && d.date <= fin).forEach(d => ajoute(d.cat || 'Autres', d.montant));
  (db.paies || []).filter(p => p.payeLe && (p.mois + '-01') >= deb.slice(0, 7) + '-01' && p.mois <= fin.slice(0, 7)).forEach(p => ajoute('Salaires', p.brut || p.net));
  const encaisse = (db.paiements || []).filter(p => !p.annule && p.date >= deb && p.date <= fin).reduce((s, p) => s + (Number(p.montant) || 0), 0);
  const attendu = (db.charges || []).reduce((s, c) => s + (Number(c.montant) || 0), 0);
  return { par, encaisse, attendu };
}
RENDUS_REG.budget = body => {
  const b = budgetAnnee(), r = realiseBudget(), lignes = b?.data.lignes || [];
  const prevuTot = lignes.reduce((s, l) => s + (Number(l.prevu) || 0), 0), cats = new Set(lignes.map(l => l.categorie));
  const horsBudget = [...r.par].filter(([k]) => !cats.has(k));
  const ligne = (cat, lib, prevu, reel) => { const p = prevu ? Math.round(reel / prevu * 100) : null; return `<tr><td><strong>${esc(cat)}</strong>${lib ? `<div class="sec-sub">${esc(lib)}</div>` : ''}</td><td class="mono">${prevu ? money(prevu) : '—'}</td><td class="mono">${money(reel)}</td><td class="mono">${prevu ? money(prevu - reel) : '—'}</td><td style="min-width:140px">${p !== null ? `<div class="rg-prog"><div class="rg-prog-f${p > 100 ? ' rouge' : p > 85 ? ' orange' : ''}" style="width:${Math.min(100, p)}%"></div></div><div class="sec-sub">${p} %${p > 100 ? ' · dépassement' : ''}</div>` : '<span class="badge b-amber">Hors budget</span>'}</td></tr>`; };
  const reelPour = cat => r.par.get(cat) || 0, depTot = [...r.par.values()].reduce((s, v) => s + v, 0), recPrev = Number(b?.data.recettes) || r.attendu;
  body.innerHTML = totauxBureau([['Dépenses prévues', money(prevuTot), annee().libelle || annee().id], ['Dépensé', money(depTot), prevuTot ? Math.round(depTot / prevuTot * 100) + ' % du budget' : ''], ['Recettes prévues', money(recPrev), 'frais de scolarité'], ['Encaissé', money(r.encaisse), recPrev ? Math.round(r.encaisse / recPrev * 100) + ' % des recettes prévues' : '', true]])
    + carteBureau('Budget ' + esc(annee().libelle || annee().id), b ? 'Le réalisé vient des dépenses et des salaires payés dans Kinta : rien à recopier.' : 'Aucun budget pour cette année : préparez-le, Kinta compare ensuite chaque mois avec les dépenses réelles.', b ? tableau(['Poste', 'Prévu', 'Réalisé', 'Reste', 'Consommé'], [...lignes.map(l => ligne(l.categorie, l.libelle, Number(l.prevu) || 0, reelPour(l.categorie))), ...horsBudget.map(([k, v]) => ligne(k, '', 0, v))], 'Aucun montant prévu : cliquez sur « Modifier le budget » et indiquez ce que vous prévoyez de dépenser par poste.') : '', `<button class="btn btn-green btn-sm" onclick="editerBudget()">${b ? icon('edit') + ' Modifier le budget' : '+ Préparer le budget'}</button>`);
};
function editerBudget(){
  const b = budgetAnnee(), r = realiseBudget();
  const lignes = b?.data.lignes || CATEGORIES_BUDGET.map(c => ({ categorie: c, libelle: '', prevu: r.par.get(c) ? String(Math.round(r.par.get(c))) : '' }));
  ouvrirFormulaire('Budget ' + (annee().libelle || annee().id), [['recettes', 'Recettes prévues (FCFA)', 'number', { min: 0, aide: 'Par défaut : le total des frais attendus des élèves (' + money(r.attendu) + ').' }],
    ['lignes', 'Dépenses prévues', 'lignes', { colonnes: [['categorie', 'Poste', 'select', CATEGORIES_BUDGET.map(c => [c, c])], ['libelle', 'Précision'], ['prevu', 'Montant prévu', 'number']], ajout: 'Ajouter un poste' }]],
    { recettes: b?.data.recettes || '', lignes }, async x => { const data = { anneeId: annee().id, recettes: x.recettes, lignes: x.lignes.filter(l => l.categorie && Number(l.prevu) > 0).map(l => ({ ...l, prevu: Number(l.prevu) })) }; return !!(b ? await modifierFiche(b.id, data, null, 'Budget enregistré') : await creerFiche('budget', data, { message: 'Budget enregistré' })); }, { large: true });
}

/* ════════ TOUTE L'ÉQUIPE : NOTES DE SERVICE ════════ */
const PUBLICS_NOTE = [['secretaire', 'Secrétariat'], ['censeur', 'Censeur'], ['professeur', 'Professeurs']];
const nonLue = n => n.auteurId !== moiId() && !(n.data.lectures || []).some(l => l.id === moiId());
RENDUS_REG.notes = body => {
  const l = rg('note').sort((a, b) => b.creeLe.localeCompare(a.creeLe)), dir = isDir();
  const concernes = n => (REG_EQUIPE || []).filter(u => u.id !== n.auteurId && (n.data.publics || []).includes(u.role));
  body.innerHTML = (dir ? '' : totauxBureau([['Notes à lire', l.filter(nonLue).length, 'accusé de lecture attendu', l.filter(nonLue).length], ['Notes reçues', l.length, '']]))
    + carteBureau('Notes de service', dir ? 'Diffusées à l\'équipe : chacun confirme qu\'il l\'a lue, vous voyez qui ne l\'a pas encore fait.' : 'Les consignes de la direction. Confirmez la lecture : la direction le voit.', l.map(n => { const c = concernes(n), lus = (n.data.lectures || []).length; return `<div class="ca-row rg-clic${nonLue(n) ? ' rg-nonlu' : ''}" onclick="lireNoteService('${esc(n.id)}')"><div><strong>${esc(n.data.titre)}</strong>${nonLue(n) ? ' <span class="badge b-amber">À lire</span>' : ''}<div class="sec-sub">${esc(n.numero)} · ${esc(quand(n.creeLe))} · ${esc(n.auteur)}${n.data.effet ? ' · à partir du ' + esc(fmtDate(n.data.effet)) : ''}</div></div><div class="ca-r">${dir ? `<span class="badge ${lus >= c.length ? 'b-green' : 'b-amber'}">Lu par ${lus} / ${c.length}</span>` : ''}${lienPiece(n.data.fichier, 'Pièce jointe')}</div></div>`; }).join('') || '<div class="sec-empty">Aucune note de service</div>', dir ? `<button class="btn btn-green btn-sm" onclick="nouvelleNote()">+ Nouvelle note</button>` : '');
};
function nouvelleNote(ficheId = ''){
  const f = ficheId ? rgId(ficheId) : null;
  ouvrirFormulaire(f ? 'Modifier la note ' + f.numero : 'Note de service', [['titre', 'Objet', 'text', { req: true, max: 150, full: true }], ['texte', 'Texte de la note', 'textarea', { rows: 8, req: true }], ['publics', 'Destinataires', 'checks', { options: PUBLICS_NOTE, req: true }], ['effet', 'Applicable à partir du', 'date', {}], ['fichier', 'Pièce jointe', 'fichier', {}]],
    f?.data || { publics: PUBLICS_NOTE.map(p => p[0]), effet: today() }, async x => !!(f ? await modifierFiche(f.id, x, null, 'Note modifiée') : await creerFiche('note', x, { message: 'Note diffusée : chacun la voit dans ses tâches jusqu\'à lecture' })), { large: true });
}
async function lireNoteService(id){
  await equipeEcole(); const n = rgId(id); if (!n) return;
  const lus = n.data.lectures || [], c = (REG_EQUIPE || []).filter(u => u.id !== n.auteurId && (n.data.publics || []).includes(u.role)), pas = c.filter(u => !lus.some(l => l.id === u.id));
  fenetreReg(`${n.numero} · ${n.data.titre}`, `<div class="sec-sub" style="margin-bottom:10px">${esc(n.auteur)} · ${esc(quand(n.creeLe))}${n.data.effet ? ' · applicable à partir du ' + esc(fmtDate(n.data.effet)) : ''}</div><div class="rg-texte">${esc(n.data.texte || '')}</div>${n.data.fichier ? `<p>${lienPiece(n.data.fichier)}</p>` : ''}
    ${isDir() ? `<div class="ec-stats-grid" style="margin-top:12px"><div><div class="sec-subtitle">Lu par (${lus.length})</div>${lus.map(l => `<div class="sec-sub">✓ ${esc(l.nom)} · ${esc(quand(l.le))}</div>`).join('') || '<div class="sec-sub">Personne pour le moment</div>'}</div><div><div class="sec-subtitle">Pas encore lu (${pas.length})</div>${pas.map(u => `<div class="sec-sub">○ ${esc(u.nom || u.login)}</div>`).join('') || '<div class="sec-sub">Tout le monde l\'a lue ✓</div>'}</div></div>` : ''}`,
    `<button class="btn btn-outline" onclick="closeM('m-reg')">Fermer</button><button class="btn btn-outline" onclick="imprimerNote('${esc(id)}')">${icon('printer')} Imprimer</button>${isDir() ? `<button class="btn btn-danger" onclick="closeM('m-reg');retirerFiche('${esc(id)}','Note retirée')">Retirer</button><button class="btn btn-outline" onclick="nouvelleNote('${esc(id)}')">${icon('edit')} Modifier</button>` : ''}${nonLue(n) ? `<button class="btn btn-green" onclick="gesteFiche('${esc(id)}','lu',{},'Lecture confirmée').then(f=>f&&closeM('m-reg'))">J'ai lu et compris</button>` : ''}`, true);
}
function imprimerNote(id){ const n = rgId(id); imprimer('Note de service ' + n.numero, `<h2 class="doc-title">NOTE DE SERVICE N° ${esc(n.numero)}</h2><p><strong>Objet :</strong> ${esc(n.data.titre)}</p><p><strong>Destinataires :</strong> ${esc((n.data.publics || []).map(p => PUBLICS_NOTE.find(x => x[0] === p)?.[1] || p).join(', '))}</p><div style="white-space:pre-line;font-size:13.5px;line-height:1.7;margin-top:14px">${esc(n.data.texte)}</div><p style="text-align:right;margin-top:24px">Fait le ${esc(quand(n.creeLe))}</p><div class="sign"><div style="border:0"></div><div>${esc(n.auteur)}<br>La Direction</div></div>`); }

/* ════════ TOUTE L'ÉQUIPE : RÉUNIONS ET DÉCISIONS ════════ */
const TYPES_REUNION = ['Conseil des enseignants', 'Conseil de direction', 'Conseil de discipline', 'Conseil pédagogique', 'Réunion des parents', 'Assemblée générale', 'Autre'];
RENDUS_REG.pv = body => {
  const l = rg('reunion').sort((a, b) => (b.data.date || '').localeCompare(a.data.date || '')), peut = roleIs('admin', 'censeur');
  const miennes = l.flatMap(r => (r.data.decisions || []).map((d, i) => ({ r, d, i }))).filter(x => x.d.responsableId === moiId() && !x.d.fait);
  body.innerHTML = (miennes.length ? carteBureau('Décisions qui me sont confiées', 'Cochez quand c\'est fait : la direction suit l\'avancement.', miennes.map(({ r, d, i }) => `<label class="tk-perso${d.echeance && d.echeance < today() ? ' retard' : ''}"><input type="checkbox" onchange="gesteFiche('${esc(r.id)}','decision',{index:${i},fait:this.checked},'Décision mise à jour')"/><span>${esc(d.texte)}</span><em>${esc(r.data.titre)}${d.echeance ? ' · avant le ' + esc(fmtDate(d.echeance)) : ''}</em></label>`).join('')) : '')
    + carteBureau('Procès-verbaux de réunion', 'Le compte rendu et les décisions, avec un responsable et une échéance : chacun retrouve ce qui lui revient dans ses tâches.', tableau(['Date', 'Réunion', 'Type', 'Décisions', ''], l.map(r => { const ds = r.data.decisions || [], f = ds.filter(d => d.fait).length; return `<tr class="rg-clic" onclick="voirReunion('${esc(r.id)}')"><td>${esc(fmtDate(r.data.date || ''))}</td><td><strong>${esc(r.data.titre)}</strong><div class="sec-sub">${esc(r.numero)} · ${esc(r.auteur)}</div></td><td>${esc(r.data.sorte || '')}</td><td>${ds.length ? `<span class="badge ${f === ds.length ? 'b-green' : 'b-amber'}">${f} / ${ds.length} faite(s)</span>` : '—'}</td><td>${btnR('Ouvrir', `voirReunion('${esc(r.id)}')`)}</td></tr>`; }), 'Aucun procès-verbal'), peut ? `<button class="btn btn-green btn-sm" onclick="nouvelleReunion()">+ Procès-verbal</button>` : '');
};
async function nouvelleReunion(ficheId = ''){
  await equipeEcole(); const f = ficheId ? rgId(ficheId) : null;
  ouvrirFormulaire(f ? 'Modifier le procès-verbal' : 'Procès-verbal de réunion', [['titre', 'Intitulé', 'text', { req: true, max: 150, full: true, ph: 'Ex. Conseil des enseignants de fin de trimestre' }], ['sorte', 'Type', 'select', { options: TYPES_REUNION.map(t => [t, t]) }], ['date', 'Date', 'date', { req: true, def: today() }], ['heure', 'Heure', 'time', {}], ['lieu', 'Lieu', 'text', { max: 100 }],
    ['participants', 'Participants', 'textarea', { rows: 2 }], ['ordre', 'Ordre du jour', 'textarea', { rows: 3 }], ['compteRendu', 'Compte rendu', 'textarea', { rows: 7 }],
    ['decisions', 'Décisions', 'lignes', { colonnes: [['texte', 'Décision'], ['responsableId', 'Responsable', 'select', optEquipe(PERSONNEL_ECOLE, '— Responsable —')], ['echeance', 'Échéance', 'date']], ajout: 'Ajouter une décision' }]],
    f?.data || {}, async x => {
      const avant = f?.data.decisions || [];
      x.decisions = x.decisions.filter(d => d.texte).map(d => { const old = avant.find(o => o.texte === d.texte && o.responsableId === d.responsableId); return { ...d, responsableNom: nomPersonne(d.responsableId), fait: !!old?.fait, faitLe: old?.faitLe || '' }; });
      return !!(f ? await modifierFiche(f.id, x, null, 'Procès-verbal modifié') : await creerFiche('reunion', x, { message: 'Procès-verbal enregistré : chaque responsable voit sa décision' }));
    }, { large: true });
}
function voirReunion(id){
  const r = rgId(id), x = r.data, peut = r.auteurId === moiId() || isDir();
  const bloc = (t, s) => s ? `<h4 style="margin:12px 0 4px">${t}</h4><div class="rg-texte">${esc(s)}</div>` : '';
  fenetreReg(`${r.numero} · ${x.titre}`, `<div class="sec-sub">${esc(x.sorte || '')} · ${esc(fmtDate(x.date || ''))}${x.heure ? ' à ' + esc(x.heure) : ''}${x.lieu ? ' · ' + esc(x.lieu) : ''}</div>${bloc('Participants', x.participants)}${bloc('Ordre du jour', x.ordre)}${bloc('Compte rendu', x.compteRendu)}${(x.decisions || []).length ? `<h4 style="margin:12px 0 4px">Décisions</h4>${x.decisions.map((d, i) => `<label class="tk-perso${d.fait ? ' fait' : ''}${!d.fait && d.echeance && d.echeance < today() ? ' retard' : ''}"><input type="checkbox"${d.fait ? ' checked' : ''}${peut || d.responsableId === moiId() ? '' : ' disabled'} onchange="gesteFiche('${esc(id)}','decision',{index:${i},fait:this.checked},'Décision mise à jour')"/><span>${esc(d.texte)}</span><em>${esc(d.responsableNom || '')}${d.echeance ? ' · avant le ' + esc(fmtDate(d.echeance)) : ''}${d.fait ? ' · fait le ' + esc(fmtDate(d.faitLe || '')) : ''}</em></label>`).join('')}` : ''}`,
    `<button class="btn btn-outline" onclick="closeM('m-reg')">Fermer</button><button class="btn btn-outline" onclick="imprimerReunion('${esc(id)}')">${icon('printer')} Imprimer</button>${peut ? `<button class="btn btn-danger" onclick="closeM('m-reg');retirerFiche('${esc(id)}','Procès-verbal retiré')">Retirer</button><button class="btn btn-outline" onclick="nouvelleReunion('${esc(id)}')">${icon('edit')} Modifier</button>` : ''}`, true);
}
function imprimerReunion(id){
  const r = rgId(id), x = r.data, bloc = (t, s) => s ? `<h3>${t}</h3><p style="white-space:pre-line">${esc(s)}</p>` : '';
  imprimer('Procès-verbal — ' + x.titre, `<h2 class="doc-title">PROCÈS-VERBAL N° ${esc(r.numero)}</h2><p><strong>${esc(x.titre)}</strong> — ${esc(x.sorte || '')}<br>Le ${esc(fmtDate(x.date || ''))}${x.heure ? ' à ' + esc(x.heure) : ''}${x.lieu ? ', ' + esc(x.lieu) : ''}</p>${bloc('Participants', x.participants)}${bloc('Ordre du jour', x.ordre)}${bloc('Compte rendu', x.compteRendu)}${(x.decisions || []).length ? `<h3>Décisions</h3><table><thead><tr><th>Décision</th><th>Responsable</th><th>Échéance</th><th>État</th></tr></thead><tbody>${x.decisions.map(d => `<tr><td>${esc(d.texte)}</td><td>${esc(d.responsableNom || '')}</td><td>${esc(fmtDate(d.echeance || ''))}</td><td>${d.fait ? 'Fait le ' + esc(fmtDate(d.faitLe || '')) : 'En cours'}</td></tr>`).join('')}</tbody></table>` : ''}<div class="sign"><div>Le/La secrétaire de séance</div><div>Le Président / La Présidente</div></div>`);
}

/* ════════ MON BUREAU : MES DEMANDES ════════ */
if (typeof BUREAU_ONGLETS !== 'undefined'){ BUREAU_ONGLETS.demandes = PERSONNEL_ECOLE; BUREAU_LABELS.demandes = 'Mes demandes'; }
function bureauDemandes(){
  const l = rg('demande').sort((a, b) => b.creeLe.localeCompare(a.creeLe)), mes = l.filter(d => d.auteurId === moiId());
  const secr = roleIs('secretaire') ? l.filter(d => ['photocopies', 'materiel'].includes(d.data.sorte) && d.statut === 'En attente') : [];
  const accordees = roleIs('censeur') ? l.filter(d => d.data.sorte === 'permission' && d.statut === 'Accordée' && (d.data.au || d.data.du) >= today()) : [];
  const ent = ['Demande', 'De', 'Détail', 'Statut', ''];
  g('bx-body').innerHTML = totauxBureau([['En attente', mes.filter(d => d.statut === 'En attente').length, 'mes demandes'], ['Accordées / faites', mes.filter(d => ['Accordée', 'Faite'].includes(d.statut)).length, ''], ['Refusées', mes.filter(d => d.statut === 'Refusée').length, '']])
    + carteBureau('Faire une demande', 'Plus de petits papiers : la demande arrive à la bonne personne, vous voyez la réponse ici.', `<div class="rg-demandes">${optObj(SORTES_DEMANDE).map(([k, t]) => `<button class="rg-tuile" onclick="nouvelleDemande('${k}')"><strong>${esc(t)}</strong><span>${{ permission: 'Absence, retard prévu, rendez-vous personnel → direction', photocopies: 'Sujets, fiches, documents à copier → secrétariat', materiel: 'Craie, marqueurs, cahiers, matériel de labo → secrétariat', autre: 'Toute autre demande → direction' }[k]}</span></button>`).join('')}</div>`)
    + (secr.length ? carteBureau('À traiter par le secrétariat', '', tableau(ent, secr.map(ligneDemande))) : '')
    + (accordees.length ? carteBureau('Absences accordées des professeurs', 'Organisez le remplacement des cours concernés.', tableau(ent, accordees.map(ligneDemande))) : '')
    + (isDir() ? carteBureau('Demandes du personnel', 'Elles sont aussi dans votre parapheur.', tableau(ent, l.filter(d => d.statut === 'En attente').map(ligneDemande), 'Aucune demande en attente')) : '')
    + carteBureau('Mes demandes', '', tableau(ent, mes.map(ligneDemande), 'Aucune demande envoyée'));
}
function nouvelleDemande(sorte){
  ouvrirFormulaire(SORTES_DEMANDE[sorte], [['sorte', '', 'select', { options: optObj(SORTES_DEMANDE), change: 'rfVisibilite()' }],
    ['du', 'Du', 'date', { quand: ['permission'], req: true, def: today() }], ['au', 'Au', 'date', { quand: ['permission'] }], ['heures', 'Heures concernées', 'text', { quand: ['permission'], max: 60, ph: 'Ex. toute la journée, de 10 h à 12 h' }], ['motif', 'Motif', 'textarea', { quand: ['permission'], rows: 2, req: true }],
    ['nombre', 'Nombre de copies', 'number', { quand: ['photocopies'], min: 1, req: true }], ['classeId', 'Pour la classe', 'select', { quand: ['photocopies'], options: optClasses('—') }], ['pourLe', 'Pour le', 'date', { quand: ['photocopies', 'materiel'] }], ['fichier', 'Document à copier', 'fichier', { quand: ['photocopies', 'autre'] }],
    ['objet', 'Objet', 'text', { quand: ['materiel', 'autre'], req: true, max: 150 }], ['quantite', 'Quantité', 'text', { quand: ['materiel'], max: 40 }], ['precisions', 'Précisions', 'textarea', { quand: ['photocopies', 'materiel', 'autre'], rows: 2 }]],
    { sorte }, async x => {
      const s = x.sorte, garder = { permission: ['du', 'au', 'heures', 'motif'], photocopies: ['nombre', 'classeId', 'pourLe', 'fichier', 'precisions'], materiel: ['objet', 'quantite', 'pourLe', 'precisions'], autre: ['objet', 'fichier', 'precisions'] }[s];
      const data = { sorte: s, ...Object.fromEntries(garder.map(k => [k, x[k]])) };
      if (s === 'permission' && data.au && data.au < data.du) throw new Error('La date de fin est avant la date de début');
      return !!(await creerFiche('demande', data, { message: ['photocopies', 'materiel'].includes(s) ? 'Demande envoyée au secrétariat' : 'Demande envoyée à la direction' }));
    }, { bouton: 'Envoyer la demande' });
  g('rf-sorte').closest('.fg').querySelector('label').textContent = 'Type de demande';
}

/* ════════ DOSSIER ADMINISTRATIF DANS LA FICHE DE L'ÉLÈVE ════════ */
const _suiviAvantRegistres = suiviEleveHTML;
suiviEleveHTML = function(e){
  let html = _suiviAvantRegistres(e);
  try {
    if (!roleIs('admin', 'secretaire') || !REG_CHARGE) return html;
    const m = manquantes(e), r = piecesRequises(e).length, docs = rg('document').filter(d => d.eleveId === e.id), sorties = rg('sortie').filter(s => s.eleveId === e.id).slice(0, 5);
    html += `<div class="fe-admin"><div class="fe-admin-h"><strong>Dossier administratif</strong><div class="rg-act">${btnR('Pièces du dossier', `dossierEleve('${esc(e.id)}')`)}${btnR('+ Délivrer un document', `nouveauDocument({eleveId:'${esc(e.id)}'})`, 'btn-green')}${btnR('Sortie', `nouvelleSortie({eleveId:'${esc(e.id)}'})`)}</div></div>
      <div class="sec-sub">${m.length ? `<span class="badge b-amber">${r - m.length} / ${r} pièces</span> Manque : ${esc(m.map(p => p[1]).join(', '))}` : `<span class="badge b-green">Dossier complet</span>`}</div>
      ${docs.length ? `<div class="sec-subtitle">Documents délivrés</div>${docs.map(d => `<div class="ca-row"><div><strong>${esc(d.data.titre)}</strong> <span class="sec-sub">${esc(d.numero)} · ${esc(quand(d.creeLe))}</span></div><div class="ca-r">${badgeRegistre(d.statut)}${btnR(icon('printer'), `imprimerDocument('${esc(d.id)}')`)}</div></div>`).join('')}` : ''}
      ${sorties.length ? `<div class="sec-subtitle">Sorties pendant les cours</div>${sorties.map(s => `<div class="sec-sub">${esc(fmtDate(s.data.date))} à ${esc(s.data.heure)} — ${esc(s.data.motif)}, avec ${esc(s.data.recupere)}</div>`).join('')}` : ''}</div>`;
  } catch (err) { console.error('Dossier administratif', err); }
  return html;
};

/* ════════ TÂCHES DE CHACUN ════════ */
function tachesRegistres(T){
  if (!REG_CHARGE) return;
  const moi = moiId(), j = today(), dans = n => EC.addDays(j, n);
  const ajoute = (niveau, titre, detail, action, bouton, groupe) => T.push({ niveau, titre, detail, action, bouton, groupe });
  // Pour tous
  const notes = rg('note').filter(nonLue);
  if (notes.length) ajoute('afaire', `${notes.length} note(s) de service à lire`, listeNoms(notes.map(n => n.data.titre), 2), `lireNoteService('${esc(notes[0].id)}')`, 'Lire', 'Notes de service');
  for (const r of rg('reunion')) (r.data.decisions || []).forEach(d => { if (d.responsableId === moi && !d.fait) ajoute(d.echeance && d.echeance < j ? 'urgent' : 'afaire', 'Décision à appliquer : ' + d.texte, r.data.titre + (d.echeance ? ' · avant le ' + fmtDate(d.echeance) : ''), `voirReunion('${esc(r.id)}')`, 'Voir', 'Réunions'); });
  for (const c of rg('courrier').filter(c => c.data.transmisA === moi && c.statut === 'Transmis')) ajoute(c.data.echeance && c.data.echeance <= dans(2) ? 'urgent' : 'afaire', 'Courrier à traiter : ' + c.data.objet, (c.data.instruction?.texte || '') + (c.data.echeance ? ' · réponse avant le ' + fmtDate(c.data.echeance) : ''), `voirCourrier('${esc(c.id)}')`, 'Ouvrir', 'Courrier');
  for (const r of rg('rdv').filter(r => r.data.avecId === moi && r.data.date === j && r.statut === 'Prévu')) ajoute('afaire', `Rendez-vous à ${r.data.heure} : ${r.data.parent || 'famille'}`, [r.data.eleveNom, r.data.motif].filter(Boolean).join(' · '), roleIs('admin', 'secretaire') ? `allerReg('accueil','rdv')` : '', 'Agenda', 'Rendez-vous');
  const decidees = rg('demande').filter(d => d.auteurId === moi && d.data.decision && jourDe(d.data.decision.le) >= dans(-5));
  for (const d of decidees) ajoute('info', `${SORTES_DEMANDE[d.data.sorte]} : ${d.statut.toLowerCase()}`, d.data.decision.reponse || detailDemande(d), `nav('bureau');switchBureau('demandes')`, 'Voir', 'Mes demandes');
  if (isDir()){
    const docs = rg('document').filter(d => d.statut === 'À signer');
    if (docs.length) ajoute('urgent', `${docs.length} document(s) à signer`, listeNoms(docs.map(d => d.data.titre + ' · ' + d.data.eleveNom), 2), `allerReg('direction','parapheur')`, 'Parapheur', 'Parapheur');
    const dem = rg('demande').filter(d => d.statut === 'En attente' && !['photocopies', 'materiel'].includes(d.data.sorte));
    if (dem.length) ajoute(dem.some(d => d.data.sorte === 'permission' && d.data.du <= dans(2)) ? 'urgent' : 'afaire', `${dem.length} demande(s) du personnel à décider`, listeNoms(dem.map(d => d.auteur + ' : ' + SORTES_DEMANDE[d.data.sorte]), 2), `allerReg('direction','parapheur')`, 'Décider', 'Parapheur');
    const cr = rg('courrier').filter(c => c.statut === 'Enregistré' && c.data.sens === 'arrivee');
    if (cr.length) ajoute('afaire', `${cr.length} courrier(s) arrivé(s) à orienter`, listeNoms(cr.map(c => c.data.objet), 2), `allerReg('direction','parapheur')`, 'Orienter', 'Parapheur');
    const contrats = (db.employes || []).filter(e => e.actif !== false && finContrat(e.id) && finContrat(e.id) <= dans(30));
    if (contrats.length) ajoute('afaire', `${contrats.length} contrat(s) à renouveler`, listeNoms(contrats.map(e => (e.prenom || '') + ' ' + (e.nom || '') + ' (' + fmtDate(finContrat(e.id)) + ')'), 2), `allerReg('direction','personnel')`, 'Dossiers', 'Personnel');
    if (!budgetAnnee() && j >= (annee().debut || j)) ajoute('info', 'Préparer le budget de l\'année', 'Kinta comparera ensuite chaque dépense avec le prévu.', `allerReg('direction','budget')`, 'Budget', 'Budget');
  }
  if (roleIs('secretaire', 'admin')){
    const remettre = rg('document').filter(d => d.statut === 'Signé');
    if (remettre.length) ajoute('afaire', `${remettre.length} document(s) signé(s) à remettre`, listeNoms(remettre.map(d => d.data.titre + ' · ' + d.data.eleveNom), 2), `allerReg('accueil','documents')`, 'Documents', 'Secrétariat');
    const famDoc = REG_DEMANDES.filter(d => d.type === 'document' && d.statut !== 'Traité');
    if (famDoc.length) ajoute('urgent', `${famDoc.length} document(s) demandé(s) par des familles`, listeNoms(famDoc.map(d => d.texte), 2), `allerReg('accueil','documents')`, 'Préparer', 'Secrétariat');
    const tir = rg('sujet').filter(s => s.statut === 'Validé' && !s.data.tirage);
    if (tir.length) ajoute(tir.some(s => s.data.datePrevue && s.data.datePrevue <= dans(1)) ? 'urgent' : 'afaire', `${tir.length} sujet(s) validé(s) à tirer`, listeNoms(tir.map(s => s.data.titre + ' · ' + nomClasse(s.data.classeId)), 2), `allerReg('accueil','tirages')`, 'Tirages', 'Secrétariat');
    const four = rg('demande').filter(d => ['photocopies', 'materiel'].includes(d.data.sorte) && d.statut === 'En attente');
    if (four.length) ajoute('afaire', `${four.length} demande(s) de photocopies ou de matériel`, listeNoms(four.map(d => d.auteur + ' : ' + detailDemande(d)), 2), `allerReg('accueil','tirages')`, 'Traiter', 'Secrétariat');
    const dedans = rg('visite').filter(v => v.statut === 'En cours' && v.data.date < j);
    if (dedans.length) ajoute('info', `${dedans.length} visiteur(s) sans heure de départ`, 'Notez leur départ dans le registre.', `allerReg('accueil','visites')`, 'Registre', 'Secrétariat');
  }
  if (roleIs('censeur') || (isDir() && !(REG_EQUIPE || []).some(u => u.role === 'censeur'))){
    const sj = rg('sujet').filter(s => s.statut === 'À valider');
    if (sj.length) ajoute(sj.some(s => s.data.datePrevue && s.data.datePrevue <= dans(3)) ? 'urgent' : 'afaire', `${sj.length} sujet(s) à valider avant le tirage`, listeNoms(sj.map(s => s.data.titre + ' · ' + s.auteur), 2), `allerReg('cours','sujets')`, 'Valider', 'Sujets');
    const pr = rg('preparation').filter(p => p.statut === 'Soumise');
    if (pr.length) ajoute('afaire', `${pr.length} fiche(s) de préparation à viser`, listeNoms(pr.map(p => p.auteur + ' : ' + p.data.lecon), 2), `allerReg('cours','preparations')`, 'Viser', 'Pédagogie');
  }
  if (roleIs('censeur')){
    const perm = rg('demande').filter(d => d.data.sorte === 'permission' && d.statut === 'Accordée' && d.auteurRole === 'professeur' && d.data.du <= dans(7) && (d.data.au || d.data.du) >= j);
    for (const d of perm) ajoute('afaire', `Remplacement à prévoir : ${d.auteur}`, `Absence accordée du ${fmtDate(d.data.du)} au ${fmtDate(d.data.au || d.data.du)}`, `nav('bureau');switchBureau('censeur')`, 'Remplacer', 'Emploi du temps');
    const retard = rg('progression').filter(p => etatProgression(p).etat[0] === 'En retard');
    if (retard.length) ajoute('info', `${retard.length} programme(s) en retard`, listeNoms(retard.map(p => p.auteur + ' · ' + nomMatiere(p.data.matiereId) + ' ' + nomClasse(p.data.classeId)), 2), `allerReg('cours','progression')`, 'Voir', 'Pédagogie');
  }
  if (roleIs('professeur')){
    const revoir = rg('sujet').filter(s => s.auteurId === moi && s.statut === 'À revoir');
    for (const s of revoir) ajoute('urgent', 'Sujet à revoir : ' + s.data.titre, s.data.avis?.commentaire || '', `allerReg('cours','sujets')`, 'Corriger', 'Sujets');
    const renv = rg('preparation').filter(p => p.auteurId === moi && p.statut === 'Brouillon' && p.data.visa);
    for (const p of renv) ajoute('afaire', 'Fiche à reprendre : ' + p.data.lecon, p.data.visa.commentaire || '', `allerReg('cours','preparations')`, 'Reprendre', 'Pédagogie');
    for (const v of rg('visite_classe').filter(v => v.data.profId === moi && v.statut === 'Transmise' && !v.data.vuLe)) ajoute('afaire', 'Observation de votre visite de classe', fmtDate(v.data.date) + ' · ' + v.auteur, `voirVisiteClasse('${esc(v.id)}')`, 'Lire', 'Pédagogie');
    const sansProg = mesAffectations().filter(a => classeById(a.classeId) && !progressionDe(a.classeId, a.matiereId));
    if (sansProg.length) ajoute('info', `Progression à saisir pour ${sansProg.length} classe(s)`, listeNoms(sansProg.map(a => nomMatiere(a.matiereId) + ' ' + nomClasse(a.classeId)), 3), `allerReg('cours','progression')`, 'Saisir', 'Pédagogie');
    const enRetard = rg('progression').filter(p => p.auteurId === moi).flatMap(p => (p.data.chapitres || []).filter(c => !c.fait && c.prevu && c.prevu < j).map(c => c.titre + ' (' + nomClasse(p.data.classeId) + ')'));
    if (enRetard.length) ajoute('info', `${enRetard.length} chapitre(s) prévu(s) pas encore cochés`, listeNoms(enRetard, 2), `allerReg('cours','progression')`, 'Progression', 'Pédagogie');
  }
}
const _mesTachesAvantRegistres = mesTaches;
mesTaches = function(){
  const T = _mesTachesAvantRegistres();
  try { tachesRegistres(T); } catch (e) { console.error('Tâches des registres', e); }
  return T.sort((a, b) => NIVEAUX_TACHE[a.niveau][2] - NIVEAUX_TACHE[b.niveau][2]);
};

/* ════════ CHARGEMENT ET RECHERCHE ════════ */
function regPouls(){
  if (!CU || !PERSONNEL_ECOLE.includes(CU.role)) return;
  if (regUtilisateur === CU.id && Date.now() - regDernier < 60000) return;
  regDernier = Date.now();
  Promise.all([chargerRegistres(), equipeEcole()]).then(() => { if (REG_CHARGE) rafraichirRegistres(); });
}
const _badgesAvantRegistres = window.updateEcoleBadges;
window.updateEcoleBadges = function(){
  _badgesAvantRegistres(); regPouls();
  const b = g('badge-parapheur'); if (!b) return;
  const n = isDir() && REG_CHARGE ? rg('document').filter(d => d.statut === 'À signer').length + rg('demande').filter(d => d.statut === 'En attente' && !['photocopies', 'materiel'].includes(d.data.sorte)).length + rg('courrier').filter(c => c.statut === 'Enregistré' && c.data.sens === 'arrivee').length : 0;
  b.hidden = !n; b.textContent = String(n);
};
setInterval(regPouls, 20000);

const _rechercheAvantRegistres = rechercheSources;
rechercheSources = function(q){
  const R = _rechercheAvantRegistres(q), mots = sansAcc(q).split(/\s+/).filter(Boolean), ok = t => { const s = sansAcc(t); return mots.every(m => s.includes(m)); };
  const actions = [[['admin', 'secretaire'], 'Délivrer une attestation / un certificat', "allerReg('accueil','documents');nouveauDocument()"], [['admin', 'secretaire'], 'Enregistrer un courrier', "allerReg('accueil','courrier');nouveauCourrier('arrivee')"],
    [['admin', 'secretaire', 'censeur'], 'Visiteur ou sortie d\'élève', "allerReg('accueil','visites')"], [['admin', 'secretaire'], 'Rendez-vous des parents', "allerReg('accueil','rdv')"], [['admin', 'secretaire'], 'Pièces des dossiers des élèves', "allerReg('accueil','dossiers')"],
    [['admin', 'censeur', 'professeur'], 'Déposer un sujet de devoir', "allerReg('cours','sujets');nouveauSujet()"], [['admin', 'censeur', 'professeur'], 'Progression du programme', "allerReg('cours','progression')"], [['admin', 'censeur', 'professeur'], 'Fiche de préparation', "allerReg('cours','preparations')"],
    [['admin'], 'Parapheur : signer, décider', "allerReg('direction','parapheur')"], [['admin'], 'Rapport de l\'établissement', "allerReg('direction','rapport')"], [['admin'], 'Budget de l\'année', "allerReg('direction','budget')"], [['admin'], 'Dossiers du personnel', "allerReg('direction','personnel')"],
    [['admin'], 'Écrire une note de service', "allerReg('reunions','notes');nouvelleNote()"], [PERSONNEL_ECOLE, 'Notes de service', "allerReg('reunions','notes')"], [PERSONNEL_ECOLE, 'Procès-verbaux de réunion', "allerReg('reunions','pv')"],
    [PERSONNEL_ECOLE, 'Demander une permission d\'absence', "nav('bureau');switchBureau('demandes');nouvelleDemande('permission')"], [PERSONNEL_ECOLE, 'Demander des photocopies ou du matériel', "nav('bureau');switchBureau('demandes')"]];
  actions.forEach(([roles, t, a]) => { if (roles.includes(CU?.role) && ok(t)) R.push({ groupe: 'Actions', titre: t, detail: '', action: a, ic: 'send' }); });
  if (roleIs('admin', 'secretaire') && q.length >= 3) rg('document').filter(d => ok([d.numero, d.data.titre, d.data.eleveNom].join(' '))).slice(0, 3).forEach(d => R.push({ groupe: 'Documents', titre: d.data.titre + ' · ' + d.data.eleveNom, detail: d.numero + ' · ' + d.statut, action: `imprimerDocument('${esc(d.id)}')`, ic: 'file' }));
  if (q.length >= 3) rg('courrier').filter(c => ok([c.numero, c.data.objet, c.data.correspondant].join(' '))).slice(0, 3).forEach(c => R.push({ groupe: 'Courrier', titre: c.data.objet, detail: c.numero + ' · ' + (c.data.correspondant || ''), action: `voirCourrier('${esc(c.id)}')`, ic: 'file' }));
  return R;
};
