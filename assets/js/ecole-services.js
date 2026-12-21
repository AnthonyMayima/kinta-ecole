'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — SÉCURITÉ ET SERVICES
   Mots de passe provisoires, sauvegarde hors de l'ordinateur, historique des notes,
   alertes SMS / WhatsApp, paiements Mobile Money des parents, import des élèves.
════════════════════════════════════════════ */
Object.assign(PAGE_TITLES, { services: 'Sécurité & services' });
Object.assign(PAGE_RENDERERS, { services: () => switchSvTab(svTab) });
const instant = d => d ? new Date(/Z$|[+-]\d\d:\d\d$/.test(d) ? d : d.replace(' ', 'T') + 'Z').toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' }) : '—';
const SV_TABS = { sauvegardes: ['admin'], historique: ['admin', 'censeur'], paiements: ['admin', 'secretaire'], alertes: ['admin', 'secretaire', 'censeur'] };
let svTab = 'sauvegardes', svDonnees = {};
async function switchSvTab(tab){
  if (!SV_TABS[tab] || !roleIs(...SV_TABS[tab])) tab = Object.keys(SV_TABS).find(t => roleIs(...SV_TABS[t]));
  svTab = tab; ensureEcole();
  for (const t of Object.keys(SV_TABS)){ const b = g('sv-tab-' + t); b.hidden = !roleIs(...SV_TABS[t]); b.classList.toggle('on', t === tab); g('sv-pane-' + t).style.display = t === tab ? '' : 'none'; }
  try { await ({ sauvegardes: chargerSauvegardes, historique: () => chargerHistorique(0), paiements: chargerPaiementsEnLigne, alertes: chargerAlertes })[tab](); } catch (e) { toast(e.message, 'red'); }
}
const alerteBloc = (type, texte, bouton = '') => `<div class="alert-box ab-${type}" style="margin-bottom:12px"><span>${type === 'green' ? '✓' : type === 'blue' ? 'ℹ' : '⚠'}</span><span style="flex:1">${texte}</span>${bouton}</div>`;

