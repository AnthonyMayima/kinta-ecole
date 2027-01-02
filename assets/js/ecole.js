'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — INTERFACE
   Élèves et inscriptions, classes, frais et paiements, impayés, calendrier,
   tableau de bord et documents imprimables. Les calculs sont dans ecole-core.js.
════════════════════════════════════════════ */
const EC = window.ECOLE;
const roleIs = (...roles) => roles.includes(CU?.role);
const isDir = () => roleIs('admin');
const canFin = () => roleIs('admin', 'secretaire');
const canClasses = () => roleIs('admin', 'censeur');
const canCal = () => roleIs('admin', 'censeur');
// Événements (réunions, activités…) : le secrétariat en ajoute aussi, comme la direction.
const canEvenements = () => roleIs('admin', 'censeur', 'secretaire');
// Exclure ou réintégrer un élève : le directeur et le censeur général seulement (vérifié aussi par le serveur).
const canExclure = () => roleIs('admin', 'censeur');
// Après la période d'inscription, le secrétariat propose et le directeur décide.
const doitDemander = () => !isDir() && EC.inscriptionTardive(db, today());
const badgeStatut = s => s === EC.ATTENTE ? 'b-amber' : ['Exclu', EC.REFUSE].includes(s) ? 'b-red' : s === 'Inscrit' ? 'b-green' : 'b-gray';
const canEditFiche = () => roleIs('admin', 'secretaire', 'censeur');
const n0 = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
// Le franc CFA n'a pas de centimes : un montant avec des décimales est refusé, jamais arrondi en silence.
const aDesCentimes = v => { const n = Number(v); return Number.isFinite(n) && Math.round(n) !== n; };
const MSG_CENTIMES = 'Le franc CFA n\'a pas de centimes : saisissez un montant entier';
// Comparer deux noms sans tenir compte des majuscules, des accents ni des espaces.
const cleNom = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').replace(/[^a-z0-9]+/g, ' ').trim();
// Prénom écrit tout en minuscules ou tout en majuscules : une majuscule au début de chaque mot.
const formerPrenom = p => p !== p.toLocaleLowerCase('fr') && p !== p.toLocaleUpperCase('fr') ? p : p.toLocaleLowerCase('fr').replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('fr'));
const LONGUEUR_NOM = 60;
const nid = prefix => prefix + Date.now().toString(36).toUpperCase() + uid();

function ensureEcole(){
  const vide = EC.etatEcoleVide(today());
  for (const k of EC.CLES_ECOLE){ if (db[k] === undefined || db[k] === null) db[k] = vide[k]; }
  ['classes','eleves','charges','paiements','fraisAnnexes'].forEach(k => { if (!Array.isArray(db[k])) db[k] = []; });
  db.calendrier = { trimestres: [], conges: [], feries: [], evenements: [], ...(db.calendrier || {}) };
  db.reglagesEcole = { ...EC.reglagesParDefaut(), ...(db.reglagesEcole || {}), modeles: { ...EC.MODELES_MESSAGES, ...(db.reglagesEcole?.modeles || {}) } };
}
const annee = () => db.annee || EC.anneeParDefaut(today());
const classeById = id => (db.classes || []).find(c => c.id === id);
const eleveById = id => (db.eleves || []).find(e => e.id === id);
const nomEleve = e => e ? (e.nom || '') + ' ' + (e.prenom || '') : 'Élève supprimé';
const nomClasse = id => classeById(id)?.nom || '—';
const actifs = () => EC.elevesActifs(db);
const classesTriees = () => (db.classes || []).slice().sort((a, b) => EC.ordreNiveau(a.niveau) - EC.ordreNiveau(b.niveau) || String(a.nom).localeCompare(String(b.nom), 'fr'));
const effectif = classeId => actifs().filter(e => e.classeId === classeId).length;
const situation = e => EC.situationEleve(e.id, db.charges, db.paiements, today());
function situations(t = today()){ const index = EC.indexFrais(db.charges, db.paiements); return e => EC.situationEleve(e.id, db.charges, db.paiements, t, index); }
const parentPrincipal = e => (e?.parents || []).find(p => p.tel) || (e?.parents || [])[0] || null;

/* Enregistrement sûr : si le serveur refuse (conflit, droits), les données reviennent
   à l'état d'avant et rien n'est imprimé. */
async function commitEcole(change, message){
  const avant = JSON.stringify(db), version = STATE_VERSION;
  try { change(); } catch (e) { db = JSON.parse(avant); toast(e.message || 'Erreur', 'red'); return false; }
  try { localStorage.setItem(userStoreKey(), JSON.stringify(safeState())); } catch (_) {}
  clearTimeout(_saveTimer);
  const ok = await persistServer();
  if (!ok){
    // Si la version du serveur a changé entre-temps, on repart de celle-ci pour ne rien écraser.
    const users = db.settings?.users;
    db = JSON.parse(version === STATE_VERSION ? avant : lastSavedState); if (users) db.settings.users = users;
    refreshEcoleViews(); return false;
  }
  saisieEnCours = false;
  if (message && !conflitSauvegarde) toast(message, 'green');
  refreshEcoleViews();
  return true;
}
function refreshEcoleViews(){
  const page = document.querySelector('.page.on')?.id?.replace('page-', '');
  try { if (page && PAGE_RENDERERS[page]) PAGE_RENDERERS[page](); } catch (e) { console.error(e); }
  updateEcoleBadges();
}

/* ── Navigation et rôles ── */
Object.assign(PAGE_TITLES, { eleves: 'Élèves & inscriptions', classes: 'Classes', scolarite: 'Frais & paiements', calendrier: 'Année & calendrier', employes: 'Personnel' });
Object.assign(PAGE_RENDERERS, { eleves: () => renderEleves(), classes: () => renderClasses(), scolarite: () => switchScolTab(scolTab), calendrier: () => switchCalTab(calTab) });
const ROLE_LABELS = { ...EC.ROLES, caissier: 'Caissier', vendeur: 'Vendeur' };

/* ── Photos (gardées à part sur le serveur) ── */
const photoCache = new Map();
async function photoEleve(id){
  if (photoCache.has(id)) return photoCache.get(id);
  try { const r = await apiCall('GET', '/ecole/photos/' + encodeURIComponent(id)); photoCache.set(id, r.data || null); return r.data || null; } catch (_) { return null; }
}
async function photosEleves(ids){
  const manquants = ids.filter(id => !photoCache.has(id));
  for (let i = 0; i < manquants.length; i += 300){
    try { const r = await apiCall('POST', '/ecole/photos/lot', { ids: manquants.slice(i, i + 300) }); manquants.slice(i, i + 300).forEach(id => photoCache.set(id, r.photos?.[id] || null)); } catch (_) {}
  }
  return Object.fromEntries(ids.map(id => [id, photoCache.get(id) || null]));
}
function compresserPhoto(file){
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const W = 240, H = 300, c = document.createElement('canvas'); c.width = W; c.height = H;
      const ratio = Math.max(W / img.width, H / img.height), w = img.width * ratio, h = img.height * ratio;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.src = url;
  });
}

/* ── Numéros ── */
const prochainMatricule = () => EC.prochainMatricule(db);
const prochainRecu = () => EC.prochainRecu(db);

/* ── Messages WhatsApp / SMS ── */
function lienWhatsApp(tel, texte){ const n = EC.numeroInternational(tel); return n ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(texte) : ''; }
function lienSMS(tel, texte){ const n = EC.numeroInternational(tel); return n ? 'sms:+' + n + '?body=' + encodeURIComponent(texte) : ''; }
function messageRappel(e){
  const s = situation(e), p = parentPrincipal(e);
  const ouvertes = EC.chargesOuvertes(e.id, db.charges, db.paiements).filter(c => c.echeance <= today());
  const details = ouvertes.slice(0, 4).map(c => c.libelle.replace(/^Écolage /, 'écolage ')).join(', ') + (ouvertes.length > 4 ? '…' : '');
  return EC.remplir(db.reglagesEcole.modeles.rappel, { parent: p?.nom || 'Madame, Monsieur', eleve: e.prenom + ' ' + e.nom, classe: nomClasse(e.classeId), ecole: db.settings.nom, montant: money(s.echu), details });
}
function boutonsMessage(tel, texte){
  const wa = lienWhatsApp(tel, texte), sms = lienSMS(tel, texte);
  if (!wa) return '<span class="sec-sub">Pas de numéro valide</span>';
  return `<div class="ec-msg"><a class="btn btn-wa btn-xs" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a><a class="btn btn-outline btn-xs" href="${esc(sms)}">SMS</a></div>`;
}

/* ── Montants en lettres (reçus) ── */
const enLettres = EC.enLettres;

/* ════════════════ ÉLÈVES ════════════════ */
function remplirSelectClasses(sel, { tous = false, libelleTous = 'Toutes les classes', places = false, valeur } = {}){
  if (!sel) return;
  const current = valeur ?? sel.value;
  sel.innerHTML = (tous ? `<option value="">${esc(libelleTous)}</option>` : '<option value="">— Choisir la classe —</option>') + classesTriees().map(c => {
    const eff = effectif(c.id), plein = c.capacite && eff >= c.capacite;
    return `<option value="${esc(c.id)}">${esc(c.nom)}${places ? ' — ' + eff + '/' + (c.capacite || '∞') + (plein ? ' (complète)' : '') : ''}</option>`;
  }).join('');
  if ([...sel.options].some(o => o.value === current)) sel.value = current;
}
function renderEleves(){
  ensureEcole();
  const tous = actifs();
  const f = tous.filter(e => e.sexe === 'F').length;
  sg('el-k-total', String(tous.length)); sg('el-k-total-s', (db.classes || []).length + ' classes · ' + annee().id);
  sg('el-k-fg', f + ' / ' + (tous.length - f)); sg('el-k-fg-s', tous.length ? Math.round(f / tous.length * 100) + ' % de filles' : '');
  const nouveaux = tous.filter(e => e.nouveau).length; sg('el-k-new', String(nouveaux)); sg('el-k-new-s', (tous.length - nouveaux) + ' anciens');
  const situer = canFin() ? situations() : null;
  if (situer){ const ajour = tous.filter(e => situer(e).aJour).length; sg('el-k-ajour', String(ajour)); sg('el-k-ajour-s', tous.length ? Math.round(ajour / tous.length * 100) + ' % des élèves' : ''); }
  remplirSelectClasses(g('el-classe'), { tous: true });
  const q = (gv('el-q') || '').trim().toLocaleLowerCase('fr'), classe = gv('el-classe'), statut = g('el-statut')?.value ?? 'Inscrit';
  const liste = (db.eleves || []).filter(e => (!statut || (e.statut || 'Inscrit') === statut) && (!classe || e.classeId === classe) && (!q || [e.nom, e.prenom, e.matricule, ...(e.parents || []).flatMap(p => [p.nom, p.tel])].join(' ').toLocaleLowerCase('fr').includes(q)))
    .sort((a, b) => EC.ordreNiveau(classeById(a.classeId)?.niveau) - EC.ordreNiveau(classeById(b.classeId)?.niveau) || nomClasse(a.classeId).localeCompare(nomClasse(b.classeId), 'fr') || nomEleve(a).localeCompare(nomEleve(b), 'fr'));
  const rows = liste.map(e => {
    const p = parentPrincipal(e), s = situer ? situer(e) : null;
    const frais = !s ? '' : s.aJour ? `<span class="badge b-green">À jour</span>${s.reste > 0 ? `<div class="sec-sub">${money(s.reste)} à venir</div>` : ''}` : `<span class="badge b-red">${money(s.echu)} en retard</span>${s.moisRetard ? `<div class="sec-sub">${s.moisRetard} mois d'écolage</div>` : ''}`;
    return `<tr>
      <td class="mono">${esc(e.matricule || '')}</td>
      <td><div class="ec-who"><span class="ec-av ${e.sexe === 'F' ? 'f' : 'm'}">${esc((e.prenom || e.nom || '?')[0])}</span><div><strong>${esc(e.nom)} ${esc(e.prenom)}</strong>${(e.statut || 'Inscrit') !== 'Inscrit' ? ` <span class="badge ${badgeStatut(e.statut)}">${esc(e.statut)}</span>` : e.nouveau ? ' <span class="badge b-blue">Nouveau</span>' : ''}</div></div></td>
      <td>${esc(nomClasse(e.classeId))}</td>
      <td>${esc(fmtDate(e.dateNaissance || '')) || '—'}</td>
      <td>${p ? esc(p.nom || '') + `<div class="sec-sub mono">${esc(p.tel || '')}</div>` : '—'}</td>
      <td class="ec-fin">${frais}</td>
      <td><div style="display:flex;gap:5px"><button class="btn btn-outline btn-xs" onclick="openFiche('${esc(e.id)}')">Fiche</button>${canFin() && (e.statut || 'Inscrit') === 'Inscrit' ? `<button class="btn btn-green btn-xs" onclick="openEncaissement('${esc(e.id)}')">Encaisser</button>` : ''}</div></td>
    </tr>`;
  });
  renderPaginatedTable('t-eleves', rows, (db.classes || []).length ? 'Aucun élève ne correspond' : 'Créez d\'abord les classes, puis inscrivez les élèves', 7);
}

// Mobile Money, banque, chèque : sans référence, impossible de rapprocher le paiement du relevé.
const refObligatoire = mode => !!mode && mode !== 'Espèces';

/* ── Inscription / modification de fiche ── */
let insEdit = null, insPhoto = undefined;
function parentRow(p = {}){
  return `<tr><td><input class="fi" data-f="nom" aria-label="Nom du parent" value="${esc(p.nom || '')}" placeholder="M. / Mme …"/></td>
    <td><select class="fs" data-f="lien" aria-label="Lien avec l'élève"><option value="">— Lien —</option>${['Père', 'Mère', 'Tuteur', 'Tutrice', 'Autre'].map(l => `<option${p.lien === l ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
    <td><input class="fi" data-f="tel" type="tel" aria-label="Téléphone" value="${esc(p.tel || '')}" placeholder="06 123 45 67"/></td>
    <td><input class="fi" data-f="tel2" type="tel" aria-label="Autre téléphone" value="${esc(p.tel2 || '')}"/></td>
    <td><input class="fi" data-f="profession" aria-label="Profession" value="${esc(p.profession || '')}"/></td></tr>`;
}
function openInscription(eleveId){
  ensureEcole();
  if (!(db.classes || []).length){ toast('Créez d\'abord les classes de l\'école', 'amber'); if (canClasses()) nav('classes'); return; }
  const e = eleveId ? eleveById(eleveId) : null;
  insEdit = e ? e.id : null; insPhoto = undefined;
  sg('ins-title', e ? 'Modifier la fiche de ' + nomEleve(e) : 'Inscrire un élève');
  const tardive = !e && doitDemander();
  g('ins-save').textContent = e ? 'Enregistrer' : tardive ? 'Envoyer au directeur' : 'Inscrire l\'élève';
  g('ins-tardive').innerHTML = tardive ? `<div class="alert-box ab-amber" style="margin-bottom:12px"><span>⏳</span><span>La période d'inscription s'est terminée le <strong>${esc(fmtDate(EC.finInscriptions(db)))}</strong>. Cette inscription sera envoyée au directeur : l'élève n'entre dans la classe, et ses frais ne sont créés, qu'après son accord.</span></div>` : '';
  g('ins-paiement').style.display = tardive ? 'none' : '';
  document.querySelectorAll('#m-inscription .ins-new-only').forEach(el => el.style.display = e ? 'none' : '');
  g('ins-nom').value = e?.nom || ''; g('ins-prenom').value = e?.prenom || ''; g('ins-sexe').value = e?.sexe || '';
  g('ins-naissance').value = e?.dateNaissance || ''; g('ins-lieu').value = e?.lieuNaissance || ''; g('ins-quartier').value = e?.quartier || ''; g('ins-ancienne').value = e?.ancienneEcole || '';
  remplirSelectClasses(g('ins-classe'), { places: true, valeur: e?.classeId || '' });
  g('ins-classe').disabled = !!e;
  const mois = EC.moisDeLAnnee(annee()), courant = today().slice(0, 7);
  // Aucun mois choisi d'avance : facturer depuis la rentrée un élève arrivé en cours d'année
  // (ou l'inverse) est une erreur coûteuse. La personne choisit, le mois actuel est signalé.
  g('ins-depuis').innerHTML = '<option value="">— Choisir le mois —</option>' + mois.map(m => `<option value="${m.cle}">${esc(m.label)}${m.cle === courant ? ' (mois actuel)' : m.cle === mois[0].cle ? ' (rentrée)' : ''}</option>`).join('');
  g('ins-depuis').value = '';
  g('ins-nouveau').value = '1';
  g('ins-parents').innerHTML = [0, 1].map(i => parentRow(e?.parents?.[i])).join('');
  g('ins-services').innerHTML = (db.fraisAnnexes || []).filter(f => f.actif !== false).map(f => `<label class="sec-check ins-svc"><input type="checkbox" data-frais="${esc(f.id)}" onchange="updateInscriptionFrais()"${f.id === 'FA-ASSURANCE' ? ' checked' : ''}/> ${esc(f.nom)} <span class="sec-sub">${money(f.montant)}${f.periodicite === 'mensuel' ? ' / mois' : ''}</span></label>`).join('') || '<span class="sec-sub">Aucun autre frais défini</span>';
  ['ins-red-type', 'ins-red-val'].forEach(id => g(id).value = ''); g('ins-red-mode').value = 'pct'; g('ins-red-sur').value = 'ecolage';
  g('ins-paye').value = ''; g('ins-mode').innerHTML = EC.MODES_PAIEMENT.map(m => `<option>${esc(m)}</option>`).join(''); g('ins-ref').value = '';
  const box = g('ins-photo-box'); box.innerHTML = '<span>Photo</span>';
  if (e) photoEleve(e.id).then(d => { if (d && insEdit === e.id && insPhoto === undefined) box.innerHTML = `<img src="${esc(d)}" alt="">`; });
  updateInscriptionFrais();
  openM('m-inscription');
  setTimeout(() => g('ins-nom')?.focus(), 60);
}
async function loadInscriptionPhoto(input){
  const file = input.files?.[0]; if (!file) return;
  try { insPhoto = await compresserPhoto(file); g('ins-photo-box').innerHTML = `<img src="${esc(insPhoto)}" alt="">`; }
  catch (e) { toast(e.message, 'red'); }
  input.value = '';
}
function clearInscriptionPhoto(){ insPhoto = null; g('ins-photo-box').innerHTML = '<span>Photo</span>'; }
function reductionsFormulaire(){
  if (!isDir()) return [];
  const type = gv('ins-red-type'), val = n0(gv('ins-red-val'));
  return type && val > 0 ? [{ type, mode: gv('ins-red-mode'), valeur: val, sur: gv('ins-red-sur') }] : [];
}
function chargesFormulaire(eleve, date){
  const classe = classeById(gv('ins-classe')); if (!classe) return [];
  const depuis = gv('ins-depuis'), out = [];
  out.push(...EC.chargesInscription({ eleve, classe, annee: annee(), bareme: db.bareme, nouveau: gv('ins-nouveau') === '1', depuisMois: depuis, date, idGen: () => nid('CH') }));
  document.querySelectorAll('#ins-services input[data-frais]:checked').forEach(cb => {
    const f = (db.fraisAnnexes || []).find(x => x.id === cb.dataset.frais);
    if (f) out.push(...EC.chargesFrais({ eleve, frais: f, annee: annee(), depuisMois: depuis, date, idGen: () => nid('CH') }));
  });
  return out;
}
function updateInscriptionFrais(){
  if (insEdit) return;
  const classe = classeById(gv('ins-classe'));
  const cap = g('ins-capacite');
  if (cap){ const eff = classe ? effectif(classe.id) : 0; cap.innerHTML = classe && classe.capacite && eff >= classe.capacite ? `<div class="alert-box ab-amber" style="margin:6px 0 0"><span>⚠</span><span>La ${esc(classe.nom)} est complète (${eff}/${classe.capacite}). Vous pouvez quand même inscrire l'élève.</span></div>` : ''; }
  const recap = g('ins-recap'); if (!recap) return;
  if (!classe){ recap.innerHTML = '<div class="sec-sub">Choisissez la classe pour voir les frais.</div>'; return; }
  if (!gv('ins-depuis')){ recap.innerHTML = '<div class="sec-sub">Choisissez le mois à partir duquel l\'écolage est dû pour voir les frais.</div>'; return; }
  const date = today(), charges = chargesFormulaire({ id: 'tmp', reductions: reductionsFormulaire() }, date);
  const groupes = new Map();
  charges.forEach(c => { const k = c.fraisId || c.categorie; const gr = groupes.get(k) || { libelle: c.categorie === 'ecolage' ? 'Écolage' : c.fraisId ? (db.fraisAnnexes.find(f => f.id === c.fraisId)?.nom || c.libelle) : EC.CATEGORIES_FRAIS[c.categorie], nb: 0, total: 0, remise: 0, unit: c.montant }; gr.nb++; gr.total += c.montant; gr.remise += c.remise; groupes.set(k, gr); });
  const total = charges.reduce((s, c) => s + c.montant, 0), echu = charges.filter(c => c.echeance <= date).reduce((s, c) => s + c.montant, 0);
  recap.innerHTML = `<div class="ins-recap-lines">${[...groupes.values()].map(gr => `<div><span>${esc(gr.libelle)}${gr.nb > 1 ? ` <em>${gr.nb} mois × ${money(gr.unit)}</em>` : ''}${gr.remise ? ` <em class="txt-green">(réduction ${money(gr.remise)})</em>` : ''}</span><strong>${money(gr.total)}</strong></div>`).join('')}</div>
    <div class="ins-recap-tot"><div><span>Total sur l'année</span><strong>${money(total)}</strong></div><div><span>Dû dès aujourd'hui</span><strong>${money(echu)}</strong></div></div>`;
  if (!g('ins-paye').value) g('ins-paye').placeholder = String(echu);
}
function lireParents(){
  return [...g('ins-parents').querySelectorAll('tr')].map(tr => { const o = {}; tr.querySelectorAll('[data-f]').forEach(el => o[el.dataset.f] = el.value.trim()); return o; }).filter(p => p.nom || p.tel);
}
async function saveInscription(){
  const nom = gv('ins-nom').trim().replace(/\s+/g, ' ').toLocaleUpperCase('fr'), prenom = formerPrenom(gv('ins-prenom').trim().replace(/\s+/g, ' '));
  if (!nom || !prenom){ toast('Nom et prénom requis', 'red'); return; }
  if (nom.length > LONGUEUR_NOM || prenom.length > LONGUEUR_NOM){ toast('Le nom et le prénom ne doivent pas dépasser ' + LONGUEUR_NOM + ' caractères chacun', 'red'); g(nom.length > LONGUEUR_NOM ? 'ins-nom' : 'ins-prenom').focus(); return; }
  if (!gv('ins-sexe')){ toast('Indiquez s\'il s\'agit d\'une fille ou d\'un garçon', 'red'); g('ins-sexe').focus(); return; }
  const naissance = gv('ins-naissance');
  if (naissance && (naissance > today() || naissance < String(Number(today().slice(0, 4)) - 30))){ toast('Vérifiez la date de naissance', 'red'); g('ins-naissance').focus(); return; }
  // Classes d'examen (3e, Terminale, et CM2 avant 2026-2027) : la date de naissance figure sur le dossier de l'examen d'État.
  const classeVisee = insEdit ? classeById(eleveById(insEdit)?.classeId) : classeById(gv('ins-classe'));
  const examen = classeVisee && examenDe(classeVisee);
  if (examen && !naissance){ toast('La date de naissance est obligatoire en ' + classeVisee.nom + ' : elle figure sur le dossier du ' + examen, 'red'); g('ins-naissance').focus(); return; }
  const parents = lireParents();
  if (parents.some(p => !p.lien)){ toast('Indiquez le lien de chaque parent ou tuteur avec l\'élève', 'red'); return; }
  const identite = { nom, prenom, sexe: gv('ins-sexe'), dateNaissance: gv('ins-naissance'), lieuNaissance: gv('ins-lieu').trim(), quartier: gv('ins-quartier').trim(), ancienneEcole: gv('ins-ancienne').trim(), parents };
  if (insEdit){
    const id = insEdit, age = naissance !== (eleveById(id)?.dateNaissance || '') ? ageInhabituel(naissance, classeVisee) : '';
    if (age && !confirm(`${prenom} ${nom} ${age}. Vérifiez la date de naissance. Enregistrer quand même ?`)) return;
    const ok = await commitEcole(() => { const e = eleveById(id); Object.assign(e, identite); }, 'Fiche enregistrée');
    if (!ok) return;
    await enregistrerPhoto(id);
    closeM('m-inscription'); if (g('m-eleve')?.classList.contains('open')) openFiche(id);
    return;
  }
  const classe = classeById(gv('ins-classe')); if (!classe){ toast('Choisissez la classe', 'red'); return; }
  const tardive = doitDemander(); if (tardive) g('ins-paye').value = '';
  const verse = n0(gv('ins-paye'));
  if (verse < 0){ toast('Le montant versé ne peut pas être négatif', 'red'); g('ins-paye').focus(); return; }
  if (aDesCentimes(verse)){ toast(MSG_CENTIMES, 'red'); g('ins-paye').focus(); return; }
  if (!gv('ins-depuis')){ toast('Choisissez le mois à partir duquel l\'écolage est dû', 'red'); g('ins-depuis').focus(); return; }
  if (Math.round(n0(gv('ins-paye'))) > 0 && refObligatoire(gv('ins-mode')) && !gv('ins-ref').trim()){ toast('Référence obligatoire pour un paiement ' + gv('ins-mode'), 'red'); g('ins-ref').focus(); return; }
  if (!parents.length && !confirm('Aucun parent ni téléphone renseigné. Continuer quand même ?')) return;
  // Doublon : même nom et prénom, quelles que soient les majuscules et les accents (ou nom et prénom inversés).
  const kn = cleNom(nom), kp = cleNom(prenom);
  const doublon = (db.eleves || []).find(e => (e.statut || 'Inscrit') === 'Inscrit' && ((cleNom(e.nom) === kn && cleNom(e.prenom) === kp) || (cleNom(e.nom) === kp && cleNom(e.prenom) === kn)));
  if (doublon && !confirm(`${nomEleve(doublon)} est déjà inscrit(e) en ${nomClasse(doublon.classeId)}. Inscrire quand même ${nom} ${prenom} ?`)) return;
  const age = ageInhabituel(naissance, classe);
  if (age && !confirm(`${prenom} ${nom} ${age}. Vérifiez la date de naissance et la classe. Inscrire quand même ?`)) return;
  const date = today(), eleve = { id: nid('EL'), matricule: prochainMatricule(), ...identite, classeId: classe.id, anneeId: annee().id, statut: 'Inscrit', nouveau: gv('ins-nouveau') === '1', dateInscription: date, reductions: reductionsFormulaire(), abonnements: [] };
  if (tardive) return envoyerDemandeInscription(eleve, classe);
  const charges = chargesFormulaire(eleve, date);
  document.querySelectorAll('#ins-services input[data-frais]:checked').forEach(cb => { const f = db.fraisAnnexes.find(x => x.id === cb.dataset.frais); if (f?.periodicite === 'mensuel') eleve.abonnements.push({ fraisId: f.id, depuis: gv('ins-depuis') }); });
  const montant = Math.round(n0(gv('ins-paye')));
  const total = charges.reduce((s, c) => s + c.montant, 0);
  if (montant > total){ toast('Le montant versé dépasse le total de l\'année (' + money(total) + ')', 'red'); return; }
  let paiement = null;
  const ok = await commitEcole(() => {
    db.eleves.push(eleve); db.charges.push(...charges);
    if (montant > 0){
      const ouvertes = charges.map(c => ({ ...c, paye: 0, reste: c.montant }));
      const { affectations } = EC.affecterPaiement(montant, EC.trierCharges(ouvertes));
      paiement = creerPaiement(eleve, montant, affectations, gv('ins-mode'), gv('ins-ref').trim(), date);
    }
  }, eleve.prenom + ' ' + eleve.nom + ' inscrit(e) en ' + classe.nom + ' · matricule ' + eleve.matricule);
  if (!ok) return;
  await enregistrerPhoto(eleve.id);
  closeM('m-inscription');
  if (paiement) imprimerRecu(paiement.id);
  openFiche(eleve.id);
}
// L'âge de l'élève (atteint dans l'année de la rentrée) est loin de l'âge habituel du niveau.
function ageInhabituel(naissance, classe){
  const n = EC.niveau(classe?.niveau); if (!naissance || !n?.age) return '';
  const an = Number(String(annee().debut || today()).slice(0, 4)), age = an - Number(naissance.slice(0, 4));
  return age < n.age - 2 || age > n.age + 6 ? `aura ${age} an${age > 1 ? 's' : ''} en ${an}, alors qu'en ${n.nom} les élèves ont habituellement ${n.age} ans` : '';
}
async function envoyerDemandeInscription(eleve, classe){
  Object.assign(eleve, { statut: EC.ATTENTE, demande: { nouveau: eleve.nouveau, depuisMois: gv('ins-depuis'), fraisIds: [...document.querySelectorAll('#ins-services input[data-frais]:checked')].map(c => c.dataset.frais), le: today(), par: CU?.label || '', parId: CU?.id } });
  if (!await commitEcole(() => db.eleves.push(eleve), 'Demande envoyée au directeur : ' + eleve.prenom + ' ' + eleve.nom + ' en ' + classe.nom)) return;
  await enregistrerPhoto(eleve.id); closeM('m-inscription'); openFiche(eleve.id);
}
async function enregistrerPhoto(id){
  if (insPhoto === undefined) return;
  try {
    if (insPhoto) await apiCall('PUT', '/ecole/photos/' + encodeURIComponent(id), { data: insPhoto });
    else await apiCall('DELETE', '/ecole/photos/' + encodeURIComponent(id));
    photoCache.set(id, insPhoto || null);
  } catch (e) { toast('Photo non enregistrée : ' + e.message, 'amber'); }
}
function creerPaiement(eleve, montant, affectations, mode, ref, date){
  const p = { id: nid('PA'), num: prochainRecu(), eleveId: eleve.id, date, montant, mode, ref, par: CU?.label || '', affectations };
  db.paiements.push(p);
  db.mouvements.unshift({ id: 'MV' + p.id, date, lib: 'Scolarité ' + p.num + ' — ' + nomEleve(eleve), type: 'in', montant, mode, paiementId: p.id });
  return p;
}

/* ── Fiche élève ── */
let ficheId = null;
async function openFiche(id){
  const e = eleveById(id); if (!e){ toast('Élève introuvable', 'red'); return; }
  ficheId = id;
  const classe = classeById(e.classeId), statut = e.statut || 'Inscrit';
  sg('fe-title', nomEleve(e) + ' — ' + (classe?.nom || ''));
  const parents = (e.parents || []).map(p => `<div class="fe-parent"><div><strong>${esc(p.nom || '—')}</strong> <span class="sec-sub">${esc(p.lien || '')}${p.profession ? ' · ' + esc(p.profession) : ''}</span><div class="mono sec-sub">${esc(p.tel || '')}${p.tel2 ? ' · ' + esc(p.tel2) : ''}</div></div>${p.tel ? boutonsMessage(p.tel, 'Bonjour ' + (p.nom || '') + ', ici l\'école ' + db.settings.nom + ' au sujet de ' + e.prenom + ' ' + e.nom + '. ') : ''}</div>`).join('') || '<div class="sec-sub">Aucun parent renseigné</div>';
  let finance = '';
  if (canFin()){
    const s = situation(e), paye = EC.payeParCharge(db.paiements);
    const charges = EC.trierCharges((db.charges || []).filter(c => c.eleveId === id && !c.annulee));
    const lignes = charges.map(c => { const p = Math.min(c.montant, paye.get(c.id) || 0), r = c.montant - p, retard = r > 0 && c.echeance <= today();
      return `<tr${retard ? ' class="row-late"' : ''}><td>${esc(c.libelle)}${c.remise ? `<div class="sec-sub txt-green">${esc(c.motifRemise || 'Réduction')} : −${money(c.remise)}</div>` : ''}</td><td>${esc(fmtDate(c.echeance))}</td><td class="mono">${money(c.montant)}</td><td class="mono">${p ? money(p) : '—'}</td><td>${r <= 0 ? '<span class="badge b-green">Payé</span>' : retard ? `<span class="badge b-red">${money(r)} en retard</span>` : `<span class="badge b-gray">${money(r)}</span>`}</td></tr>`; }).join('') || emptyR(5, 'Aucun frais');
    const paiements = (db.paiements || []).filter(p => p.eleveId === id).sort((a, b) => String(b.date).localeCompare(String(a.date))).map(p => `<tr${p.annule ? ' class="row-muted"' : ''}><td>${esc(fmtDate(p.date))}</td><td class="mono">${esc(p.num)}</td><td>${esc(p.mode)}${p.ref ? `<div class="sec-sub">${esc(p.ref)}</div>` : ''}</td><td class="mono">${money(p.montant)}${p.annule ? ` <span class="badge b-red">Annulé</span><div class="sec-sub">${esc(p.motifAnnulation || '')}</div>` : ''}</td><td><div style="display:flex;gap:5px"><button class="btn btn-outline btn-xs" onclick="imprimerRecu('${esc(p.id)}')">${icon('printer')} Reçu</button>${isDir() && !p.annule ? `<button class="btn btn-danger btn-xs" onclick="annulerPaiement('${esc(p.id)}')" title="Annuler ce paiement">×</button>` : ''}</div></td></tr>`).join('') || emptyR(5, 'Aucun paiement');
    const abonnements = (e.abonnements || []).map((a, i) => { const f = db.fraisAnnexes.find(x => x.id === a.fraisId); return `<div class="fe-abo"><span><strong>${esc(f?.nom || a.fraisId)}</strong> <span class="sec-sub">depuis ${esc(EC.labelMois(a.depuis))}${a.jusqua ? ' · arrêté après ' + esc(EC.labelMois(a.jusqua)) : ''}</span></span>${isDir() && !a.jusqua ? `<button class="btn btn-outline btn-xs" onclick="arreterAbonnement('${esc(id)}',${i})">Arrêter</button>` : ''}</div>`; }).join('') || '<div class="sec-sub">Aucun abonnement</div>';
    const reds = (e.reductions || []).map(r => `<span class="badge b-green">${esc(r.type)} : ${r.mode === 'montant' ? money(r.valeur) : esc(r.valeur) + ' %'} sur ${r.sur === 'tout' ? 'tous les frais' : 'l\'écolage'}</span>`).join(' ');
    finance = `
      <div class="ctd-grid" style="margin-top:14px">
        <div class="ctd-box"><span>Total de l'année</span><strong>${money(s.du)}</strong></div>
        <div class="ctd-box"><span>Payé</span><strong class="txt-green">${money(s.paye)}</strong></div>
        <div class="ctd-box ${s.echu > 0 ? 'due' : ''}"><span>En retard</span><strong>${money(s.echu)}</strong><em>${s.moisRetard ? s.moisRetard + ' mois d\'écolage' : 'Aucun retard'}</em></div>
        <div class="ctd-box"><span>Prochaine échéance</span><strong>${s.prochaine ? money(s.prochaine.reste) : '—'}</strong><em>${s.prochaine ? esc(s.prochaine.libelle) + ' · ' + esc(fmtDate(s.prochaine.echeance)) : 'Tout est réglé'}</em></div>
      </div>
      ${reds || e.derogation ? `<div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">${reds}${e.derogation ? '<span class="badge b-amber">Dérogation : bulletin autorisé malgré les impayés</span>' : ''}</div>` : ''}
      <div class="sec-subtitle">Frais de l'année</div>
      <div class="tbl-wrap fe-scroll"><table><thead><tr><th>Frais</th><th>Date limite</th><th>Montant</th><th>Payé</th><th>Situation</th></tr></thead><tbody>${lignes}</tbody></table></div>
      <div class="sec-subtitle">Paiements</div>
      <div class="tbl-wrap"><table><thead><tr><th>Date</th><th>Reçu</th><th>Mode</th><th>Montant</th><th></th></tr></thead><tbody>${paiements}</tbody></table></div>
      <div class="sec-subtitle">Cantine, transport <span>${canFin() ? `<button class="btn btn-outline btn-xs" onclick="openAbonnement('${esc(id)}')">+ Ajouter</button>` : ''}</span></div>${abonnements}`;
  }
  const actions = [];
  if (canEditFiche()) actions.push(`<button class="btn btn-outline" onclick="openInscription('${esc(id)}')">${icon('edit')} Modifier</button>`, `<button class="btn btn-outline" onclick="openChangerClasse('${esc(id)}')">Changer de classe</button>`);
  const enAttente = [EC.ATTENTE, EC.REFUSE].includes(statut);
  if (canExclure() && ['Inscrit', 'Exclu'].includes(statut)) actions.push(statut === 'Exclu' ? `<button class="btn btn-outline" onclick="openExclusion('${esc(id)}')">Réintégrer l'élève</button>` : `<button class="btn btn-danger" onclick="openExclusion('${esc(id)}')">Exclure</button>`);
  if (canFin() && !enAttente && (statut !== 'Exclu' || canExclure())) actions.push(`<button class="btn btn-outline" onclick="openStatutEleve('${esc(id)}')">Statut</button>`);
  if (isDir()) actions.push(`<button class="btn btn-outline" onclick="openReduction('${esc(id)}')">Réduction</button>`, `<button class="btn btn-outline" onclick="toggleDerogation('${esc(id)}')">${e.derogation ? 'Retirer la dérogation' : 'Dérogation impayés'}</button>`, `<button class="btn btn-outline" onclick="recalculerFrais('${esc(id)}')">Recalculer les frais à venir</button>`);
  if (canCom()) actions.push(`<button class="btn btn-outline" onclick="openConvocation({eleveId:'${esc(id)}',cible:'parent'})">Convoquer un parent</button>`, `<button class="btn btn-outline" onclick="openConvocation({eleveId:'${esc(id)}',cible:'eleve'})">Convoquer l'élève</button>`, `<button class="btn btn-outline" onclick="openNotification({eleveId:'${esc(id)}'})">${icon('send')} Notifier</button>`);
  if (canFin() && statut === 'Inscrit' && EC.espaceEleve(db, e)) actions.push(`<button class="btn btn-outline" onclick="openCodeEleve('${esc(id)}')">${icon('key')} Accès élève</button>`);
  const docs = `<button class="btn btn-outline" onclick="imprimerCertificat('${esc(id)}')">${icon('file')} Certificat de scolarité</button><button class="btn btn-outline" onclick="imprimerCartes(['${esc(id)}'])">${icon('card')} Carte scolaire</button>${canFin() ? `<button class="btn btn-outline" onclick="imprimerFicheInscription('${esc(id)}')">${icon('list')} Fiche d'inscription</button>` : ''}`;
  const d = e.demande, demande = !enAttente ? '' : `<div class="alert-box ${statut === EC.ATTENTE ? 'ab-amber' : 'ab-red'}" style="margin-bottom:12px;align-items:center"><span>${statut === EC.ATTENTE ? '⏳' : '✕'}</span><span style="flex:1"><strong>${statut === EC.ATTENTE ? 'Inscription en attente de l\'accord du directeur' : 'Inscription refusée par le directeur'}</strong><br>Demandée le ${esc(fmtDate(d?.le || ''))} par ${esc(d?.par || '—')}${d?.motif ? '. ' + esc(d.motif) : ''}</span>${statut === EC.ATTENTE && isDir() ? `<button class="btn btn-green btn-sm" onclick="approuverInscription('${esc(id)}')">Approuver</button><button class="btn btn-outline btn-sm" onclick="refuserInscription('${esc(id)}')">Refuser</button>` : statut === EC.REFUSE && canFin() ? `<button class="btn btn-outline btn-sm" onclick="redemanderInscription('${esc(id)}')">Demander de nouveau</button>` : ''}</div>`;
  g('fe-body').innerHTML = `${demande}
    <div class="fe-head">
      <div class="fe-photo" id="fe-photo"><span>${esc((e.prenom || '?')[0])}</span></div>
      <div class="fe-id">
        <div class="fe-name">${esc(e.nom)} ${esc(e.prenom)} <span class="badge ${badgeStatut(statut)}">${esc(statut)}</span>${e.nouveau ? ' <span class="badge b-blue">Nouveau</span>' : ''}</div>
        <div class="fe-meta"><span>Matricule <strong class="mono">${esc(e.matricule || '—')}</strong></span><span>Classe <strong>${esc(classe?.nom || '—')}</strong></span><span>${e.sexe === 'F' ? 'Née' : 'Né'} le <strong>${esc(fmtDate(e.dateNaissance || '') || '—')}</strong>${e.lieuNaissance ? ' à ' + esc(e.lieuNaissance) : ''}</span>${e.quartier ? `<span>Quartier <strong>${esc(e.quartier)}</strong></span>` : ''}<span>Inscrit(e) le <strong>${esc(fmtDate(e.dateInscription || ''))}</strong></span></div>
        <div class="fe-parents">${parents}</div>
      </div>
    </div>
    ${finance}
    ${suiviEleveHTML(e)}
    <div class="fe-docs">${docs}</div>
    <div class="modal-ftr fe-actions">${isDir() && !(db.paiements || []).some(p => p.eleveId === id) ? `<button class="btn btn-danger" onclick="supprimerEleve('${esc(id)}')">Supprimer</button>` : ''}<span style="flex:1"></span>${actions.join('')}${canFin() && statut === 'Inscrit' ? `<button class="btn btn-green" onclick="openEncaissement('${esc(id)}')">Encaisser</button>` : ''}</div>`;
  openM('m-eleve');
  const photo = await photoEleve(id);
  if (photo && ficheId === id && g('fe-photo')) g('fe-photo').innerHTML = `<img src="${esc(photo)}" alt="">`;
}
function supprimerEleve(id){
  const e = eleveById(id); if (!e) return;
  const recus = (db.paiements || []).filter(p => p.eleveId === id);
  if (recus.length){ toast(`${nomEleve(e)} a ${recus.length} reçu${recus.length > 1 ? 's' : ''} à son nom (${recus.slice(0, 3).map(p => p.num).join(', ')}${recus.length > 3 ? '…' : ''}) : sa fiche ne peut pas être supprimée. S'il a quitté l'école, changez son statut (Abandon, Transféré ou Sorti).`, 'red'); return; }
  confirmDo(`Supprimer définitivement ${nomEleve(e)} et ses frais ? (Possible seulement s'il n'a jamais payé.)`, async () => {
    const ok = await commitEcole(() => { db.eleves = db.eleves.filter(x => x.id !== id); db.charges = db.charges.filter(c => c.eleveId !== id); }, 'Élève supprimé');
    if (ok){ closeM('m-eleve'); try { await apiCall('DELETE', '/ecole/photos/' + encodeURIComponent(id)); } catch (_) {} }
  });
}

/* Petites fenêtres réutilisables */
function ecModal(title, body, onSave, label = 'Enregistrer'){
  sg('ec-title', title); g('ec-body').innerHTML = body;
  const btn = g('ec-ok'); btn.textContent = label; btn.onclick = onSave;
  openM('m-ec');
}
function openChangerClasse(id){
  const e = eleveById(id);
  ecModal('Changer de classe — ' + nomEleve(e), `<div class="fg"><label class="fl">Nouvelle classe</label><select class="fs" id="cc-classe"></select></div>${isDir() ? '<label class="sec-check"><input type="checkbox" id="cc-recalc" checked/> Recalculer les frais à venir non payés selon le tarif de la nouvelle classe</label>' : '<div class="sec-sub">Si le tarif change, la direction pourra recalculer les frais à venir.</div>'}`, async () => {
    const classeId = gv('cc-classe'); if (!classeId || classeId === e.classeId){ closeM('m-ec'); return; }
    const recalc = isDir() && g('cc-recalc')?.checked;
    const ok = await commitEcole(() => { e.classeId = classeId; if (recalc) recalculer(e); }, nomEleve(e) + ' passe en ' + nomClasse(classeId));
    if (ok){ closeM('m-ec'); openFiche(id); }
  });
  remplirSelectClasses(g('cc-classe'), { places: true, valeur: e.classeId });
}
function openStatutEleve(id){
  const e = eleveById(id);
  ecModal('Statut — ' + nomEleve(e), `<div class="fg"><label class="fl">Statut</label><select class="fs" id="st-statut">${EC.STATUTS_ELEVE.filter(s => ![EC.ATTENTE, EC.REFUSE].includes(s) && (s !== 'Exclu' || canExclure())).map(s => `<option${(e.statut || 'Inscrit') === s ? ' selected' : ''}>${s}</option>`).join('')}</select></div><div class="fg"><label class="fl">Date et motif</label><input class="fi" id="st-motif" value="${esc(e.motifStatut || '')}" placeholder="Ex. transfert vers le lycée Victor Augagneur"/></div><div class="sec-sub">Un élève transféré, sorti ou exclu n'apparaît plus dans les listes de classe ni dans les impayés. Ses frais restent consultables dans sa fiche.</div>`, async () => {
    const statut = gv('st-statut'), motif = gv('st-motif').trim(), retour = statut === 'Inscrit' && (e.statut || 'Inscrit') !== 'Inscrit' && doitDemander();
    const ok = await commitEcole(() => {
      const x = eleveById(id); x.statut = retour ? EC.ATTENTE : statut; x.motifStatut = motif; x.dateStatut = today();
      if (retour) x.demande = { sansFrais: true, motif: 'Retour dans l\'école' + (motif ? ' : ' + motif : ''), le: today(), par: CU?.label || '', parId: CU?.id };
    }, retour ? 'Retour envoyé au directeur pour accord' : 'Statut enregistré');
    if (ok){ closeM('m-ec'); openFiche(id); }
  });
}
/* Exclusion et retour : le directeur et le censeur général. */
function openExclusion(id){
  const e = eleveById(id), exclu = e.statut === 'Exclu';
  ecModal((exclu ? 'Réintégrer ' : 'Exclure ') + nomEleve(e), `${exclu ? `<div class="sec-sub" style="margin-bottom:10px">Exclu(e) le ${esc(fmtDate(e.dateStatut || ''))}${e.motifStatut ? ' : ' + esc(e.motifStatut) : ''}</div>` : '<div class="alert-box ab-amber" style="margin-bottom:12px"><span>⚠</span><span>L\'élève quitte les listes de classe, l\'appel et les notes. La famille n\'a plus accès à son espace. Sa fiche et ses frais restent consultables.</span></div>'}<div class="fg"><label class="fl" for="xc-motif">Motif de la décision *</label><textarea class="fi" rows="3" id="xc-motif"></textarea></div>`, async () => {
    const motif = gv('xc-motif').trim(); if (!motif){ toast('Écrivez le motif de la décision', 'red'); return; }
    if (await commitEcole(() => { const x = eleveById(id); x.statut = exclu ? 'Inscrit' : 'Exclu'; x.motifStatut = motif + ' (décision de ' + (CU?.label || '') + ')'; x.dateStatut = today(); }, exclu ? 'Élève réintégré(e)' : 'Élève exclu(e)')){ closeM('m-ec'); openFiche(id); }
  }, exclu ? 'Réintégrer' : 'Exclure');
}
/* Inscriptions tardives : la décision du directeur. */
const ficheOuverte = () => g('m-eleve')?.classList.contains('open');
async function approuverInscription(id){
  const e = eleveById(id), c = classeById(e.classeId), n = effectif(e.classeId);
  if (c?.capacite && n >= c.capacite && !confirm(`La ${c.nom} est complète (${n}/${c.capacite}). Accepter quand même ${nomEleve(e)} ?`)) return;
  if (await commitEcole(() => EC.approuverInscription(db, id, { aujourdhui: today(), idGen: () => nid('CH'), par: CU?.label || '' }), nomEleve(e) + ' est inscrit(e) en ' + nomClasse(e.classeId)) && ficheOuverte()) openFiche(id);
}
function refuserInscription(id){
  ecModal('Refuser l\'inscription de ' + nomEleve(eleveById(id)), '<div class="fg"><label class="fl" for="ri-motif">Raison, visible par le secrétariat *</label><textarea class="fi" rows="3" id="ri-motif"></textarea></div>', async () => {
    const motif = gv('ri-motif').trim(); if (!motif){ toast('Écrivez la raison du refus', 'red'); return; }
    const ok = await commitEcole(() => { const e = eleveById(id); e.statut = EC.REFUSE; e.demande = { ...(e.demande || {}), motif, decision: 'Refusée', decidePar: CU?.label || '', decideLe: today() }; }, 'Inscription refusée');
    if (ok){ closeM('m-ec'); if (ficheOuverte()) openFiche(id); }
  }, 'Refuser');
}
async function redemanderInscription(id){
  if (await commitEcole(() => { const e = eleveById(id); e.statut = EC.ATTENTE; e.demande = { ...(e.demande || {}), motif: 'Nouvelle demande. Refus précédent : ' + (e.demande?.motif || ''), le: today(), par: CU?.label || '', parId: CU?.id }; }, 'Nouvelle demande envoyée au directeur')) openFiche(id);
}
function openReduction(id){
  const e = eleveById(id), r = (e.reductions || [])[0] || {};
  ecModal('Réduction — ' + nomEleve(e), `<div class="frow ec-frow"><div class="fg"><label class="fl">Type</label><select class="fs" id="rd-type"><option value="">Aucune réduction</option>${EC.TYPES_REDUCTION.map(t => `<option${r.type === t ? ' selected' : ''}>${t}</option>`).join('')}</select></div><div class="fg"><label class="fl">Valeur</label><div class="sec-inline"><input class="fi" type="number" min="0" id="rd-val" value="${esc(r.valeur ?? '')}"/><select class="fs" id="rd-mode" style="max-width:90px"><option value="pct"${r.mode !== 'montant' ? ' selected' : ''}>%</option><option value="montant"${r.mode === 'montant' ? ' selected' : ''}>FCFA</option></select></div></div><div class="fg"><label class="fl">Sur</label><select class="fs" id="rd-sur"><option value="ecolage"${r.sur !== 'tout' ? ' selected' : ''}>L'écolage</option><option value="tout"${r.sur === 'tout' ? ' selected' : ''}>Tous les frais</option></select></div></div><label class="sec-check"><input type="checkbox" id="rd-recalc" checked/> Appliquer aux frais à venir, même s'ils sont déjà payés en partie</label><div class="sec-sub">Les frais dont la date limite est passée gardent leur montant.</div>`, async () => {
    const type = gv('rd-type'), val = n0(gv('rd-val')); let r = null;
    const ok = await commitEcole(() => { e.reductions = type && val > 0 ? [{ type, mode: gv('rd-mode'), valeur: val, sur: gv('rd-sur') }] : []; r = g('rd-recalc').checked ? recalculer(e) : null; });
    if (ok){ toast('Réduction enregistrée' + bilanRecalcul(r), r?.inchanges.length ? 'amber' : 'green'); closeM('m-ec'); openFiche(id); }
  });
}
/* Recalcule les frais non échus selon le tarif et les réductions actuels. Un frais déjà payé en partie
   peut baisser (réduction accordée en cours de mois), jamais sous ce qui est déjà payé ni à la hausse. */
function recalculer(e){
  const classe = classeById(e.classeId), paye = EC.payeParCharge(db.paiements), frais = EC.fraisNiveau(db.bareme, classe?.niveau);
  let n = 0; const inchanges = [];
  db.charges.forEach((c, i) => {
    if (c.eleveId !== e.id || c.annulee || c.echeance <= today()) return;
    let brut = c.montantBrut;
    if (c.categorie === 'ecolage') brut = frais.ecolage;
    else if (c.fraisId){ const f = db.fraisAnnexes.find(x => x.id === c.fraisId); if (f && f.periodicite === 'mensuel') brut = f.montant; }
    const maj = EC.nouvelleCharge({ ...c, montantBrut: brut, reductions: e.reductions || [] });
    if (maj.montant === c.montant && maj.remise === c.remise) return;
    const dejaPaye = paye.get(c.id) || 0;
    if (dejaPaye > 0 && (maj.montant > c.montant || maj.montant < dejaPaye)){ inchanges.push(c.libelle); return; }
    db.charges[i] = maj; n++;
  });
  return { n, inchanges };
}
const bilanRecalcul = r => !r ? '' : ` · ${r.n} frais à venir recalculé${r.n > 1 ? 's' : ''}` + (r.inchanges.length ? ` · inchangé${r.inchanges.length > 1 ? 's' : ''} car déjà payé${r.inchanges.length > 1 ? 's' : ''} : ${r.inchanges.slice(0, 3).join(', ')}${r.inchanges.length > 3 ? '…' : ''}` : '');
async function recalculerFrais(id){
  const e = eleveById(id); let r = null;
  const ok = await commitEcole(() => { r = recalculer(e); });
  if (ok){ toast(r.n || r.inchanges.length ? 'Recalcul terminé' + bilanRecalcul(r) : 'Aucun frais à recalculer', r.n && !r.inchanges.length ? 'green' : 'amber'); openFiche(id); }
}
async function toggleDerogation(id){
  const e = eleveById(id);
  const ok = await commitEcole(() => { if (e.derogation) delete e.derogation; else e.derogation = { date: today(), par: CU?.label || '' }; }, e.derogation ? 'Dérogation retirée' : 'Dérogation accordée');
  if (ok) openFiche(id);
}
function openAbonnement(id){
  const e = eleveById(id), mois = EC.moisDeLAnnee(annee()), courant = today().slice(0, 7);
  const frais = (db.fraisAnnexes || []).filter(f => f.actif !== false);
  ecModal('Ajouter un frais — ' + nomEleve(e), `<div class="fg"><label class="fl">Frais</label><select class="fs" id="ab-frais" onchange="g('ab-mois-wrap').style.display=(db.fraisAnnexes.find(f=>f.id===this.value)?.periodicite==='mensuel')?'':'none'">${frais.map(f => `<option value="${esc(f.id)}">${esc(f.nom)} — ${money(f.montant)}${f.periodicite === 'mensuel' ? ' / mois' : ''}</option>`).join('')}</select></div><div class="fg" id="ab-mois-wrap"><label class="fl">À partir de</label><select class="fs" id="ab-mois">${mois.map(m => `<option value="${m.cle}"${m.cle === courant ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select></div>`, async () => {
    const f = db.fraisAnnexes.find(x => x.id === gv('ab-frais')); if (!f) return;
    const depuis = gv('ab-mois');
    if (f.periodicite === 'mensuel' && (e.abonnements || []).some(a => a.fraisId === f.id && !a.jusqua)){ toast('Cet élève est déjà abonné à ' + f.nom, 'amber'); return; }
    const ok = await commitEcole(() => {
      db.charges.push(...EC.chargesFrais({ eleve: e, frais: f, annee: annee(), depuisMois: depuis, date: today(), idGen: () => nid('CH') }));
      if (f.periodicite === 'mensuel'){ e.abonnements = e.abonnements || []; e.abonnements.push({ fraisId: f.id, depuis }); }
    }, f.nom + ' ajouté');
    if (ok){ closeM('m-ec'); openFiche(id); }
  });
  g('ab-frais').dispatchEvent(new Event('change'));
}
function arreterAbonnement(id, index){
  const e = eleveById(id), a = e.abonnements[index], f = db.fraisAnnexes.find(x => x.id === a.fraisId), mois = EC.moisDeLAnnee(annee()).filter(m => m.cle >= a.depuis);
  ecModal('Arrêter ' + (f?.nom || '') + ' — ' + nomEleve(e), `<div class="fg"><label class="fl">Dernier mois facturé</label><select class="fs" id="ar-mois">${mois.map(m => `<option value="${m.cle}"${m.cle === today().slice(0, 7) ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select></div><div class="sec-sub">Les mois suivants non payés sont annulés.</div>`, async () => {
    const fin = gv('ar-mois'), paye = EC.payeParCharge(db.paiements);
    const ok = await commitEcole(() => { a.jusqua = fin; db.charges.forEach(c => { if (c.eleveId === id && c.fraisId === a.fraisId && c.mois > fin && !(paye.get(c.id) > 0)) c.annulee = true; }); }, 'Abonnement arrêté');
    if (ok){ closeM('m-ec'); openFiche(id); }
  });
}
function annulerPaiement(paiementId){
  const p = db.paiements.find(x => x.id === paiementId); if (!p) return;
  ecModal('Annuler le reçu ' + p.num, `<div class="alert-box ab-amber" style="margin-bottom:12px"><span>⚠</span><span>Le paiement de ${money(p.montant)} du ${esc(fmtDate(p.date))} sera annulé et retiré de la trésorerie. Le reçu reste visible, marqué « Annulé ».</span></div><div class="fg"><label class="fl">Motif *</label><input class="fi" id="ap-motif" placeholder="Erreur de saisie, chèque rejeté…"/></div>`, async () => {
    const motif = gv('ap-motif').trim(); if (!motif){ toast('Indiquez le motif', 'red'); return; }
    const ok = await commitEcole(() => { p.annule = true; p.annuleLe = today(); p.annulePar = CU?.label || ''; p.motifAnnulation = motif; db.mouvements = db.mouvements.filter(m => m.paiementId !== p.id); }, 'Reçu ' + p.num + ' annulé');
    if (ok){ closeM('m-ec'); if (g('m-eleve')?.classList.contains('open')) openFiche(p.eleveId); }
  }, 'Annuler le paiement');
}

/* ════════════════ ENCAISSEMENT ════════════════ */
let encEleveId = null;
function openEncaissement(eleveId){
  ensureEcole();
  const opts = actifs().map(e => `<option value="${esc(nomEleve(e) + ' — ' + nomClasse(e.classeId) + ' — ' + (e.matricule || ''))}">`).join('');
  g('enc-eleves-list').innerHTML = opts;
  g('enc-mode').innerHTML = EC.MODES_PAIEMENT.map(m => `<option>${esc(m)}</option>`).join('');
  g('enc-date').value = today(); g('enc-ref').value = ''; g('enc-montant').value = '';
  const e = eleveId ? eleveById(eleveId) : null;
  g('enc-eleve').value = e ? nomEleve(e) + ' — ' + nomClasse(e.classeId) + ' — ' + (e.matricule || '') : '';
  encEleveId = e ? e.id : null;
  renderEncaissementEleve(true);
  openM('m-encaisser');
  setTimeout(() => (e ? g('enc-montant') : g('enc-eleve'))?.focus(), 60);
}
function pickEncaissementEleve(){
  const v = gv('enc-eleve');
  const e = actifs().find(x => nomEleve(x) + ' — ' + nomClasse(x.classeId) + ' — ' + (x.matricule || '') === v) || actifs().find(x => x.matricule && x.matricule.toLowerCase() === v.trim().toLowerCase());
  encEleveId = e ? e.id : null; renderEncaissementEleve(true);
}
function renderEncaissementEleve(resetMontant){
  const box = g('enc-situation'), e = encEleveId ? eleveById(encEleveId) : null;
  if (!e){ box.innerHTML = '<div class="sec-sub" style="margin-bottom:12px">Choisissez l\'élève pour voir ce qu\'il doit.</div>'; g('enc-repartition').innerHTML = ''; return; }
  const s = situation(e), ouvertes = EC.chargesOuvertes(e.id, db.charges, db.paiements);
  box.innerHTML = `<div class="enc-sit"><span>Reste en retard <strong class="${s.echu > 0 ? 'txt-red' : ''}">${money(s.echu)}</strong></span><span>Reste sur l'année <strong>${money(s.reste)}</strong></span></div>
    <div class="fl" style="margin:10px 0 6px">Frais à payer <span class="sec-sub">— cochez pour choisir ce que le parent paie ; sinon, le plus ancien est payé en premier</span></div>
    <div class="enc-charges">${ouvertes.map(c => `<label class="enc-charge${c.echeance <= today() ? ' late' : ''}"><input type="checkbox" value="${esc(c.id)}" onchange="encChoixChange()"/><span>${esc(c.libelle)}<em>${esc(fmtDate(c.echeance))}</em></span><strong>${money(c.reste)}</strong></label>`).join('') || '<div class="sec-sub">Tous les frais sont payés.</div>'}</div>`;
  if (resetMontant) g('enc-montant').value = s.echu > 0 ? String(s.echu) : '';
  updateEncaissement();
}
function encChoixChange(){
  const ids = [...document.querySelectorAll('#enc-situation input:checked')].map(i => i.value);
  if (ids.length){ const ouvertes = EC.chargesOuvertes(encEleveId, db.charges, db.paiements); g('enc-montant').value = String(ouvertes.filter(c => ids.includes(c.id)).reduce((s, c) => s + c.reste, 0)); }
  updateEncaissement();
}
function repartitionEncaissement(){
  const montant = Math.round(n0(gv('enc-montant'))), ids = [...document.querySelectorAll('#enc-situation input:checked')].map(i => i.value);
  const ouvertes = EC.chargesOuvertes(encEleveId, db.charges, db.paiements);
  // Si les frais cochés ne suffisent pas, le surplus va aux autres frais, du plus ancien au plus récent.
  const premier = EC.affecterPaiement(montant, ouvertes, ids);
  if (premier.nonAffecte > 0 && ids.length){
    const restantes = ouvertes.filter(c => !ids.includes(c.id));
    const second = EC.affecterPaiement(premier.nonAffecte, restantes);
    return { montant, affectations: [...premier.affectations, ...second.affectations], nonAffecte: second.nonAffecte, ouvertes };
  }
  return { montant, ...premier, ouvertes };
}
function updateEncaissement(){
  const box = g('enc-repartition'); if (!encEleveId){ box.innerHTML = ''; return; }
  const { montant, affectations, nonAffecte, ouvertes } = repartitionEncaissement();
  if (!montant){ box.innerHTML = ''; return; }
  box.innerHTML = `<div class="enc-rep"><div class="fl">Ce paiement règle :</div>${affectations.map(a => { const c = ouvertes.find(x => x.id === a.chargeId); return `<div><span>${esc(c.libelle)}</span><span>${money(a.montant)} ${a.montant >= c.reste ? '<span class="badge b-green">soldé</span>' : `<span class="badge b-amber">reste ${money(c.reste - a.montant)}</span>`}</span></div>`; }).join('')}
    ${nonAffecte > 0 ? `<div class="txt-red"><span>Montant en trop</span><span>${money(nonAffecte)}</span></div>` : ''}<div class="enc-lettres">${esc(enLettres(montant))} francs CFA</div></div>`;
}
async function saveEncaissement(){
  const e = encEleveId ? eleveById(encEleveId) : null; if (!e){ toast('Choisissez l\'élève', 'red'); return; }
  if (aDesCentimes(gv('enc-montant'))){ toast(MSG_CENTIMES, 'red'); g('enc-montant').focus(); return; }
  const { montant, affectations, nonAffecte } = repartitionEncaissement();
  if (montant <= 0){ toast('Indiquez le montant reçu', 'red'); return; }
  if (nonAffecte > 0){ toast('Le montant dépasse ce que l\'élève doit sur l\'année de ' + money(nonAffecte), 'red'); return; }
  if (refObligatoire(gv('enc-mode')) && !gv('enc-ref').trim()){ toast('Référence obligatoire pour un paiement ' + gv('enc-mode') + ' (n° de transaction, de bordereau ou de chèque)', 'red'); g('enc-ref').focus(); return; }
  let p = null;
  const ok = await commitEcole(() => { p = creerPaiement(e, montant, affectations, gv('enc-mode'), gv('enc-ref').trim(), gv('enc-date') || today()); }, 'Paiement de ' + money(montant) + ' enregistré');
  if (!ok) return;
  closeM('m-encaisser');
  imprimerRecu(p.id);
  if (g('m-eleve')?.classList.contains('open') && ficheId === e.id) openFiche(e.id);
}

/* ════════════════ FRAIS & PAIEMENTS ════════════════ */
let scolTab = 'encaissements';
function switchScolTab(tab){
  if (!canFin()) return;
  scolTab = tab;
  ['encaissements', 'impayes', 'recouvrement', 'tarifs'].forEach(t => { g('sc-tab-' + t)?.classList.toggle('on', t === tab); const p = g('sc-pane-' + t); if (p) p.style.display = t === tab ? '' : 'none'; });
  ensureEcole();
  ({ encaissements: renderEncaissements, impayes: renderImpayes, recouvrement: renderRecouvrement, tarifs: renderTarifs })[tab]();
}
function renderEncaissements(){
  const du = g('sc-du'), au = g('sc-au');
  if (!du.value) du.value = today().slice(0, 8) + '01'; if (!au.value) au.value = today();
  const mode = g('sc-mode'); if (!mode.options.length) mode.innerHTML = '<option value="">Tous les modes</option>' + EC.MODES_PAIEMENT.map(m => `<option>${esc(m)}</option>`).join('');
  const q = (gv('sc-q') || '').toLocaleLowerCase('fr');
  const liste = (db.paiements || []).filter(p => p.date >= du.value && p.date <= au.value && (!mode.value || p.mode === mode.value) && (!q || (p.num + ' ' + nomEleve(eleveById(p.eleveId))).toLocaleLowerCase('fr').includes(q)))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.num).localeCompare(String(a.num)));
  const valides = liste.filter(p => !p.annule), total = valides.reduce((s, p) => s + p.montant, 0);
  const parMode = {}; valides.forEach(p => parMode[p.mode] = (parMode[p.mode] || 0) + p.montant);
  g('sc-totaux').innerHTML = `<div class="ec-total main"><span>Total encaissé</span><strong>${money(total)}</strong><em>${valides.length} reçu${valides.length > 1 ? 's' : ''}</em></div>` + Object.entries(parMode).map(([m, v]) => `<div class="ec-total"><span>${esc(m)}</span><strong>${money(v)}</strong></div>`).join('');
  const rows = liste.map(p => { const e = eleveById(p.eleveId); return `<tr${p.annule ? ' class="row-muted"' : ''}><td>${esc(fmtDate(p.date))}</td><td class="mono">${esc(p.num)}${p.annule ? ' <span class="badge b-red">Annulé</span>' : ''}</td><td class="bold"><a href="#" onclick="openFiche('${esc(p.eleveId)}');return false">${esc(nomEleve(e))}</a></td><td>${esc(nomClasse(e?.classeId))}</td><td>${esc(p.mode)}</td><td class="mono">${money(p.montant)}</td><td>${p.par === 'Espace parents' ? '<span class="badge b-purple" title="Payé par le parent depuis son espace">Espace parents</span>' : esc(p.par || '')}</td><td><div style="display:flex;gap:5px"><button class="btn btn-outline btn-xs" onclick="imprimerRecu('${esc(p.id)}')">${icon('printer')}</button>${isDir() && !p.annule ? `<button class="btn btn-danger btn-xs" onclick="annulerPaiement('${esc(p.id)}')" title="Annuler">×</button>` : ''}</div></td></tr>`; });
  renderPaginatedTable('t-encaissements', rows, 'Aucun encaissement sur cette période', 8);
}
function listeImpayes(seuil, classe, q){
  const situer = situations();
  return actifs().map(e => ({ e, s: situer(e) })).filter(({ e, s }) => s.echu > 0 && (seuil === 0 || s.moisRetard >= seuil) && (!classe || e.classeId === classe) && (!q || [e.nom, e.prenom, ...(e.parents || []).flatMap(p => [p.nom, p.tel])].join(' ').toLocaleLowerCase('fr').includes(q)))
    .sort((a, b) => b.s.echu - a.s.echu);
}
function renderImpayes(){
  remplirSelectClasses(g('im-classe'), { tous: true });
  const seuil = Number(gv('im-seuil') || 1), liste = listeImpayes(seuil, gv('im-classe'), (gv('im-q') || '').toLocaleLowerCase('fr'));
  const total = liste.reduce((s, x) => s + x.s.echu, 0);
  g('im-totaux').innerHTML = `<div class="ec-total main bad"><span>Reste échu</span><strong>${money(total)}</strong><em>${liste.length} élève${liste.length > 1 ? 's' : ''}</em></div>`;
  const rows = liste.map(({ e, s }) => { const p = parentPrincipal(e); return `<tr>
    <td class="bold"><a href="#" onclick="openFiche('${esc(e.id)}');return false">${esc(nomEleve(e))}</a>${e.derogation ? ' <span class="badge b-amber">Dérogation</span>' : ''}</td>
    <td>${esc(nomClasse(e.classeId))}</td><td>${p ? esc(p.nom || '') + `<div class="sec-sub mono">${esc(p.tel || '')}</div>` : '—'}</td>
    <td>${s.moisRetard ? `<span class="badge ${s.moisRetard >= 3 ? 'b-red' : 'b-amber'}">${s.moisRetard} mois</span>` : '—'}</td>
    <td class="mono bold txt-red">${money(s.echu)}</td><td class="mono">${money(s.reste)}</td>
    <td><div style="display:flex;gap:5px;align-items:center">${p?.tel ? boutonsMessage(p.tel, messageRappel(e)) : '<span class="sec-sub">Pas de téléphone</span>'}<button class="btn btn-green btn-xs" onclick="openEncaissement('${esc(e.id)}')">Encaisser</button></div></td></tr>`; });
  renderPaginatedTable('t-impayes', rows, 'Aucun impayé 🎉', 7);
}
function renderRecouvrement(){
  const t = today(), tot = EC.recouvrement(db, t, e => (e.statut || 'Inscrit') === 'Inscrit');
  g('rc-totaux').innerHTML = `<div class="ec-total main"><span>Taux de recouvrement à ce jour</span><strong>${tot.taux} %</strong><em>${money(tot.encaisseEchu)} sur ${money(tot.attenduEchu)}</em></div><div class="ec-total bad"><span>Reste échu</span><strong>${money(tot.resteEchu)}</strong></div><div class="ec-total"><span>Attendu sur l'année</span><strong>${money(tot.attenduTotal)}</strong></div><div class="ec-total"><span>Encaissé au total</span><strong>${money(tot.encaisse)}</strong><em>y compris les mois payés d'avance</em></div>`;
  g('t-recouvrement').innerHTML = classesTriees().map(c => { const r = EC.recouvrement(db, t, e => e.classeId === c.id && (e.statut || 'Inscrit') === 'Inscrit'); const color = r.taux >= 85 ? '#16a34a' : r.taux >= 60 ? '#f59e0b' : '#ef4444';
    return `<tr><td class="bold">${esc(c.nom)}</td><td>${effectif(c.id)}</td><td class="mono">${money(r.attenduEchu)}</td><td class="mono txt-green">${money(r.encaisseEchu)}</td><td class="mono ${r.resteEchu ? 'txt-red' : ''}">${money(r.resteEchu)}</td><td style="min-width:130px"><div class="prog"><div class="prog-f" style="width:${Math.min(100, r.taux)}%;background:${color}"></div></div><div class="sec-sub">${r.taux} %</div></td><td class="mono">${money(r.attenduTotal)}</td></tr>`; }).join('') || emptyR(7, 'Aucune classe');
  const parMois = {}; (db.paiements || []).filter(p => !p.annule).forEach(p => { const k = String(p.date).slice(0, 7); parMois[k] = (parMois[k] || 0) + p.montant; });
  const cles = Object.keys(parMois).sort(), max = Math.max(1, ...Object.values(parMois));
  g('rc-mois').innerHTML = cles.map(k => `<div class="ec-bar"><span>${esc(EC.labelMois(k))}</span><div class="ec-bar-track"><div style="width:${Math.round(parMois[k] / max * 100)}%"></div></div><strong>${money(parMois[k])}</strong></div>`).join('') || '<div class="sec-empty">Aucun encaissement</div>';
}
function renderTarifs(){
  const dis = isDir() ? '' : ' disabled';
  const mois = EC.moisDeLAnnee(annee()).length;
  g('t-bareme').innerHTML = EC.NIVEAUX.map(n => { const f = EC.fraisNiveau(db.bareme, n.code); return `<tr data-niveau="${esc(n.code)}"><td class="bold">${esc(n.nom)}</td><td>${esc(n.cycle)}</td><td><input class="fi" type="number" min="0" data-f="inscription" value="${f.inscription}"${dis} oninput="majTotalBareme(this)"/></td><td><input class="fi" type="number" min="0" data-f="reinscription" value="${f.reinscription}"${dis}/></td><td><input class="fi" type="number" min="0" data-f="ecolage" value="${f.ecolage}"${dis} oninput="majTotalBareme(this)"/></td><td class="mono" data-f="total">${money(f.inscription + f.ecolage * mois)}</td></tr>`; }).join('');
  g('t-annexes').innerHTML = (db.fraisAnnexes || []).map((f, i) => { const abonnes = f.periodicite === 'mensuel' ? actifs().filter(e => (e.abonnements || []).some(a => a.fraisId === f.id && !a.jusqua)).length : actifs().filter(e => db.charges.some(c => c.eleveId === e.id && c.fraisId === f.id && !c.annulee)).length;
    return `<tr${f.actif === false ? ' class="row-muted"' : ''}><td class="bold">${esc(f.nom)}</td><td><span class="badge b-blue">${esc(EC.CATEGORIES_FRAIS[f.categorie] || f.categorie)}</span></td><td>${f.periodicite === 'mensuel' ? 'Chaque mois' : 'Une fois'}</td><td class="mono">${money(f.montant)}</td><td>${abonnes}</td><td>${isDir() ? `<button class="btn btn-outline btn-xs" onclick="openFraisAnnexe(${i})">${icon('edit')} Modifier</button>` : ''}</td></tr>`; }).join('') || emptyR(6, 'Aucun frais');
}
function majTotalBareme(input){ const tr = input.closest('tr'), mois = EC.moisDeLAnnee(annee()).length; tr.querySelector('[data-f=total]').textContent = money(n0(tr.querySelector('[data-f=inscription]').value) + n0(tr.querySelector('[data-f=ecolage]').value) * mois); }
async function saveBareme(){
  const bareme = {}, LIB = { inscription: 'l\'inscription', reinscription: 'la réinscription', ecolage: 'l\'écolage' };
  let erreur = '';
  g('t-bareme').querySelectorAll('tr[data-niveau]').forEach(tr => { const nv = EC.niveau(tr.dataset.niveau)?.nom || tr.dataset.niveau; bareme[tr.dataset.niveau] = Object.fromEntries(['inscription', 'reinscription', 'ecolage'].map(k => {
    const v = n0(tr.querySelector(`[data-f=${k}]`).value);
    if (!erreur && v < 0) erreur = 'Montant négatif pour ' + LIB[k] + ' en ' + nv + ' : un tarif ne peut pas être négatif';
    else if (!erreur && aDesCentimes(v)) erreur = MSG_CENTIMES + ' (' + LIB[k] + ' en ' + nv + ')';
    return [k, Math.round(v)];
  })); });
  if (erreur){ toast(erreur, 'red'); return; }
  await commitEcole(() => { db.bareme = bareme; db.reglagesEcole.tarifsVerifies = true; }, 'Barème enregistré');
  renderSetupGuide();
}
function openFraisAnnexe(i = -1){
  const f = i >= 0 ? db.fraisAnnexes[i] : { nom: '', categorie: 'cantine', periodicite: 'mensuel', montant: '', actif: true };
  ecModal(i >= 0 ? 'Modifier le frais' : 'Nouveau frais', `<div class="fg"><label class="fl">Nom *</label><input class="fi" id="fa-nom" value="${esc(f.nom)}" placeholder="Cantine, Transport — zone Tié-Tié, Sortie pédagogique…"/></div>
    <div class="frow ec-frow"><div class="fg"><label class="fl">Catégorie</label><select class="fs" id="fa-cat">${Object.entries(EC.CATEGORIES_FRAIS).filter(([k]) => !['inscription', 'reinscription', 'ecolage'].includes(k)).map(([k, v]) => `<option value="${k}"${f.categorie === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
    <div class="fg"><label class="fl">Périodicité</label><select class="fs" id="fa-per"><option value="mensuel"${f.periodicite === 'mensuel' ? ' selected' : ''}>Chaque mois (abonnement)</option><option value="unique"${f.periodicite !== 'mensuel' ? ' selected' : ''}>Une fois</option></select></div>
    <div class="fg"><label class="fl">Montant (FCFA) *</label><input class="fi" type="number" min="0" id="fa-montant" value="${esc(f.montant)}"/></div></div>
    <label class="sec-check"><input type="checkbox" id="fa-actif"${f.actif !== false ? ' checked' : ''}/> Proposé à l'inscription et dans les fiches</label>`, async () => {
    const nom = gv('fa-nom').trim(), montant = Math.round(n0(gv('fa-montant'))); if (!nom || montant <= 0){ toast('Nom et montant requis', 'red'); return; }
    if (aDesCentimes(gv('fa-montant'))){ toast(MSG_CENTIMES, 'red'); return; }
    const data = { ...f, id: f.id || nid('FA'), nom, categorie: gv('fa-cat'), periodicite: gv('fa-per'), montant, actif: g('fa-actif').checked };
    const ok = await commitEcole(() => { if (i >= 0) db.fraisAnnexes[i] = data; else db.fraisAnnexes.push(data); }, 'Frais enregistré');
    if (ok) closeM('m-ec');
  });
}
function openFacturerClasse(){
  const uniques = (db.fraisAnnexes || []).filter(f => f.actif !== false && f.periodicite !== 'mensuel');
  ecModal('Facturer une classe', `<div class="alert-box ab-blue" style="margin-bottom:12px"><span>ℹ</span><span>Ajoute un frais unique (examen blanc, sortie, fête…) à tous les élèves inscrits des classes choisies.</span></div>
    <div class="frow ec-frow"><div class="fg"><label class="fl">Frais</label><select class="fs" id="fc-frais" onchange="const f=db.fraisAnnexes.find(x=>x.id===this.value);if(f){g('fc-lib').value=f.nom;g('fc-montant').value=f.montant}">${uniques.map(f => `<option value="${esc(f.id)}">${esc(f.nom)}</option>`).join('')}<option value="">Autre (libellé libre)</option></select></div>
    <div class="fg"><label class="fl">Libellé *</label><input class="fi" id="fc-lib"/></div><div class="fg"><label class="fl">Montant (FCFA) *</label><input class="fi" type="number" min="1" id="fc-montant"/></div><div class="fg"><label class="fl">Date limite</label><input class="fi" type="date" id="fc-date" value="${EC.addDays(today(), 14)}"/></div></div>
    <div class="fl">Classes</div><div class="lot-grid">${classesTriees().map(c => `<label class="sec-check"><input type="checkbox" value="${esc(c.id)}" class="fc-cl"/> ${esc(c.nom)} <span class="sec-sub">(${effectif(c.id)})</span></label>`).join('')}</div>`, async () => {
    const lib = gv('fc-lib').trim(), montant = Math.round(n0(gv('fc-montant'))), date = gv('fc-date') || today(), fraisId = gv('fc-frais') || null;
    const classes = [...document.querySelectorAll('.fc-cl:checked')].map(i => i.value);
    if (!lib || montant <= 0 || !classes.length){ toast('Libellé, montant et au moins une classe requis', 'red'); return; }
    const cibles = actifs().filter(e => classes.includes(e.classeId));
    const deja = cibles.filter(e => db.charges.some(c => c.eleveId === e.id && !c.annulee && c.libelle === lib));
    if (deja.length && !confirm(deja.length + ' élève(s) ont déjà un frais « ' + lib + ' ». Les facturer quand même ?')) return;
    const frais = { id: fraisId, nom: lib, categorie: (db.fraisAnnexes.find(f => f.id === fraisId)?.categorie) || 'activite', periodicite: 'unique', montant, echeance: date };
    const ok = await commitEcole(() => { cibles.forEach(e => db.charges.push(...EC.chargesFrais({ eleve: e, frais, annee: annee(), date: today(), idGen: () => nid('CH'), libelle: lib, montant }))); }, lib + ' facturé à ' + cibles.length + ' élève(s)');
    if (ok) closeM('m-ec');
  }, 'Facturer');
  g('fc-frais').dispatchEvent(new Event('change'));
}
function printImpayes(){
  const liste = listeImpayes(Number(gv('im-seuil') || 1), gv('im-classe'), '');
  const parClasse = new Map(); liste.forEach(x => { const k = nomClasse(x.e.classeId); if (!parClasse.has(k)) parClasse.set(k, []); parClasse.get(k).push(x); });
  const body = [...parClasse.entries()].map(([cl, xs]) => `<h3>${esc(cl)}</h3><table><thead><tr><th>Élève</th><th>Parent</th><th>Téléphone</th><th class="r">Mois</th><th class="r">Reste échu</th></tr></thead><tbody>${xs.map(({ e, s }) => { const p = parentPrincipal(e); return `<tr><td>${esc(nomEleve(e))}</td><td>${esc(p?.nom || '')}</td><td>${esc(p?.tel || '')}</td><td class="r">${s.moisRetard}</td><td class="r">${money(s.echu)}</td></tr>`; }).join('')}<tr class="tot"><td colspan="4">Total ${esc(cl)}</td><td class="r">${money(xs.reduce((a, x) => a + x.s.echu, 0))}</td></tr></tbody></table>`).join('') || '<p>Aucun impayé.</p>';
  imprimer('Liste des impayés', `<h2 class="doc-title">LISTE DES IMPAYÉS au ${esc(fmtDate(today()))}</h2><p>Total : <strong>${money(liste.reduce((a, x) => a + x.s.echu, 0))}</strong> — ${liste.length} élève(s)</p>${body}`);
}

/* ════════════════ CLASSES ════════════════ */
function renderClasses(){
  ensureEcole();
  const cycle = gv('cl-cycle');
  // Un professeur ne voit que ses classes (le serveur ne lui envoie que leurs élèves).
  const rows = (roleIs('professeur') ? classesPedagogie() : classesTriees()).filter(c => !cycle || EC.niveau(c.niveau)?.cycle === cycle).map(c => {
    const eleves = actifs().filter(e => e.classeId === c.id), f = eleves.filter(e => e.sexe === 'F').length;
    const pct = c.capacite ? Math.min(100, Math.round(eleves.length / c.capacite * 100)) : 0, color = pct >= 100 ? '#ef4444' : pct >= 85 ? '#f59e0b' : '#16a34a';
    const n = EC.niveau(c.niveau);
    return `<tr class="cl-row" onclick="if(!event.target.closest('button'))openClasseVue('${esc(c.id)}')" title="Voir les élèves de ${esc(c.nom)}">
      <td class="bold"><button type="button" class="cl-nom" onclick="openClasseVue('${esc(c.id)}')">${esc(c.nom)}</button>${examenDe(c) ? ` <span class="badge b-purple">${esc(examenDe(c))}</span>` : ''}${c.site ? `<div class="sec-sub">Site ${esc(c.site)}</div>` : ''}</td>
      <td>${esc(n?.nom || c.niveau)}<div class="sec-sub">${esc(n?.cycle || '')}</div></td>
      <td style="min-width:120px"><div class="prog"><div class="prog-f" style="width:${pct}%;background:${color}"></div></div><div class="sec-sub">${eleves.length} / ${c.capacite || '∞'}${pct >= 100 ? ' · complète' : ''}</div></td>
      <td>${f} F · ${eleves.length - f} G</td><td>${esc(c.titulaire || '—')}</td><td>${esc(c.salle || '—')}</td>
      <td><div style="display:flex;gap:4px;flex-wrap:wrap"><button class="btn btn-green btn-xs" onclick="openClasseVue('${esc(c.id)}')">${icon('users')} Élèves (${eleves.length})</button><button class="btn btn-outline btn-xs" onclick="imprimerListeClasse('${esc(c.id)}')">Liste</button><button class="btn btn-outline btn-xs" onclick="imprimerFicheAppel('${esc(c.id)}')">Fiche d'appel</button>${roleIs('professeur') ? '' : `<button class="btn btn-outline btn-xs" onclick="imprimerCartes(null,'${esc(c.id)}')">Cartes</button>`}</div></td>
      <td>${canClasses() ? `<div style="display:flex;gap:5px"><button class="btn btn-outline btn-xs" onclick="openClasse('${esc(c.id)}')">${icon('edit')}</button>${!(db.eleves || []).some(e => e.classeId === c.id) ? `<button class="btn btn-danger btn-xs" onclick="supprimerClasse('${esc(c.id)}')">×</button>` : ''}</div>` : !canAccessPage('eleves') ? '' : `<button class="btn btn-outline btn-xs" onclick="g('el-classe').value='${esc(c.id)}';nav('eleves');g('el-classe').value='${esc(c.id)}';renderEleves()">Élèves</button>`}</td>
    </tr>`;
  });
  g('t-classes').innerHTML = rows.join('') || emptyR(8, canClasses() ? 'Aucune classe. Commencez par « Créer plusieurs classes ».' : 'Aucune classe');
  if (g('lot-niveaux') && !g('lot-niveaux').children.length) g('lot-niveaux').innerHTML = EC.CYCLES.map(cy => `<div class="lot-cycle"><strong>${cy}</strong>${EC.NIVEAUX.filter(n => n.cycle === cy).map(n => `<label class="sec-check"><input type="checkbox" value="${esc(n.code)}"/> ${esc(n.nom)}${n.series ? ' <span class="sec-sub">(' + n.series.join(', ') + ')</span>' : ''}</label>`).join('')}</div>`).join('');
}
let classeEdit = null, nomClasseManuel = false;
function openClasse(id){
  const c = id ? classeById(id) : null; classeEdit = c ? c.id : null; nomClasseManuel = !!c;
  sg('cl-title', c ? 'Modifier ' + c.nom : 'Nouvelle classe');
  g('clf-niveau').innerHTML = EC.CYCLES.map(cy => `<optgroup label="${cy}">${EC.NIVEAUX.filter(n => n.cycle === cy).map(n => `<option value="${esc(n.code)}">${esc(n.nom)}</option>`).join('')}</optgroup>`).join('');
  g('clf-niveau').value = c?.niveau || '6e';
  syncClasseForm(); g('clf-serie').value = c?.serie || g('clf-serie').value;
  g('clf-lettre').value = c ? (c.lettre ?? '') : 'A'; g('clf-capacite').value = c?.capacite || 50; g('clf-titulaire').value = c?.titulaire || ''; g('clf-salle').value = c?.salle || '';
  g('clf-nom').value = c?.nom || ''; g('clf-nom').oninput = () => { nomClasseManuel = true; };
  g('clf-site').value = c?.site || ''; g('clf-sites').innerHTML = sitesConnus().map(s => `<option value="${esc(s)}"></option>`).join('');
  if (!c) syncClasseForm(true);
  openM('m-classe');
}
function syncClasseForm(nomSeulement){
  const n = EC.niveau(gv('clf-niveau'));
  if (!nomSeulement){ g('clf-serie-wrap').style.display = n?.series ? '' : 'none'; g('clf-serie').innerHTML = (n?.series || []).map(s => `<option>${s}</option>`).join(''); }
  if (!nomClasseManuel && n) g('clf-nom').value = n.code + (n.series ? ' ' + gv('clf-serie') : '') + (gv('clf-lettre').trim() ? ' ' + gv('clf-lettre').trim().toUpperCase() : '');
}
// Sites (bâtiments) déjà donnés aux classes, proposés quand on en crée une autre.
const sitesConnus = () => [...new Set((db.classes || []).map(c => String(c.site || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
// Effectif maximum saisi : vide = 50 ; 0, négatif ou illisible = refusé.
function lireCapacite(id){
  const v = String(gv(id)).trim(), n = v === '' ? 50 : Math.round(n0(v));
  if (!(n >= 1)){ toast('L\'effectif maximum doit être d\'au moins 1 élève', 'red'); g(id)?.focus(); return null; }
  return n;
}
async function saveClasse(){
  const niveau = gv('clf-niveau'), n = EC.niveau(niveau), nom = gv('clf-nom').trim();
  if (!n || !nom){ toast('Niveau et nom requis', 'red'); return; }
  if ((db.classes || []).some(c => c.nom.toLowerCase() === nom.toLowerCase() && c.id !== classeEdit)){ toast('Une classe porte déjà ce nom', 'red'); return; }
  const capacite = lireCapacite('clf-capacite'); if (capacite === null) return;
  const data = { id: classeEdit || nid('CL'), niveau, serie: n.series ? gv('clf-serie') : '', lettre: gv('clf-lettre').trim().toUpperCase(), nom, capacite, titulaire: gv('clf-titulaire').trim(), salle: gv('clf-salle').trim(), site: gv('clf-site').trim().replace(/\s+/g, ' ') };
  const ok = await commitEcole(() => { const i = db.classes.findIndex(c => c.id === classeEdit); if (i >= 0) db.classes[i] = data; else db.classes.push(data); }, 'Classe ' + nom + ' enregistrée');
  if (ok){ closeM('m-classe'); renderSetupGuide(); }
}
async function saveClassesLot(){
  const niveaux = [...document.querySelectorAll('#lot-niveaux input:checked')].map(i => i.value);
  const div = Math.max(1, Math.min(8, Math.round(n0(gv('lot-divisions')))));
  if (!niveaux.length){ toast('Cochez au moins un niveau', 'red'); return; }
  const cap = lireCapacite('lot-capacite'); if (cap === null) return;
  const nouvelles = [];
  niveaux.forEach(code => { const n = EC.niveau(code); (n.series || ['']).forEach(serie => { for (let i = 0; i < div; i++){ const lettre = div > 1 ? String.fromCharCode(65 + i) : ''; const nom = code + (serie ? ' ' + serie : '') + (lettre ? ' ' + lettre : ''); if (!(db.classes || []).some(c => c.nom === nom) && !nouvelles.some(c => c.nom === nom)) nouvelles.push({ id: nid('CL'), niveau: code, serie, lettre, nom, capacite: cap, titulaire: '', salle: '' }); } }); });
  if (!nouvelles.length){ toast('Ces classes existent déjà', 'amber'); return; }
  const ok = await commitEcole(() => { db.classes.push(...nouvelles); }, nouvelles.length + ' classe(s) créée(s)');
  if (ok){ closeM('m-classes-lot'); renderSetupGuide(); }
}
function supprimerClasse(id){
  const c = classeById(id); if (!c) return;
  const eleves = (db.eleves || []).filter(e => e.classeId === id), partis = eleves.filter(e => (e.statut || 'Inscrit') !== 'Inscrit').length;
  if (eleves.length){ toast(`La classe ${c.nom} a encore ${eleves.length} élève${eleves.length > 1 ? 's' : ''}${partis ? ` (dont ${partis} parti${partis > 1 ? 's' : ''} ou en attente)` : ''} : changez-les de classe avant de la supprimer.`, 'red'); return; }
  confirmDo('Supprimer la classe ' + c.nom + ' ?', () => commitEcole(() => { db.classes = db.classes.filter(x => x.id !== id); }, 'Classe supprimée')); }

/* ════════════════ CALENDRIER ════════════════ */
let calTab = 'calendrier';
function switchCalTab(tab){
  if (tab === 'annee' && !isDir()) tab = 'calendrier';
  calTab = tab; ensureEcole();
  ['calendrier', 'annee'].forEach(t => { g('ca-tab-' + t)?.classList.toggle('on', t === tab); const p = g('ca-pane-' + t); if (p) p.style.display = t === tab ? '' : 'none'; });
  if (tab === 'annee') renderAnnee(); else renderCalendrier();
}
function etatPeriode(debut, fin){ const t = today(); return t < debut ? '<span class="badge b-gray">À venir</span>' : t > fin ? '<span class="badge b-green">Terminé</span>' : '<span class="badge b-blue">En cours</span>'; }
function renderCalendrier(){
  const cal = db.calendrier, t = today(), edit = canCal(), editEv = canEvenements();
  g('ca-trimestres').innerHTML = (cal.trimestres || []).map(tr => `<div class="ca-row"><div><strong>${esc(tr.nom)}</strong> ${etatPeriode(tr.debut, tr.fin)}<div class="sec-sub">Du ${esc(fmtDate(tr.debut))} au ${esc(fmtDate(tr.fin))}</div></div><div class="ca-r"><span class="sec-sub">Compositions</span><strong>${esc(fmtDate(tr.compositions) || '—')}</strong></div></div>`).join('') || '<div class="sec-empty">Aucun trimestre</div>';
  const evs = (cal.evenements || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  g('ca-evenements').innerHTML = evs.map(ev => `<div class="ca-row${ev.date < t ? ' past' : ''}"><div><strong>${esc(ev.titre)}</strong><div class="sec-sub">${esc(ev.type || '')}${ev.heure ? ' · ' + esc(ev.heure) : ''}${ev.lieu ? ' · ' + esc(ev.lieu) : ''}</div>${ev.description ? `<div class="sec-sub">${esc(ev.description)}</div>` : ''}<div class="ev-publics">${libellePublics(ev)}</div></div><div class="ca-r"><strong>${esc(fmtDate(ev.date))}</strong>${editEv ? `<button class="btn btn-outline btn-xs" onclick="openEvenement('${esc(ev.id)}')">${icon('edit')}</button><button class="btn btn-danger btn-xs" onclick="supprimerCal('evenements','${esc(ev.id)}')">×</button>` : ''}</div></div>`).join('') || '<div class="sec-empty">Aucun événement</div>';
  g('ca-conges').innerHTML = (cal.conges || []).map(c => `<div class="ca-row${c.fin < t ? ' past' : ''}"><div><strong>${esc(c.nom)}</strong><div class="sec-sub">Du ${esc(fmtDate(c.debut))} au ${esc(fmtDate(c.fin))}</div></div><div class="ca-r">${etatPeriode(c.debut, c.fin)}${edit ? `<button class="btn btn-danger btn-xs" onclick="supprimerCal('conges','${esc(c.id)}')">×</button>` : ''}</div></div>`).join('') || '<div class="sec-empty">Aucune période</div>';
  g('ca-feries').innerHTML = (cal.feries || []).slice().sort((a, b) => a.date.localeCompare(b.date)).map(f => `<div class="ca-row${f.date < t ? ' past' : ''}"><div><strong>${esc(f.nom)}</strong></div><div class="ca-r"><strong>${esc(fmtDate(f.date))}</strong>${edit ? `<button class="btn btn-danger btn-xs" onclick="supprimerCal('feries','${esc(f.date)}')">×</button>` : ''}</div></div>`).join('') || '<div class="sec-empty">Aucun jour férié</div>';
}
// Choix des classes et du public, commun aux activités et aux notifications.
const libelleClasses = ids => !(ids || []).length ? 'toutes les classes' : ids.map(nomClasse).join(', ');
const libellePublics = x => EC.publicsEvenement(x).map(p => `<span class="badge b-blue">${esc(EC.PUBLICS[p] || p)}</span>`).join(' ') + ` <span class="sec-sub">${esc(libelleClasses(x.classeIds))}</span>`;
function choixPublics(prefixe, x = {}, publics = Object.keys(EC.PUBLICS)){
  const choisis = x.publics || (x.id ? EC.publicsEvenement(x) : publics), ids = x.classeIds || [];
  return `<div class="sec-subtitle">Qui peut le voir ? <span>La direction, le censeur et le secrétariat voient toujours tout.</span></div>
    <div class="choix" id="${prefixe}-publics">${publics.map(p => `<label class="sec-check"><input type="checkbox" value="${p}"${choisis.includes(p) ? ' checked' : ''}/> ${esc(EC.PUBLICS[p])}</label>`).join('')}</div>
    <div class="sec-subtitle">Classes concernées <button type="button" class="btn btn-outline btn-xs" onclick="document.querySelectorAll('#${prefixe}-classes input').forEach(i=>i.checked=false)">Toutes</button> <span>Aucune case cochée = toutes les classes</span></div>
    <div class="choix" id="${prefixe}-classes">${classesTriees().map(c => `<label class="sec-check"><input type="checkbox" value="${esc(c.id)}"${ids.includes(c.id) ? ' checked' : ''}/> ${esc(c.nom)}</label>`).join('')}</div>`;
}
const coches = id => [...document.querySelectorAll('#' + id + ' input:checked')].map(i => i.value);
function openEvenement(id){
  if (!canEvenements()){ toast('Votre rôle ne permet pas d\'ajouter un événement', 'red'); return; }
  const ev = (db.calendrier.evenements || []).find(x => x.id === id) || {};
  const types = ['Réunion', 'Conseil de classe', 'Examen', 'Activité', 'Autre'];
  ecModal(ev.id ? 'Modifier l\'événement' : 'Nouvel événement', `<div class="fg"><label class="fl">Titre *</label><input class="fi" id="ev-titre" value="${esc(ev.titre || '')}" placeholder="Conseil de classe de 3e, réunion des parents…"/></div><div class="frow ec-frow"><div class="fg"><label class="fl">Date *</label><input class="fi" type="date" id="ev-date" value="${esc(ev.date || today())}"/></div><div class="fg"><label class="fl">Heure</label><input class="fi" type="time" id="ev-heure" value="${esc(ev.heure || '')}"/></div><div class="fg"><label class="fl">Type</label><select class="fs" id="ev-type">${types.map(t => `<option${ev.type === t ? ' selected' : ''}>${t}</option>`).join('')}</select></div></div><div class="frow ec-frow"><div class="fg"><label class="fl">Lieu</label><input class="fi" id="ev-lieu" value="${esc(ev.lieu || '')}"/></div><div class="fg"><label class="fl">Précisions</label><input class="fi" id="ev-desc" value="${esc(ev.description || '')}" placeholder="Tenue, participation, horaires…"/></div></div>${choixPublics('ev', ev)}`, async () => {
    const titre = gv('ev-titre').trim(), date = gv('ev-date'); if (!titre || !date){ toast('Titre et date requis', 'red'); return; }
    const data = { id: ev.id || nid('EV'), titre, date, heure: gv('ev-heure'), type: gv('ev-type'), lieu: gv('ev-lieu').trim(), description: gv('ev-desc').trim(), publics: coches('ev-publics'), classeIds: coches('ev-classes') };
    const ok = await commitEcole(() => { const l = db.calendrier.evenements, i = l.findIndex(x => x.id === data.id); if (i >= 0) l[i] = data; else l.push(data); }, 'Événement enregistré');
    if (ok) closeM('m-ec');
  });
}
function openConge(){
  ecModal('Nouvelle période de vacances', `<div class="fg"><label class="fl">Nom *</label><input class="fi" id="cg-nom" placeholder="Congé de mi-trimestre"/></div><div class="frow ec-frow"><div class="fg"><label class="fl">Du *</label><input class="fi" type="date" id="cg-debut"/></div><div class="fg"><label class="fl">Au *</label><input class="fi" type="date" id="cg-fin"/></div></div>`, async () => {
    const nom = gv('cg-nom').trim(), debut = gv('cg-debut'), fin = gv('cg-fin'); if (!nom || !debut || !fin || fin < debut){ toast('Nom et dates valides requis', 'red'); return; }
    const ok = await commitEcole(() => { db.calendrier.conges.push({ id: nid('VC'), nom, debut, fin }); }, 'Vacances ajoutées');
    if (ok) closeM('m-ec');
  });
}
function openFerie(){
  ecModal('Nouveau jour férié', `<div class="frow ec-frow"><div class="fg"><label class="fl">Date *</label><input class="fi" type="date" id="fe-date"/></div><div class="fg"><label class="fl">Nom *</label><input class="fi" id="fe-nom"/></div></div>`, async () => {
    const date = gv('fe-date'), nom = gv('fe-nom').trim(); if (!date || !nom){ toast('Date et nom requis', 'red'); return; }
    const ok = await commitEcole(() => { db.calendrier.feries = db.calendrier.feries.filter(f => f.date !== date); db.calendrier.feries.push({ date, nom }); }, 'Jour férié ajouté');
    if (ok) closeM('m-ec');
  });
}
function supprimerCal(liste, cle){ confirmDo('Supprimer cet élément du calendrier ?', () => commitEcole(() => { db.calendrier[liste] = db.calendrier[liste].filter(x => (liste === 'feries' ? x.date : x.id) !== cle); }, 'Supprimé')); }
function renderAnnee(){
  const a = annee(), r = db.reglagesEcole;
  g('an-id').value = a.id; g('an-debut').value = a.debut; g('an-fin').value = a.fin; g('an-mois').value = a.moisEcolage || 9; g('an-jour').value = a.jourEcheance || 10;
  g('an-trimestres').innerHTML = (db.calendrier.trimestres || []).map(t => `<tr data-id="${esc(t.id)}"><td><input class="fi" data-f="nom" value="${esc(t.nom)}"/></td><td><input class="fi" type="date" data-f="debut" value="${esc(t.debut)}"/></td><td><input class="fi" type="date" data-f="fin" value="${esc(t.fin)}"/></td><td><input class="fi" type="date" data-f="compositions" value="${esc(t.compositions || '')}"/></td></tr>`).join('');
  g('rg-prefixe').value = r.prefixeMatricule || ''; g('rg-moyenne').value = r.calculMoyenne || '50-50'; g('rg-bloquer').checked = !!r.bloquerBulletinImpaye; g('rg-fin-ins').value = EC.finInscriptions(db);
  ['rappel', 'absence', 'convocation'].forEach(k => g('rg-msg-' + k).value = r.modeles?.[k] || EC.MODELES_MESSAGES[k]);
}
async function saveAnnee(){
  const id = gv('an-id').trim(), debut = gv('an-debut'), fin = gv('an-fin');
  if (!/^\d{4}-\d{4}$/.test(id) || !debut || !fin || fin <= debut){ toast('Année (ex. 2026-2027) et dates valides requises', 'red'); return; }
  const trimestres = [...g('an-trimestres').querySelectorAll('tr')].map(tr => ({ id: tr.dataset.id, ...Object.fromEntries([...tr.querySelectorAll('[data-f]')].map(el => [el.dataset.f, el.value])) }));
  for (let i = 0; i < trimestres.length; i++){
    const t = trimestres[i], prec = trimestres[i - 1], nomT = t.nom || 'Le trimestre ' + (i + 1);
    if (!t.debut || !t.fin){ toast(nomT + ' : indiquez la date de début et la date de fin', 'red'); return; }
    if (t.fin <= t.debut){ toast(nomT + ' : la date de fin (' + fmtDate(t.fin) + ') doit être après la date de début (' + fmtDate(t.debut) + ')', 'red'); return; }
    if (prec && t.debut <= prec.fin){ toast(nomT + ' commence le ' + fmtDate(t.debut) + ', avant la fin du ' + (prec.nom || 'trimestre précédent') + ' (' + fmtDate(prec.fin) + ') : les trimestres ne doivent pas se chevaucher', 'red'); return; }
  }
  const changeDates = db.charges.length && (debut !== annee().debut || Number(gv('an-mois')) !== Number(annee().moisEcolage) || Number(gv('an-jour')) !== Number(annee().jourEcheance));
  if (changeDates && !confirm('Les frais déjà créés gardent leurs dates. Les nouveaux réglages s\'appliqueront aux prochaines inscriptions. Continuer ?')) return;
  await commitEcole(() => {
    db.annee = { ...annee(), id, libelle: 'Année scolaire ' + id, debut, fin, moisEcolage: Math.max(1, Math.min(12, Math.round(n0(gv('an-mois'))))), jourEcheance: Math.max(1, Math.min(28, Math.round(n0(gv('an-jour'))))) };
    db.calendrier.trimestres = trimestres;
    db.reglagesEcole = { ...db.reglagesEcole, prefixeMatricule: gv('rg-prefixe').trim().toUpperCase(), calculMoyenne: gv('rg-moyenne'), bloquerBulletinImpaye: g('rg-bloquer').checked, finInscriptions: gv('rg-fin-ins'), modeles: { ...db.reglagesEcole.modeles, rappel: gv('rg-msg-rappel'), absence: gv('rg-msg-absence'), convocation: gv('rg-msg-convocation') } };
  }, 'Année scolaire et réglages enregistrés');
}

/* ════════════════ TABLEAU DE BORD ════════════════ */
function renderEcoleDash(){
  ensureEcole(); if (!g('ec-dash')) return;
  const t = today(), el = actifs(), f = el.filter(e => e.sexe === 'F').length;
  sg('ed-eleves', String(el.length)); sg('ed-eleves-s', f + ' filles · ' + (el.length - f) + ' garçons · ' + el.filter(e => e.nouveau).length + ' nouveaux');
  if (canFin()){
    const r = EC.recouvrement(db, t, e => (e.statut || 'Inscrit') === 'Inscrit');
    sg('ed-taux', r.taux + ' %'); sg('ed-taux-s', money(r.encaisseEchu) + ' sur ' + money(r.attenduEchu) + ' attendus');
    const imp = listeImpayes(1, '', ''); sg('ed-impayes', money(r.resteEchu)); sg('ed-impayes-s', imp.length + ' élève' + (imp.length > 1 ? 's' : '') + ' avec au moins 1 mois de retard');
    const mois = (db.paiements || []).filter(p => !p.annule && String(p.date).slice(0, 7) === t.slice(0, 7)), jour = mois.filter(p => p.date === t);
    sg('ed-mois', money(mois.reduce((s, p) => s + p.montant, 0))); sg('ed-mois-s', 'Dont aujourd\'hui : ' + money(jour.reduce((s, p) => s + p.montant, 0)) + ' (' + jour.length + ' reçu' + (jour.length > 1 ? 's' : '') + ')');
    g('ed-cycles').innerHTML = EC.CYCLES.map(cy => { const rc = EC.recouvrement(db, t, e => (e.statut || 'Inscrit') === 'Inscrit' && EC.niveau(classeById(e.classeId)?.niveau)?.cycle === cy); if (!rc.attenduTotal) return ''; const color = rc.taux >= 85 ? '#16a34a' : rc.taux >= 60 ? '#f59e0b' : '#ef4444'; return `<div class="ec-bar"><span>${cy}</span><div class="ec-bar-track"><div style="width:${Math.min(100, rc.taux)}%;background:${color}"></div></div><strong>${rc.taux} %</strong><em>reste ${money(rc.resteEchu)}</em></div>`; }).join('') || '<div class="sec-empty">Aucun frais enregistré</div>';
  }
  const cls = classesTriees(), max = Math.max(1, ...cls.map(c => c.capacite || effectif(c.id)));
  g('ed-classes').innerHTML = cls.map(c => { const n = effectif(c.id), pct = c.capacite ? n / c.capacite * 100 : 0; return `<div class="ec-bar"><span>${esc(c.nom)}</span><div class="ec-bar-track"><div style="width:${Math.round(n / max * 100)}%;background:${pct >= 100 ? '#ef4444' : pct >= 85 ? '#f59e0b' : '#2563eb'}"></div></div><strong>${n}${c.capacite ? '/' + c.capacite : ''}</strong></div>`; }).join('') || '<div class="sec-empty">Aucune classe</div>';
  const horizon = EC.addDays(t, 45), items = [];
  const cal = db.calendrier;
  (cal.evenements || []).forEach(ev => items.push({ date: ev.date, titre: ev.titre, type: ev.type || 'Événement', cls: 'b-blue' }));
  (cal.trimestres || []).forEach(tr => { if (tr.compositions) items.push({ date: tr.compositions, titre: 'Compositions — ' + tr.nom, type: 'Compositions', cls: 'b-purple' }); items.push({ date: tr.fin, titre: 'Fin du ' + tr.nom, type: 'Trimestre', cls: 'b-gray' }); });
  (cal.conges || []).forEach(c => items.push({ date: c.debut, titre: c.nom + ' (jusqu\'au ' + fmtDate(c.fin) + ')', type: 'Vacances', cls: 'b-green' }));
  (cal.feries || []).forEach(fe => items.push({ date: fe.date, titre: fe.nom, type: 'Férié', cls: 'b-amber' }));
  const prochains = items.filter(i => i.date >= t && i.date <= horizon).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
  const sansCours = EC.jourSansCours(cal, t);
  g('ed-agenda').innerHTML = (sansCours ? `<div class="alert-box ab-green" style="margin-bottom:8px"><span>☀</span><span>Aujourd'hui : ${esc(sansCours)}, pas de cours.</span></div>` : '') + (prochains.map(i => `<div class="ca-row"><div><strong>${esc(i.titre)}</strong><div class="sec-sub"><span class="badge ${i.cls}">${esc(i.type)}</span></div></div><div class="ca-r"><strong>${esc(fmtDate(i.date))}</strong><span class="sec-sub">${i.date === t ? 'aujourd\'hui' : 'dans ' + Math.round((new Date(i.date) - new Date(t)) / 86400000) + ' j'}</span></div></div>`).join('') || '<div class="sec-empty">Rien de prévu dans les 45 prochains jours</div>');
}
const _baseRenderDash = renderDash;
window.renderDash = function(){ try { _baseRenderDash(); } catch (e) { console.error(e); } try { renderEcoleDash(); renderActionsRapides(); } catch (e) { console.error(e); } updateEcoleBadges(); };
function updateEcoleBadges(){
  const b = g('badge-impayes'); if (!b) return;
  if (!canFin()){ b.hidden = true; return; }
  const n = listeImpayes(1, '', '').length; b.hidden = !n; b.textContent = String(n);
}

/* ── Actions rapides : les tâches courantes du rôle, avant les chiffres ── */
function actionsRapides(){
  const A = [];
  const ajoute = (ok, libelle, action, principal) => { if (ok) A.push({ libelle, action, principal }); };
  const attente = isDir() ? EC.inscriptionsEnAttente(db).length : 0;
  ajoute(attente > 0, 'Inscriptions à approuver (' + attente + ')', 'nav(\'bureau\');switchBureau(\'direction\')', true);
  ajoute(canFin() && canAccessPage('eleves'), 'Inscrire un élève', 'openInscription()', roleIs('secretaire'));
  ajoute(canFin() && canAccessPage('scolarite'), 'Encaisser un paiement', 'nav(\'scolarite\');openEncaissement()', false);
  ajoute(canFin() && canAccessPage('scolarite') && isDir(), 'Voir les frais en retard', 'nav(\'scolarite\');switchScolTab(\'impayes\')', isDir());
  ajoute(roleIs('censeur') && canAccessPage('notes'), 'Valider les notes', 'nav(\'bulletins\')', true);
  ajoute(roleIs('censeur') && canAccessPage('appel'), 'Faire le point sur les absences', 'nav(\'appel\');switchAppelTab(\'liste\')', false);
  ajoute(roleIs('admin', 'censeur') && canAccessPage('discipline'), 'Traiter un incident', 'nav(\'discipline\')', false);
  ajoute(canAccessPage('eleves'), 'Rechercher un élève', 'nav(\'eleves\');setTimeout(()=>g(\'el-q\')?.focus(),80)', false);
  ajoute(roleIs('secretaire') && canAccessPage('parents'), 'Remettre un code parent', 'nav(\'parents\')', false);
  return A;
}
function renderActionsRapides(){
  const box = g('ed-actions'); if (!box) return;
  const A = actionsRapides();
  box.innerHTML = A.map(a => `<button type="button" class="btn ${a.principal ? 'btn-green' : 'btn-outline'}" onclick="${a.action}">${esc(a.libelle)}</button>`).join('');
  box.hidden = !A.length;
}

/* Le guide de démarrage du tableau de bord a été retiré : renderSetupGuide ne trouve plus de section et ne fait rien. */
window.setupSteps = function(){
  const st = db.settings || {};
  return [
    { title: 'Compléter l\'école', desc: 'Adresse, téléphone, logo et informations légales', done: !!String(st.adresse || '').trim() && !!String(st.tel || '').trim(), page: 'parametres' },
    { title: 'Créer les classes', desc: 'Niveaux, divisions, effectifs maximum', done: (db.classes || []).length > 0, page: 'classes' },
    { title: 'Vérifier les tarifs', desc: 'Inscription, écolage mensuel, cantine, transport', done: !!db.reglagesEcole?.tarifsVerifies, page: 'scolarite' },
    { title: 'Inscrire un élève', desc: 'Fiche, parents, frais et premier paiement', done: (db.eleves || []).length > 0, page: 'eleves' }
  ];
};
const _baseWelcomeGo = welcomeGo;
window.welcomeGo = function(page){ _baseWelcomeGo(page); if (page === 'scolarite') switchScolTab('tarifs'); };

/* ── Comptes de l'équipe ── */
window.renderUsers = function(){
  const users = getUsers(), tbody = g('t-users'); if (!tbody) return;
  const badges = { admin: 'b-blue', secretaire: 'b-green', censeur: 'b-amber', professeur: 'b-purple', comptable: 'b-gray' };
  tbody.innerHTML = users.map(u => `<tr><td class="bold">${esc(u.login)}${u.nom && u.nom !== u.login ? `<div class="sec-sub">${esc(u.nom)}</div>` : ''}</td><td><span class="badge ${badges[u.role] || 'b-gray'}">${esc(ROLE_LABELS[u.role] || u.role)}</span></td><td><span class="badge ${u.role === 'admin' ? 'b-green' : 'b-amber'}">${u.role === 'admin' ? 'Complet' : 'Limité'}</span>${u.mdp_provisoire ? ' <span class="badge b-gray" title="La personne choisira le sien à sa prochaine connexion">Mot de passe provisoire</span>' : ''}</td><td><div style="display:flex;gap:5px">${CU && CU.username === u.login ? `<button class="btn btn-outline btn-xs" onclick="openM('m-chg-mdp')">${icon('key')} MDP</button>` : ''}${CU && CU.username !== u.login ? `<button class="btn btn-outline btn-xs" onclick="reinitialiserMdp('${esc(u.id)}','${esc(u.login)}')" title="Donner un mot de passe provisoire">${icon('key')}</button><button class="btn btn-danger btn-xs" onclick="confirmDo('Désactiver le compte ${esc(u.login)} ?',()=>deleteRemoteUser('${esc(u.id)}'))">×</button>` : ''}</div></td></tr>`).join('');
};
window.saveUser = async function(){
  const login = gv('u-login').trim(), pass = gv('u-pass'), role = gv('u-role'), nom = gv('u-nom').trim() || login;
  if (!login || !pass || pass.length < 8){ toast('Identifiant et mot de passe (8 caractères minimum) requis', 'red'); return; }
  try { await apiCall('POST', '/users', { login, password: pass, role, nom }); closeM('m-user'); await loadUsersServer(); ['u-login', 'u-pass', 'u-nom'].forEach(id => { const e = g(id); if (e) e.value = ''; }); renderSetupGuide(); toast('Compte ' + (ROLE_LABELS[role] || role) + ' créé pour ' + nom, 'green'); }
  catch (e) { toast(e.message, 'red'); }
};

/* ════════════════ DOCUMENTS IMPRIMABLES ════════════════ */
function enteteEcole(){
  const st = db.settings || {};
  return `<div class="head"><div class="shop">${st.logo ? `<img src="${esc(st.logo)}" alt="">` : ''}<div><div class="rep">RÉPUBLIQUE DU CONGO<br><small>Unité * Travail * Progrès</small></div><h1>${esc(st.nom || 'École')}</h1><div class="info">${esc(st.slogan || '')}${st.slogan ? '<br>' : ''}${esc(st.adresse || '')}${st.tel ? ' · ' + esc(st.tel) : ''}${st.email ? ' · ' + esc(st.email) : ''}</div></div></div><div class="year">${esc(annee().libelle || annee().id)}</div></div>`;
}
function imprimer(titre, body, { paysage = false, sansEntete = false } = {}){
  const st = db.settings || {};
  const legal = [st.rccm ? 'RCCM : ' + st.rccm : '', st.niu ? 'NIU : ' + st.niu : ''].filter(Boolean).join(' · ');
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>${esc(titre)}</title><style>
    @page{size:A4 ${paysage ? 'landscape' : 'portrait'};margin:12mm}*{box-sizing:border-box}body{font-family:Inter,Arial,sans-serif;color:#0f172a;margin:0;padding:18px 24px;font-size:12px}
    .head{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;border-bottom:3px solid ${esc(st.couleur || '#2563eb')};padding-bottom:10px;margin-bottom:14px}
    .shop{display:flex;gap:12px;align-items:center}.shop img{max-height:62px;max-width:110px}.shop h1{margin:2px 0;font-size:18px}.info{color:#475569;font-size:11px;line-height:1.5}.rep{font-size:9.5px;letter-spacing:.6px;color:#334155;font-weight:700}.rep small{font-weight:500}
    .year{font-size:12px;font-weight:700;color:${esc(st.couleur || '#2563eb')};white-space:nowrap}
    h2.doc-title{text-align:center;font-size:18px;letter-spacing:1px;margin:10px 0 14px}h3{margin:18px 0 6px;font-size:14px}
    table{width:100%;border-collapse:collapse;margin-top:6px}th{background:#f1f5f9;text-align:left;font-size:10.5px;text-transform:uppercase;letter-spacing:.3px;color:#475569}
    th,td{padding:6px 8px;border:1px solid #e2e8f0;vertical-align:top}.r{text-align:right;white-space:nowrap}.c{text-align:center}tr.tot td{font-weight:700;background:#f8fafc}
    .grid td{height:22px}.sign{display:flex;justify-content:space-between;gap:40px;margin-top:40px}.sign div{flex:1;border-top:1px solid #94a3b8;padding-top:6px;font-size:10.5px;color:var(--texte-2,#5b6b80);text-align:center}
    .foot{margin-top:24px;font-size:9.5px;color:var(--texte-3,#64748b);text-align:center}.noprint{position:fixed;bottom:14px;right:14px}.noprint button{padding:8px 14px;border:0;border-radius:6px;background:#2563eb;color:#fff;font-weight:600;cursor:pointer}
    @media print{.noprint{display:none}body{padding:0}}
    ${PRINT_EXTRA_CSS.replace('${COULEUR}', esc(st.couleur || '#166534'))}
  </style></head><body><div class="noprint"><button onclick="print()">Imprimer / PDF</button></div>${sansEntete ? '' : enteteEcole()}${body}${sansEntete ? '' : `<div class="foot">${esc(st.mentions || '')}${legal ? '<br>' + esc(legal) : ''}</div>`}<script>setTimeout(function(){print()},400)<\/script></body></html>`;
  const w = window.open('', '_blank');
  if (!w){ toast('Autorisez les fenêtres pop-up pour imprimer', 'amber'); return; }
  w.document.write(html); w.document.close();
}
const PRINT_EXTRA_CSS = `
  .recu{border:2px solid #0f172a;border-radius:8px;padding:14px 18px;max-width:720px;margin:0 auto}.recu-top{display:flex;justify-content:space-between;align-items:baseline}.recu-top h2{margin:0;font-size:18px;letter-spacing:1px}.recu-num{font-size:14px;font-weight:700}
  .recu-who{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px;margin:10px 0;font-size:12.5px}.big{font-size:15px;margin:10px 0}.lettres{font-style:italic;color:#334155}
  .cert{max-width:640px;margin:30px auto;font-size:14.5px;line-height:2}.cert p{text-align:justify}
  .cards{display:grid;grid-template-columns:repeat(2,85.6mm);gap:6mm;justify-content:center}
  .card{width:85.6mm;height:54mm;border:1px solid #94a3b8;border-radius:3mm;overflow:hidden;display:flex;flex-direction:column;page-break-inside:avoid;font-size:9px}
  .card-h{background:${'${COULEUR}'};color:#fff;padding:2mm 3mm;font-weight:700;font-size:9.5px;display:flex;justify-content:space-between;gap:4px}.card-h small{font-weight:500;opacity:.9}
  .card-b{display:flex;gap:3mm;padding:2.5mm 3mm;flex:1}.card-ph{width:22mm;height:28mm;border:1px solid #cbd5e1;background:#f1f5f9;display:flex;align-items:center;justify-content:center;color:var(--texte-3,#64748b);font-size:8px;flex-shrink:0;overflow:hidden}.card-ph img{width:100%;height:100%;object-fit:cover}
  .card-i{line-height:1.45}.card-i b{font-size:11px;display:block;margin-bottom:1mm}.card-f{border-top:1px solid #e2e8f0;padding:1.2mm 3mm;font-size:7.5px;color:var(--texte-2,#5b6b80);display:flex;justify-content:space-between}
  .bulletin{page-break-after:always;padding-top:4px}.bulletin:last-child{page-break-after:auto}.bl-id td{border:0;padding:3px 4px;font-size:12px}.bl-notes td,.bl-notes th{padding:4px 5px;font-size:11px}
  .bl-res{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:10px 0}.bl-res div{border:1px solid #cbd5e1;border-radius:6px;padding:6px 8px}.bl-res span{display:block;font-size:9.5px;color:var(--texte-2,#5b6b80);text-transform:uppercase}.bl-res strong{font-size:14px}
  .bl-bas td{font-size:11.5px}.sign div{min-width:0}
  .codes{display:grid;grid-template-columns:1fr 1fr;gap:8mm}.code-card{border:1.5px dashed #64748b;border-radius:4mm;padding:4mm;font-size:11px;line-height:1.5;page-break-inside:avoid}.code-h{font-weight:800;font-size:12.5px;margin-bottom:2mm;color:#14532d}
  .code-grid{display:grid;grid-template-columns:auto 1fr;gap:1mm 4mm;margin:2mm 0;padding:2mm;background:#f8fafc;border-radius:2mm}.code-grid span{color:var(--texte-2,#5b6b80)}.code-big{font-size:16px;letter-spacing:2px}.code-f{font-size:9.5px;color:var(--texte-2,#5b6b80)}
  table.edt{table-layout:fixed}.edt th,.edt td{text-align:center;font-size:10.5px}.edt-h{width:60px;font-weight:700}.edt-h span{font-weight:400;color:var(--texte-2,#5b6b80)}.edt-c strong{display:block}.edt-c span,.edt-c em{display:block;font-size:9.5px;color:#475569;font-style:normal}
  .stats-print .ec-totals{display:flex;flex-wrap:wrap;gap:6px}.stats-print .ec-total{border:1px solid #cbd5e1;border-radius:6px;padding:6px 8px;min-width:150px}.stats-print .ec-total span{display:block;font-size:9.5px;color:var(--texte-2,#5b6b80)}.stats-print .ec-total em{display:block;font-size:9.5px;color:var(--texte-2,#5b6b80);font-style:normal}
  .stats-print .ec-stats-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.stats-print .card{border:1px solid #e2e8f0;border-radius:6px;padding:8px;page-break-inside:avoid}.stats-print .card-title{font-weight:700;margin-bottom:6px}
  .stats-print .ec-bar{display:grid;grid-template-columns:90px 1fr auto;gap:6px;align-items:center;font-size:10.5px;padding:2px 0}.stats-print .ec-bar-track{height:7px;background:#f1f5f9;border-radius:4px;overflow:hidden}.stats-print .ec-bar-track div{height:100%}
  .stats-print h3{font-size:13px;margin:14px 0 4px;color:#14532d}.stats-print .st-leg{display:flex;gap:12px;font-size:9px}.stats-print .st-leg i{display:inline-block;width:8px;height:8px;margin-right:4px}.stats-print .st-cols{display:flex;align-items:flex-end;gap:4px;height:90px!important;padding-top:12px;border-bottom:1px solid #94a3b8}.stats-print .st-col{flex:1;height:100%;display:flex;justify-content:center;align-items:flex-end;gap:1px}.stats-print .st-col i{flex:1;max-width:20px;position:relative;display:block}.stats-print .st-col b{position:absolute;bottom:100%;left:50%;transform:translateX(-50%);font:600 7.5px Arial;white-space:nowrap}.stats-print .st-x{display:flex;gap:4px}.stats-print .st-x span{flex:1;text-align:center;font-size:8px}
  .appel{table-layout:fixed}.appel th.d{width:22px;padding:4px 1px;font-size:8.5px;text-align:center}.appel th.n{width:30px}.appel th.nm{width:210px}.appel td{height:20px;overflow:hidden;white-space:nowrap}`;

function imprimerRecu(paiementId){
  const p = (db.paiements || []).find(x => x.id === paiementId); if (!p) return;
  const e = eleveById(p.eleveId), s = situation(e), lignes = EC.detailPaiement(p, db.charges);
  const parent = parentPrincipal(e);
  imprimer('Reçu ' + p.num, `<div class="recu">
    <div class="recu-top"><h2>REÇU DE PAIEMENT${p.annule ? ' — ANNULÉ' : ''}</h2><div class="recu-num">N° ${esc(p.num)}</div></div>
    <div class="recu-who"><div>Élève : <strong>${esc(nomEleve(e))}</strong></div><div>Matricule : <strong>${esc(e?.matricule || '')}</strong></div><div>Classe : <strong>${esc(nomClasse(e?.classeId))}</strong></div><div>Date : <strong>${esc(fmtDate(p.date))}</strong></div>${parent ? `<div>Parent : ${esc(parent.nom || '')}</div><div>Téléphone : ${esc(parent.tel || '')}</div>` : ''}</div>
    <table><thead><tr><th>Frais réglés</th><th class="r">Montant payé</th></tr></thead><tbody>${lignes.map(l => `<tr><td>${esc(l.libelle)}${l.montant < l.totalCharge ? ` <small>(partiel sur ${money(l.totalCharge)})</small>` : ''}</td><td class="r">${money(l.montant)}</td></tr>`).join('')}<tr class="tot"><td>TOTAL REÇU</td><td class="r">${money(p.montant)}</td></tr></tbody></table>
    <p class="lettres">Arrêté le présent reçu à la somme de : ${esc(enLettres(p.montant))} francs CFA.</p>
    <p>Mode de paiement : <strong>${esc(p.mode)}</strong>${p.ref ? ' — réf. ' + esc(p.ref) : ''}${p.par ? ' · Reçu par : ' + esc(p.par) : ''}</p>
    <table><tbody><tr><td>Reste en retard à ce jour</td><td class="r"><strong>${money(s.echu)}</strong></td></tr><tr><td>Reste à payer sur l'année</td><td class="r">${money(s.reste)}</td></tr>${s.prochaine ? `<tr><td>Prochaine échéance : ${esc(s.prochaine.libelle)}</td><td class="r">${esc(fmtDate(s.prochaine.echeance))}</td></tr>` : ''}</tbody></table>
    ${p.annule ? `<p style="color:#b91c1c"><strong>Reçu annulé le ${esc(fmtDate(p.annuleLe))}</strong> : ${esc(p.motifAnnulation || '')}</p>` : ''}
    <div class="sign"><div>Signature et cachet de l'école</div><div>Signature du parent</div></div></div>`);
}
function imprimerCertificat(id){
  const e = eleveById(id), st = db.settings || {}, f = e.sexe === 'F';
  imprimer('Certificat de scolarité — ' + nomEleve(e), `<h2 class="doc-title">CERTIFICAT DE SCOLARITÉ</h2><div class="cert">
    <p>Je soussigné(e), Directeur / Directrice de l'établissement <strong>${esc(st.nom || '')}</strong>, certifie que l'élève <strong>${esc(e.nom)} ${esc(e.prenom)}</strong>, ${f ? 'née' : 'né'} le <strong>${esc(fmtDate(e.dateNaissance || '') || '……………')}</strong> à <strong>${esc(e.lieuNaissance || '……………')}</strong>, matricule <strong>${esc(e.matricule || '')}</strong>, est ${f ? 'régulièrement inscrite' : 'régulièrement inscrit'} en classe de <strong>${esc(nomClasse(e.classeId))}</strong> au titre de l'<strong>${esc(annee().libelle || annee().id)}</strong>${(e.statut || 'Inscrit') !== 'Inscrit' ? ` (statut actuel : ${esc(e.statut)})` : ''}.</p>
    <p>En foi de quoi, le présent certificat lui est délivré pour servir et valoir ce que de droit.</p>
    <p style="text-align:right">Fait à ${esc(st.ville || 'Pointe-Noire')}, le ${esc(fmtDate(today()))}</p>
    <div class="sign"><div style="border:0"></div><div>Le Directeur / La Directrice<br>(signature et cachet)</div></div></div>`);
}
async function imprimerCartes(ids, classeId){
  const liste = ids ? ids.map(eleveById).filter(Boolean) : actifs().filter(e => e.classeId === classeId).sort((a, b) => nomEleve(a).localeCompare(nomEleve(b), 'fr'));
  if (!liste.length){ toast('Aucun élève', 'amber'); return; }
  toast('Préparation des cartes…', 'green');
  const photos = await photosEleves(liste.map(e => e.id)), st = db.settings || {};
  const cards = liste.map(e => { const p = parentPrincipal(e); return `<div class="card"><div class="card-h"><span>${esc(st.nom || '')}</span><small>CARTE SCOLAIRE ${esc(annee().id)}</small></div><div class="card-b"><div class="card-ph">${photos[e.id] ? `<img src="${esc(photos[e.id])}" alt="">` : 'Photo'}</div><div class="card-i"><b>${esc(e.nom)} ${esc(e.prenom)}</b>Classe : <strong>${esc(nomClasse(e.classeId))}</strong><br>Matricule : <strong>${esc(e.matricule || '')}</strong><br>${e.sexe === 'F' ? 'Née' : 'Né'} le ${esc(fmtDate(e.dateNaissance || '') || '—')}${e.lieuNaissance ? ' à ' + esc(e.lieuNaissance) : ''}<br>Parent : ${esc(p?.tel || '—')}</div></div><div class="card-f"><span>${esc(st.adresse || '')}</span><span>${esc(st.tel || '')}</span></div></div>`; }).join('');
  imprimer('Cartes scolaires', `<div class="cards">${cards}</div>`, { sansEntete: true });
}
function imprimerListeClasse(id){
  const c = classeById(id), liste = actifs().filter(e => e.classeId === id).sort((a, b) => nomEleve(a).localeCompare(nomEleve(b), 'fr'));
  const f = liste.filter(e => e.sexe === 'F').length;
  imprimer('Liste — ' + c.nom, `<h2 class="doc-title">LISTE DE LA CLASSE DE ${esc(c.nom.toUpperCase())}</h2><p>Titulaire : <strong>${esc(c.titulaire || '—')}</strong> · Salle : ${esc(c.salle || '—')} · Effectif : <strong>${liste.length}</strong> (${f} filles, ${liste.length - f} garçons)</p>
    <table><thead><tr><th class="c">N°</th><th>Matricule</th><th>Nom et prénom(s)</th><th class="c">Sexe</th><th>Date et lieu de naissance</th><th>Parent</th><th>Téléphone</th></tr></thead><tbody>${liste.map((e, i) => { const p = parentPrincipal(e); return `<tr><td class="c">${i + 1}</td><td>${esc(e.matricule || '')}</td><td><strong>${esc(e.nom)}</strong> ${esc(e.prenom)}</td><td class="c">${esc(e.sexe)}</td><td>${esc(fmtDate(e.dateNaissance || ''))}${e.lieuNaissance ? ' à ' + esc(e.lieuNaissance) : ''}</td><td>${esc(p?.nom || '')}</td><td>${esc(p?.tel || '')}</td></tr>`; }).join('')}</tbody></table>`);
}
function imprimerFicheAppel(id){
  const c = classeById(id), liste = actifs().filter(e => e.classeId === id).sort((a, b) => nomEleve(a).localeCompare(nomEleve(b), 'fr'));
  // Jours de classe du mois en cours (sans dimanches, vacances ni jours fériés).
  const t = new Date(today() + 'T12:00:00'), y = t.getFullYear(), m = t.getMonth(), jours = [];
  for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++){ const dt = new Date(y, m, d, 12); const iso = dt.toISOString().slice(0, 10); if (dt.getDay() !== 0 && !EC.jourSansCours(db.calendrier, iso)) jours.push({ iso, j: d, w: 'DLMMJVS'[dt.getDay()] }); }
  imprimer("Fiche d'appel — " + c.nom, `<h2 class="doc-title">FICHE D'APPEL — ${esc(c.nom.toUpperCase())} — ${esc(EC.labelMois(today().slice(0, 7)).toUpperCase())}</h2><p>Titulaire : <strong>${esc(c.titulaire || '—')}</strong> · A = absent · R = retard · E = excusé</p>
    <table class="appel"><thead><tr><th class="c n">N°</th><th class="nm">Nom et prénom(s)</th>${jours.map(d => `<th class="d">${d.w}<br>${d.j}</th>`).join('')}<th class="d">Total</th></tr></thead><tbody>${liste.map((e, i) => `<tr><td class="c">${i + 1}</td><td><strong>${esc(e.nom)}</strong> ${esc(e.prenom)}</td>${jours.map(() => '<td></td>').join('')}<td></td></tr>`).join('')}</tbody></table>`, { paysage: true });
}
function imprimerFicheInscription(id){
  const e = eleveById(id), s = situation(e);
  const charges = EC.trierCharges(db.charges.filter(c => c.eleveId === id && !c.annulee));
  imprimer("Fiche d'inscription — " + nomEleve(e), `<h2 class="doc-title">FICHE D'INSCRIPTION</h2>
    <table><tbody><tr><td>Nom et prénom(s)</td><td><strong>${esc(e.nom)} ${esc(e.prenom)}</strong></td><td>Matricule</td><td><strong>${esc(e.matricule || '')}</strong></td></tr>
    <tr><td>Sexe</td><td>${e.sexe === 'F' ? 'Féminin' : 'Masculin'}</td><td>Classe</td><td><strong>${esc(nomClasse(e.classeId))}</strong></td></tr>
    <tr><td>Date et lieu de naissance</td><td>${esc(fmtDate(e.dateNaissance || ''))} ${e.lieuNaissance ? 'à ' + esc(e.lieuNaissance) : ''}</td><td>Quartier</td><td>${esc(e.quartier || '')}</td></tr>
    <tr><td>Inscription</td><td>${esc(fmtDate(e.dateInscription || ''))} (${e.nouveau ? 'nouvel élève' : 'réinscription'})</td><td>Ancienne école</td><td>${esc(e.ancienneEcole || '—')}</td></tr></tbody></table>
    <h3>Parents ou tuteurs</h3><table><thead><tr><th>Nom</th><th>Lien</th><th>Téléphones</th><th>Profession</th></tr></thead><tbody>${(e.parents || []).map(p => `<tr><td>${esc(p.nom || '')}</td><td>${esc(p.lien || '')}</td><td>${esc(p.tel || '')}${p.tel2 ? ' / ' + esc(p.tel2) : ''}</td><td>${esc(p.profession || '')}</td></tr>`).join('') || '<tr><td colspan="4">—</td></tr>'}</tbody></table>
    <h3>Frais de l'année</h3><table><thead><tr><th>Frais</th><th>Date limite</th><th class="r">Montant</th></tr></thead><tbody>${charges.map(c => `<tr><td>${esc(c.libelle)}${c.remise ? ' <small>(réduction ' + money(c.remise) + ')</small>' : ''}</td><td>${esc(fmtDate(c.echeance))}</td><td class="r">${money(c.montant)}</td></tr>`).join('')}<tr class="tot"><td colspan="2">Total</td><td class="r">${money(s.du)}</td></tr><tr><td colspan="2">Déjà payé</td><td class="r">${money(s.paye)}</td></tr><tr class="tot"><td colspan="2">Reste à payer</td><td class="r">${money(s.reste)}</td></tr></tbody></table>
    <p style="margin-top:14px">Le parent ou tuteur s'engage à respecter le règlement intérieur de l'établissement et à régler les frais aux dates indiquées.</p>
    <div class="sign"><div>Signature du parent</div><div>Signature et cachet de l'école</div></div>`);
}

/* ── Démarrage ── */
const _ecInitApp = window.initApp;
window.initApp = async function(){
  await _ecInitApp();
  ensureEcole();
  document.body.dataset.role = CU?.role || '';
  sg('sb-urole', ROLE_LABELS[CU?.role] || CU?.role || '');
  updateEcoleBadges();
};