/* ════════════════ MOT DE PASSE PROVISOIRE ════════════════ */
// Appelée juste après la connexion ; se termine quand le mot de passe est changé (ou remis à plus tard pour l'école fictive).
function imposerMotDePasse(user, ancien){
  if (!user?.mdpProvisoire || (user.mdpFacultatif && sessionStorage.getItem('kinta_mdp_plus_tard'))) return Promise.resolve();
  return new Promise(fini => {
    const f = g('m-mdp'); g('md-ancien-bloc').style.display = ancien ? 'none' : ''; ['md-ancien', 'md-nouveau', 'md-conf'].forEach(id => { g(id).value = ''; });
    g('md-err').style.display = 'none'; g('md-tard').style.display = user.mdpFacultatif ? '' : 'none';
    sg('md-aide', user.mdpFacultatif ? 'Le mot de passe actuel est écrit dans la documentation : tout le monde le connaît. Pour des essais avec les données fictives, vous pouvez le garder ; pour une vraie école, changez-le maintenant.' : 'Votre mot de passe est provisoire. Choisissez le vôtre : personne d\'autre ne doit le connaître.');
    const fermer = () => { f.classList.remove('open'); fini(); };
    g('md-tard').onclick = () => { sessionStorage.setItem('kinta_mdp_plus_tard', '1'); fermer(); };
    g('md-quitter').onclick = () => { API_TOKEN = ''; sessionStorage.removeItem(TOKEN_KEY); location.reload(); };
    g('md-form').onsubmit = async ev => {
      ev.preventDefault(); const nv = gv('md-nouveau'), err = m => { sg('md-err', m); g('md-err').style.display = 'block'; };
      if (nv.length < 8) return err('8 caractères au minimum'); if (nv !== gv('md-conf')) return err('Les deux mots de passe sont différents');
      g('md-ok').disabled = true;
      try { await apiCall('POST', '/auth/change-password', { old_password: ancien || gv('md-ancien'), new_password: nv }); fermer(); toast('Mot de passe changé', 'green'); } catch (e) { err(e.message); } finally { g('md-ok').disabled = false; }
    };
    f.classList.add('open'); setTimeout(() => g(ancien ? 'md-nouveau' : 'md-ancien').focus(), 80);
  });
}
function reinitialiserMdp(id, login){
  const propose = Array.from(crypto.getRandomValues(new Uint32Array(10)), x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
  ecModal('Nouveau mot de passe — ' + login, `<div class="fg"><label class="fl">Mot de passe provisoire</label><input class="fi mono" id="rm-mdp" value="${propose}" autocomplete="off"/></div><div class="sec-sub">Notez-le et donnez-le à la personne : Kinta lui demandera de le changer à sa prochaine connexion.</div>`, async () => {
    try { await apiCall('PUT', '/users/' + encodeURIComponent(id) + '/mot-de-passe', { password: gv('rm-mdp') }); closeM('m-ec'); await loadUsersServer(); toast('Mot de passe provisoire enregistré pour ' + login, 'green'); } catch (e) { toast(e.message, 'red'); }
  });
}

/* ════════════════ SAUVEGARDES ════════════════ */
async function chargerSauvegardes(){ svDonnees.sauvegarde = await apiCall('GET', '/ecole/sauvegardes'); renderSauvegardes(); }
function renderSauvegardes(){
  const s = svDonnees.sauvegarde, d = s.derniere;
  const etat = !s.dossier ? alerteBloc('red', '<strong>Aucune copie hors de cet ordinateur.</strong> S\'il tombe en panne ou est volé, toutes les données de l\'école sont perdues.')
    : d && !d.ok ? alerteBloc('red', `<strong>La dernière sauvegarde a échoué</strong> (${esc(instant(d.date))}) : ${esc(d.message)}${s.reussie ? '<br>Dernière copie réussie : ' + esc(instant(s.reussie)) : ''}`)
    : alerteBloc(s.alerte ? 'amber' : 'green', `<strong>Dernière copie : ${esc(instant(s.reussie))}</strong> — ${esc(d?.nom || '')}, ${taille(d?.taille)}, relue et contrôlée. ${d?.copies || 1} copie(s) gardée(s).`);
  g('sv-sauvegarde').innerHTML = etat + `
    <div class="fg"><label class="fl" for="sv-dossier">Dossier de copie, sur l'ordinateur qui fait tourner le serveur Kinta</label><div class="sec-sub" style="margin-bottom:6px">Ce n'est pas votre téléphone ni l'ordinateur d'où vous consultez cette page : c'est la machine du serveur de l'école (une clé USB branchée dessus, par exemple sa lettre « E: »). Sur un site hébergé en ligne, les sauvegardes sont gérées par l'hébergeur.</div><div class="sec-inline"><input class="fi mono" id="sv-dossier" value="${esc(s.dossier)}" placeholder="Lettre de la clé USB, ex. E:\\"/><button class="btn btn-green" onclick="saveSauvegarde()">${s.dossier ? 'Changer' : 'Choisir et copier'}</button></div></div>
    <div class="choix" style="margin-bottom:12px">${s.emplacements.map(e => `<button class="btn btn-outline btn-sm" onclick="g('sv-dossier').value=this.dataset.d" data-d="${esc(e.dossier)}">${esc(e.nom)}${e.libre ? ` <span class="sec-sub">${esc(Math.round(e.libre / 1e9))} Go libres</span>` : ''}</button>`).join('') || '<span class="sec-sub">Branchez une clé USB puis revenez sur cette page pour la voir ici.</span>'}</div>
    ${s.dossier ? `<button class="btn btn-outline" onclick="sauvegarderMaintenant(this)">${icon('save')} Sauvegarder maintenant</button> <button class="btn btn-outline" onclick="confirmDo('Arrêter la sauvegarde automatique ? Les copies déjà faites ne sont pas effacées.',()=>saveSauvegarde(''),{irreversible:false,label:'Arrêter'})">Arrêter</button>` : ''}
    <p class="sec-sub" style="margin-top:14px">Kinta copie la base et les documents deux fois par jour quand la clé est branchée, et garde les 14 dernières copies et une par mois. La clé contient les données des élèves : gardez-la sous clé, de préférence hors de l'école. Avec un dossier OneDrive ou Google Drive, la copie part aussi sur internet. Pour remettre une copie en place : voir « Restaurer une sauvegarde » dans README.md.</p>`;
}
async function saveSauvegarde(dossier = gv('sv-dossier').trim()){
  try { svDonnees.sauvegarde = await apiCall('PUT', '/ecole/sauvegardes', { dossier }); renderSauvegardes(); toast(dossier ? 'Copie faite et contrôlée' : 'Sauvegarde automatique arrêtée', dossier ? 'green' : 'amber'); } catch (e) { toast(e.message, 'red'); }
}
async function sauvegarderMaintenant(b){ b.disabled = true; try { svDonnees.sauvegarde = await apiCall('POST', '/ecole/sauvegardes/maintenant'); toast('Copie faite et contrôlée', 'green'); renderSauvegardes(); } catch (e) { toast(e.message, 'red'); chargerSauvegardes(); } }

/* ════════════════ HISTORIQUE DES NOTES ════════════════ */
const valeurNote = v => v === null || v === undefined ? '—' : v === 'abs' ? 'Absent' : SC.COMPETENCES[v] || String(v).replace('.', ',');
function ligneHistorique(h){
  const e = eleveById(h.eleve_id), type = { Modification: 'b-amber', Suppression: 'b-red', 'Évaluation supprimée': 'b-red', 'Création': 'b-green', Ajout: 'b-green' }[h.action] || 'b-blue';
  let valeurs = `<span class="sec-sub">${esc(valeurNote(h.ancienne))}</span> → <strong>${esc(valeurNote(h.nouvelle))}</strong>`;
  if (h.action === 'Création') valeurs = esc(h.nouvelle || '');
  if (h.action === 'Évaluation supprimée'){ let n = {}; try { n = JSON.parse(h.ancienne); } catch (_) {} valeurs = `<details><summary>${Object.keys(n).length} note(s) gardée(s)</summary>${Object.entries(n).map(([id, v]) => esc(nomEleve(eleveById(id))) + ' : ' + esc(valeurNote(v))).join('<br>')}</details>`; }
  return `<tr><td>${esc(instant(h.cree_le))}</td><td class="bold">${esc(h.user_nom || '')}</td><td><span class="badge ${type}">${esc(h.action)}</span></td><td>${e ? `<strong>${esc(nomEleve(e))}</strong>` : h.eleve_id ? 'Élève retiré' : 'Toute la classe'}<div class="sec-sub">${esc(nomClasse(h.classe_id))}</div></td><td>${esc(nomMatiere(h.matiere_id))}<div class="sec-sub">${esc(h.libelle || '')} · ${esc(h.trimestre || '')}</div></td><td>${valeurs}</td></tr>`;
}
let histoPage = 0;
async function chargerHistorique(page = 0){
  histoPage = page; remplirSelectClasses(g('hn-classe'), { tous: true });
  const q = new URLSearchParams({ page }); if (gv('hn-classe')) q.set('classe', gv('hn-classe')); if (g('hn-corrections').checked) q.set('corrections', '1');
  const r = await apiCall('GET', '/ecole/historique-notes?' + q);
  g('t-historique').innerHTML = r.lignes.map(ligneHistorique).join('') || emptyR(6, 'Aucun changement enregistré. L\'historique commence avec cette version de Kinta.');
  g('hn-pages').innerHTML = `${page ? `<button class="btn btn-outline btn-sm" onclick="chargerHistorique(${page - 1})">← Plus récent</button>` : ''} ${r.suite ? `<button class="btn btn-outline btn-sm" onclick="chargerHistorique(${page + 1})">Plus ancien →</button>` : ''}`;
}
async function openHistoriqueEvaluation(id){
  const ev = db.evaluations.find(x => x.id === id);
  try {
    const { lignes } = await apiCall('GET', '/ecole/historique-notes?evaluation=' + encodeURIComponent(id));
    ecModal('Historique — ' + (ev?.libelle || ''), lignes.map(h => `<div class="ca-row"><div style="flex:1"><strong>${esc(h.eleve_id ? nomEleve(eleveById(h.eleve_id)) : h.action)}</strong><div class="sec-sub">${esc(h.user_nom || '')} · ${esc(instant(h.cree_le))}</div></div><div>${h.eleve_id ? esc(valeurNote(h.ancienne)) + ' → <strong>' + esc(valeurNote(h.nouvelle)) + '</strong>' : esc(h.nouvelle || '')}</div></div>`).join('') || '<div class="sec-empty">Aucun changement enregistré depuis la mise en place de l\'historique</div>', () => closeM('m-ec'), 'Fermer');
  } catch (e) { toast(e.message, 'red'); }
}

/* ════════════════ PAIEMENTS EN LIGNE ════════════════ */
const CHAMPS_PAIEMENT = { mtn: ['MTN Mobile Money', { url: 'Adresse de l\'API (https://…)', apiUser: 'API user', apiKey: 'API key', subscriptionKey: 'Subscription key (Collection)', targetEnvironment: 'Target environment (ex. mtncongo)' }], airtel: ['Airtel Money', { url: 'Adresse de l\'API (https://…)', clientId: 'Client ID', clientSecret: 'Client secret' }] };
async function chargerPaiementsEnLigne(){ svDonnees.paiements = await apiCall('GET', '/ecole/paiements-en-ligne'); renderPaiementsEnLigne(); }
function renderPaiementsEnLigne(){
  const { reglages: r, paiements } = svDonnees.paiements, reussis = paiements.filter(p => p.statut === 'Réussi'), attente = paiements.filter(p => ['En attente', 'À vérifier'].includes(p.statut)), trop = paiements.filter(p => p.excedent > 0);
  g('sv-paiements').innerHTML = `${r?.simulation ? alerteBloc('blue', '<strong>Simulation.</strong> Avec les données fictives, les parents peuvent essayer le paiement : aucun argent ne bouge et aucun opérateur n\'est contacté. Un numéro qui finit par 00 simule un refus.') : ''}${trop.length ? alerteBloc('red', `<strong>${trop.length} trop-perçu(s)</strong> : le parent a payé alors que les frais étaient déjà réglés. Remboursez-le ou voyez avec lui, puis notez ce qui a été fait.`) : ''}
    <div class="ec-totals"><div class="ec-total main"><span>Reçu par Mobile Money en ligne</span><strong>${money(reussis.reduce((s, p) => s + p.montant, 0))}</strong><em>${reussis.length} paiement(s)</em></div><div class="ec-total"><span>En attente de l'opérateur</span><strong>${attente.length}</strong></div><div class="ec-total"><span>Trop-perçus à régler</span><strong>${money(trop.reduce((s, p) => s + p.excedent, 0))}</strong></div></div>
    <div class="card"><div class="tbl-wrap"><table><thead><tr><th>Date</th><th>Élève</th><th>Opérateur</th><th>Montant</th><th>État</th><th>Reçu</th></tr></thead><tbody id="t-pel"></tbody></table></div><div id="t-pel-pager"></div></div>
    ${r ? `<details class="card" style="margin-top:12px"${!r.simulation && !r.mtn.url && !r.airtel.url ? ' open' : ''}><summary class="card-title">Contrats marchands</summary>
      <p class="sec-sub" style="margin:10px 0">Il faut un contrat « marchand » avec MTN ou Airtel : l'opérateur vous donne ces clés. Elles restent sur ce serveur et ne sont jamais montrées aux collègues. Faites un premier paiement de 100 FCFA vous-même avant d'en parler aux parents.</p>
      <div class="g2">${Object.entries(CHAMPS_PAIEMENT).map(([op, [nom, champs]]) => `<div><div class="sec-subtitle" style="margin-top:0">${nom}</div>${Object.entries(champs).map(([k, l]) => `<div class="fg"><label class="fl" for="pl-${op}-${k}">${esc(l)}</label><input class="fi mono" id="pl-${op}-${k}" value="${esc(r[op][k])}" autocomplete="off"/></div>`).join('')}</div>`).join('')}</div>
      <label class="sec-check"><input type="checkbox" id="pl-actif"${r.actif ? ' checked' : ''}/> Proposer le paiement en ligne aux parents</label>
      <div class="modal-ftr" style="border:0"><button class="btn btn-green" onclick="saveReglagesPaiement()">Enregistrer</button></div></details>` : ''}`;
  const badge = { 'Réussi': 'b-green', 'En attente': 'b-amber', 'À vérifier': 'b-red', 'Échoué': 'b-gray' };
  renderPaginatedTable('t-pel', paiements.map(p => { const e = eleveById(p.eleve_id), id = esc(p.id); return `<tr><td>${esc(instant(p.cree_le))}</td><td class="bold">${esc(nomEleve(e))}<div class="sec-sub">${esc(nomClasse(e?.classeId))}</div></td><td>${p.operateur === 'mtn' ? 'MTN' : 'Airtel'}<div class="sec-sub mono">+${esc(p.tel)}</div></td><td class="mono">${money(p.montant)}</td><td><span class="badge ${badge[p.statut]}">${esc(p.statut)}</span>${p.simulation ? ' <span class="badge b-blue">Simulation</span>' : ''}${p.message ? `<div class="sec-sub">${esc(p.message)}</div>` : ''}</td><td>${p.recu_num ? `<a href="#" class="mono" onclick="imprimerRecu('PA-${id}');return false">${esc(p.recu_num)}</a>` : ''}${['En attente', 'À vérifier'].includes(p.statut) ? `<button class="btn btn-outline btn-xs" onclick="verifierPaiement('${id}')">Vérifier</button>` : ''}${p.excedent && isDir() ? ` <button class="btn btn-danger btn-xs" onclick="reglerTropPercu('${id}')">Régler ${money(p.excedent)}</button>` : ''}</td></tr>`; }), 'Aucun paiement en ligne pour le moment', 6);
}
async function verifierPaiement(id){ try { const { paiement } = await apiCall('POST', '/ecole/paiements-en-ligne/' + encodeURIComponent(id) + '/verifier'); if (paiement.recu_num) await prendrePouls(); await chargerPaiementsEnLigne(); toast(paiement.statut, paiement.statut === 'Réussi' ? 'green' : 'amber'); } catch (e) { toast(e.message, 'red'); } }
function reglerTropPercu(id){
  ecModal('Régler le trop-perçu', '<div class="fg"><label class="fl">Ce qui a été fait *</label><input class="fi" id="tp-note" placeholder="Remboursé au parent en espèces, affecté au frère…"/></div><div class="sec-sub">Kinta garde cette note avec le paiement. Le remboursement lui-même se saisit dans Dépenses.</div>', async () => { try { await apiCall('POST', '/ecole/paiements-en-ligne/' + encodeURIComponent(id) + '/excedent', { note: gv('tp-note') }); closeM('m-ec'); await chargerPaiementsEnLigne(); } catch (e) { toast(e.message, 'red'); } });
}
async function saveReglagesPaiement(){
  const corps = { actif: g('pl-actif').checked }; for (const [op, [, champs]] of Object.entries(CHAMPS_PAIEMENT)) corps[op] = Object.fromEntries(Object.keys(champs).map(k => [k, gv('pl-' + op + '-' + k).trim()]));
  try { await apiCall('PUT', '/ecole/paiements-en-ligne', corps); await chargerPaiementsEnLigne(); toast('Réglages enregistrés', 'green'); } catch (e) { toast(e.message, 'red'); }
}

/* ════════════════ ALERTES SMS / WHATSAPP ════════════════ */
const CHAMPS_ALERTE = { http: { url: 'Adresse donnée par l\'opérateur, avec {numero} et {message}', cle: 'Clé (facultative)' }, twilio: { compte: 'Account SID', cle: 'Auth token', expediteur: 'Numéro ou nom de l\'expéditeur' }, whatsapp: { telephoneId: 'Phone number ID', cle: 'Jeton d\'accès permanent', modele: 'Nom du modèle accepté par Meta' } };
const MOTIFS_ALERTE = { absence: 'Absence du jour (10 minutes après l\'appel)', convocation: 'Convocation', incident: 'Incident transmis aux parents', annonce: 'Notification marquée « envoyer aussi par SMS »' };
async function chargerAlertes(){ svDonnees.alertes = await apiCall('GET', '/ecole/alertes'); renderAlertes(); }
function renderAlertes(){
  const { reglages: r, journal } = svDonnees.alertes, mois = journal.filter(a => a.statut === 'Envoyé' && String(a.envoye_le).startsWith(today().slice(0, 7))).length;
  g('sv-alertes').innerHTML = `${r ? `<div class="card" style="margin-bottom:12px"><div class="card-title" style="margin-bottom:10px">Réglages</div>${r.fictive ? alerteBloc('blue', 'Données fictives : les messages sont seulement simulés, car ces numéros inventés peuvent appartenir à de vraies personnes.') : ''}
      <div class="frow ec-frow"><div class="fg"><label class="fl" for="al-canal">Service d'envoi</label><select class="fs" id="al-canal" onchange="champsAlerte()"><option value="">Désactivé</option>${Object.entries(r.canaux).map(([k, n]) => `<option value="${k}"${r.canal === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></div><div class="fg"><label class="fl" for="al-max">Maximum de messages par jour</label><input class="fi" type="number" min="1" id="al-max" value="${esc(r.maxJour)}"/></div></div><div id="al-champs"></div>
      <div class="sec-subtitle">Prévenir le premier parent de la fiche pour</div><div class="choix">${Object.entries(MOTIFS_ALERTE).map(([k, t]) => `<label class="sec-check"><input type="checkbox" id="al-${k}"${r[k] ? ' checked' : ''}/> ${esc(t)}</label>`).join('')}</div>
      <p class="sec-sub" style="margin:10px 0">Chaque message est facturé par votre opérateur. La limite par jour évite une mauvaise surprise ; une absence n'est envoyée qu'une fois par élève et par jour.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-green" onclick="saveAlertes()">Enregistrer</button>${r.canal ? '<button class="btn btn-outline" onclick="essayerAlerte()">Envoyer un essai</button>' : ''}</div></div>` : ''}
    <div class="card"><div class="card-hdr"><div class="card-title">Messages</div><span class="sec-sub">${mois} envoyé(s) ce mois-ci</span></div><div class="tbl-wrap"><table><thead><tr><th>Date</th><th>Destinataire</th><th>Message</th><th>État</th></tr></thead><tbody id="t-alertes"></tbody></table></div><div id="t-alertes-pager"></div></div>`;
  if (r) champsAlerte();
  const badge = { 'Envoyé': 'b-green', 'Simulé': 'b-blue', 'En attente': 'b-amber', 'Échec': 'b-red', 'Annulé': 'b-gray' };
  renderPaginatedTable('t-alertes', journal.map(a => `<tr><td>${esc(instant(a.envoye_le || a.cree_le))}</td><td class="bold">${esc(a.destinataire || '')}<div class="sec-sub mono">+${esc(a.tel)}</div></td><td>${esc(a.texte)}</td><td><span class="badge ${badge[a.statut]}">${esc(a.statut)}</span>${a.erreur ? `<div class="sec-sub">${esc(a.erreur)}</div>` : ''}</td></tr>`), 'Aucun message', 4);
}
function champsAlerte(){ const r = svDonnees.alertes.reglages; g('al-champs').innerHTML = Object.entries(CHAMPS_ALERTE[gv('al-canal')] || {}).map(([k, l]) => `<div class="fg"><label class="fl" for="al-c-${k}">${esc(l)}</label><input class="fi mono" id="al-c-${k}" value="${esc(gv('al-canal') === r.canal ? r[k] || '' : '')}" autocomplete="off"/></div>`).join(''); }
async function saveAlertes(){
  const canal = gv('al-canal'), corps = { canal, maxJour: gv('al-max') }; for (const k of Object.keys(MOTIFS_ALERTE)) corps[k] = g('al-' + k).checked; for (const k of Object.keys(CHAMPS_ALERTE[canal] || {})) corps[k] = gv('al-c-' + k);
  try { await apiCall('PUT', '/ecole/alertes', corps); await chargerAlertes(); toast(canal ? 'Alertes activées' : 'Alertes désactivées', canal ? 'green' : 'amber'); } catch (e) { toast(e.message, 'red'); }
}
function essayerAlerte(){ ecModal('Envoyer un essai', '<div class="fg"><label class="fl">Votre numéro</label><input class="fi" type="tel" id="es-tel" placeholder="06 123 45 67"/></div>', async () => { try { const r = await apiCall('POST', '/ecole/alertes/essai', { tel: gv('es-tel') }); closeM('m-ec'); await chargerAlertes(); toast(r.simule ? 'Essai simulé : rien n\'a été envoyé' : 'Message remis à l\'opérateur : vérifiez votre téléphone', r.simule ? 'amber' : 'green'); } catch (e) { toast(e.message, 'red'); } }, 'Envoyer'); }

/* ════════════════ IMPORT DES ÉLÈVES ════════════════ */
let importLu = null;
function openImportEleves(){
  if (!canFin()) return; if (!classesTriees().length){ toast('Créez d\'abord les classes', 'amber'); return; }
  importLu = null; g('ie-fichier').value = ''; const mois = EC.moisDeLAnnee(annee());
  g('ie-depuis').innerHTML = mois.map(m => `<option value="${m.cle}">À partir de ${esc(m.label)}</option>`).join('') + '<option value="aucun">Ne créer aucun frais pour le moment</option>';
  renderImport(); openM('m-import-eleves');
}
function telechargerModele(){
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([IMPORT.modele(classesTriees())], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = 'Modele eleves Kinta.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
async function lireImport(input){
  const f = input.files?.[0]; if (!f) return;
  try { importLu = IMPORT.analyser(await IMPORT.lire(f.name, await f.arrayBuffer()), db, today()); } catch (e) { importLu = null; toast(e.message, 'red'); }
  input.value = ''; renderImport();
}
function renderImport(){
  const l = importLu?.lignes || [], bons = l.filter(x => !x.erreurs.length), mauvais = l.filter(x => x.erreurs.length), aVoir = bons.filter(x => x.remarques.length);
  g('ie-ok').disabled = !bons.length; g('ie-ok').textContent = bons.length ? 'Inscrire ' + bons.length + ' élève(s)' : 'Inscrire';
  g('ie-apercu').innerHTML = !importLu ? '' : `<div class="ec-totals"><div class="ec-total main"><span>Prêts à inscrire</span><strong>${bons.length}</strong></div><div class="ec-total"><span>Dont à compléter plus tard</span><strong>${aVoir.length}</strong></div><div class="ec-total"><span>Lignes refusées</span><strong class="${mauvais.length ? 'txt-red' : ''}">${mauvais.length}</strong></div></div>
    ${importLu.ignorees.length ? `<div class="sec-sub" style="margin-bottom:8px">Colonnes non reconnues, ignorées : ${esc(importLu.ignorees.join(', '))}</div>` : ''}
    <div class="tbl-wrap fe-scroll"><table><thead><tr><th>Ligne</th><th>Élève</th><th>Classe</th><th>Né(e) le</th><th>Parent</th><th>Contrôle</th></tr></thead><tbody>${[...mauvais, ...aVoir, ...bons.filter(x => !x.remarques.length)].slice(0, 300).map(x => `<tr><td>${x.ligne}</td><td class="bold">${esc(x.eleve.nom + ' ' + x.eleve.prenom)}</td><td>${esc(x.eleve.classeId ? nomClasse(x.eleve.classeId) : '—')}</td><td>${esc(fmtDate(x.eleve.dateNaissance) || '—')}</td><td>${esc(x.eleve.parents[0]?.nom || '')}<div class="sec-sub mono">${esc(x.eleve.parents[0]?.tel || '')}</div></td><td>${x.erreurs.length ? `<span class="badge b-red">Refusée</span><div class="sec-sub">${esc(x.erreurs.join(', '))}</div>` : x.remarques.length ? `<span class="badge b-amber">À compléter</span><div class="sec-sub">${esc(x.remarques.join(', '))}</div>` : '<span class="badge b-green">Bon</span>'}</td></tr>`).join('')}</tbody></table></div>${l.length > 300 ? `<div class="sec-sub">Les 300 premières lignes sont montrées ; toutes seront traitées.</div>` : ''}`;
}
async function validerImport(){
  const bons = (importLu?.lignes || []).filter(x => !x.erreurs.length), depuis = gv('ie-depuis'); if (!bons.length) return;
  g('ie-ok').disabled = true;
  const ok = await commitEcole(() => { IMPORT.inscrire(db, bons, { depuisMois: depuis, frais: depuis !== 'aucun', aujourdhui: today(), idGen: nid, demandePar: doitDemander() ? CU : null }); }, doitDemander() ? bons.length + ' demande(s) envoyée(s) au directeur : la période d\'inscription est terminée' : bons.length + ' élève(s) inscrit(s)');
  g('ie-ok').disabled = false; if (ok) closeM('m-import-eleves');
}

/* ── Tableau de bord : ce qui demande une décision de la direction ── */
const _servicesDash = window.renderDash;
window.renderDash = function(){
  _servicesDash(); const box = g('ed-securite'); if (!box) return; if (!isDir()){ box.innerHTML = ''; return; }
  const fictif = !!db.reglagesEcole?.donneesFictives, s = etatServeur.sauvegarde, out = [], aller = t => `<button class="btn btn-green btn-sm" onclick="svTab='${t}';nav('services')">Voir</button>`;
  if (s?.alerte && !fictif) out.push(alerteBloc('red', s.configuree ? '<strong>Pas de copie des données depuis plus de 3 jours.</strong> Branchez la clé de sauvegarde.' : '<strong>Vos données ne sont que sur cet ordinateur.</strong> Branchez une clé USB et activez la sauvegarde automatique.', aller('sauvegardes')));
  if (!db.reglagesPaie?.verifie && !fictif && (db.employes || []).length) out.push(alerteBloc('amber', '<strong>Taux CNSS et impôt non vérifiés.</strong> Montrez-les à un comptable avant de payer les salaires.', `<button class="btn btn-outline btn-sm" onclick="paieTab='reglages';nav('paie')">Voir les taux</button>`));
  box.innerHTML = out.join('');
};
