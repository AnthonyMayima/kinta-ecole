'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — ÉTAPE 4 : PERSONNEL, STATISTIQUES, ESPACE PARENTS
   Présences et paie du personnel (avances, CNSS, impôt, fiche de paie),
   statistiques de la direction, codes d'accès et publication de l'espace parents.
════════════════════════════════════════════ */
Object.assign(PAGE_TITLES, { paie: 'Paie & présences', stats: 'Statistiques', parents: 'Accès parents & élèves', caisse: 'Caisse (tenues, fournitures)', produits: 'Articles & stock' });
Object.assign(PAGE_RENDERERS, { paie: () => switchPaieTab(paieTab), stats: () => renderStats(), parents: () => renderParents(true) });
const employesActifs = () => (db.employes || []).filter(e => e.actif !== false);
const nomEmploye = e => e ? (e.prenom || '') + ' ' + (e.nom || '') : '—';
const moisCourant = () => today().slice(0, 7);

/* ════════════════ PAIE ════════════════ */
let paieTab = 'paie';
function switchPaieTab(tab){
  paieTab = tab; ensureEcole();
  ['paie', 'presences', 'avances', 'reglages'].forEach(t => { g('py-tab-' + t)?.classList.toggle('on', t === tab); const p = g('py-pane-' + t); if (p) p.style.display = t === tab ? '' : 'none'; });
  ({ paie: renderPaie, presences: renderPresences, avances: renderAvances, reglages: renderReglagesPaie })[tab]();
}
const avancesDuMois = (employeId, mois) => (db.avances || []).filter(a => a.employeId === employeId && a.moisRetenue === mois).reduce((s, a) => s + Number(a.montant || 0), 0);
const absencesPersonnelMois = (employeId, mois) => (db.presencesPersonnel || []).filter(p => p.employeId === employeId && p.date.startsWith(mois) && ['Absent', 'Retard'].includes(p.statut));
function lignePaie(e, mois){
  const enreg = (db.paies || []).find(p => p.employeId === e.id && p.mois === mois);
  if (enreg) return { ...enreg, enregistree: true };
  const primes = Number(document.querySelector(`#t-paie tr[data-emp="${CSS.escape(e.id)}"] [data-f=primes]`)?.value || 0);
  const calc = SC.calculPaie(Number(e.salaire || 0) + primes, db.reglagesPaie, avancesDuMois(e.id, mois));
  return { employeId: e.id, mois, salaireBase: Number(e.salaire || 0), primes, ...calc, enregistree: false };
}
function renderPaie(){
  const mois = g('py-mois').value || (g('py-mois').value = moisCourant());
  g('py-alerte').innerHTML = db.reglagesPaie?.verifie ? '' : `<div class="alert-box ab-amber" style="margin-bottom:12px"><span>⚠</span><span>Les taux CNSS et d'impôt n'ont pas encore été vérifiés par un comptable. Vérifiez-les dans l'onglet « Taux CNSS et impôt » avant de payer de vrais salaires.</span></div>`;
  const lignes = employesActifs().map(e => ({ e, l: lignePaie(e, mois) }));
  const tot = k => lignes.reduce((s, x) => s + Number(x.l[k] || 0), 0);
  const payes = lignes.filter(x => x.l.payeLe);
  g('py-totaux').innerHTML = `<div class="ec-total main"><span>Net à payer</span><strong>${money(tot('net'))}</strong><em>${lignes.length} employé(s) · ${payes.length} payé(s)</em></div><div class="ec-total"><span>Masse salariale brute</span><strong>${money(tot('brut'))}</strong></div><div class="ec-total"><span>CNSS salariés</span><strong>${money(tot('cnss'))}</strong></div><div class="ec-total"><span>Impôt retenu (ITS)</span><strong>${money(tot('its'))}</strong></div><div class="ec-total"><span>Charges patronales estimées</span><strong>${money(tot('chargesEmployeur'))}</strong></div>`;
  g('t-paie').innerHTML = lignes.map(({ e, l }) => { const abs = absencesPersonnelMois(e.id, mois); return `<tr data-emp="${esc(e.id)}"><td class="bold">${esc(nomEmploye(e))}<div class="sec-sub">${esc(e.poste || '')}</div></td><td class="mono">${money(l.salaireBase)}</td>
    <td>${l.enregistree ? money(l.primes) : `<input class="fi" type="number" min="0" data-f="primes" value="${esc(l.primes || '')}" placeholder="0" oninput="renderPaieLigne('${esc(e.id)}')" style="max-width:110px"/>`}</td>
    <td class="mono" data-f="brut">${money(l.brut)}</td><td class="mono" data-f="cnss">${money(l.cnss)}</td><td class="mono" data-f="its">${money(l.its)}</td><td class="mono">${l.avances ? money(l.avances) : '—'}</td><td class="mono bold" data-f="net">${money(l.net)}</td>
    <td>${abs.length ? `<span class="badge b-amber">${abs.filter(a => a.statut === 'Absent').length} abs. · ${abs.filter(a => a.statut === 'Retard').length} ret.</span>` : '—'}</td>
    <td>${l.payeLe ? `<span class="badge b-green">Payé le ${esc(fmtDate(l.payeLe))}</span>` : '<span class="badge b-gray">À payer</span>'}</td>
    <td><div style="display:flex;gap:5px">${l.payeLe ? '' : `<button class="btn btn-green btn-xs" onclick="payerSalaire('${esc(e.id)}')">Payer</button>`}<button class="btn btn-outline btn-xs" onclick="imprimerFichePaie('${esc(e.id)}')">${icon('printer')} Fiche</button>${l.payeLe ? `<button class="btn btn-danger btn-xs" onclick="annulerPaie('${esc(e.id)}')" title="Annuler le paiement">×</button>` : ''}</div></td></tr>`; }).join('') || emptyR(11, 'Aucun employé. Ajoutez le personnel dans la page Personnel.');
}
function renderPaieLigne(employeId){
  const e = employesActifs().find(x => x.id === employeId), l = lignePaie(e, g('py-mois').value);
  const tr = document.querySelector(`#t-paie tr[data-emp="${CSS.escape(employeId)}"]`);
  ['brut', 'cnss', 'its', 'net'].forEach(k => tr.querySelector(`[data-f=${k}]`).textContent = money(l[k]));
}
function payerSalaire(employeId){
  const e = employesActifs().find(x => x.id === employeId), mois = g('py-mois').value, l = lignePaie(e, mois);
  ecModal('Payer le salaire — ' + nomEmploye(e), `<div class="alert-box ab-blue" style="margin-bottom:12px"><span>ℹ</span><span>${esc(EC.labelMois(mois))} : brut ${money(l.brut)} − CNSS ${money(l.cnss)} − impôt ${money(l.its)}${l.avances ? ' − avances ' + money(l.avances) : ''} = <strong>net ${money(l.net)}</strong></span></div><div class="frow ec-frow"><div class="fg"><label class="fl">Mode</label><select class="fs" id="ps-mode">${['Espèces', 'Virement', 'Mobile Money (MTN)', 'Mobile Money (Airtel)', 'Chèque'].map(m => `<option>${m}</option>`).join('')}</select></div><div class="fg"><label class="fl">Date</label><input class="fi" type="date" id="ps-date" value="${today()}"/></div></div>`, async () => {
    const date = gv('ps-date') || today(), mode = gv('ps-mode');
    const ok = await commitEcole(() => {
      const p = { id: nid('PY'), ...l, enregistree: undefined, payeLe: date, mode, par: CU?.label };
      delete p.enregistree;
      db.paies = [...db.paies.filter(x => !(x.employeId === employeId && x.mois === mois)), p];
      db.mouvements.unshift({ id: 'MV' + p.id, date, lib: 'Salaire ' + EC.labelMois(mois) + ' — ' + nomEmploye(e), type: 'out', montant: p.net, mode, paieId: p.id });
      (db.avances || []).forEach(a => { if (a.employeId === employeId && a.moisRetenue === mois) a.retenue = true; });
    }, 'Salaire de ' + nomEmploye(e) + ' payé');
    if (ok){ closeM('m-ec'); imprimerFichePaie(employeId); }
  }, 'Payer ' + money(l.net));
}
async function payerTout(){
  const mois = g('py-mois').value, aPayer = employesActifs().filter(e => !(db.paies || []).some(p => p.employeId === e.id && p.mois === mois && p.payeLe));
  if (!aPayer.length){ toast('Tous les salaires du mois sont payés', 'amber'); return; }
  const total = aPayer.reduce((s, e) => s + lignePaie(e, mois).net, 0);
  // Aperçu obligatoire : bénéficiaires, montants, période et total, puis validation cochée.
  const lignes = aPayer.map(e => { const l = lignePaie(e, mois); return `<tr><td>${esc(nomEmploye(e))}</td><td class="mono">${money(l.brut)}</td><td class="mono">${l.avances ? money(l.avances) : '—'}</td><td class="mono bold">${money(l.net)}</td></tr>`; }).join('');
  ecModal('Payer les salaires — ' + EC.labelMois(mois), `<div class="alert-box ab-amber" style="margin-bottom:10px"><span>⚠</span><span>${aPayer.length} salaire(s) seront marqués payés en espèces aujourd'hui (${esc(fmtDate(today()))}) et ${money(total)} sortiront de la trésorerie.</span></div>
    <div class="tbl-wrap"><table><thead><tr><th>Employé</th><th>Brut</th><th>Avances retenues</th><th>Net à payer</th></tr></thead><tbody>${lignes}</tbody><tfoot><tr><td class="bold">Total</td><td></td><td></td><td class="mono bold">${money(total)}</td></tr></tfoot></table></div>
    <label class="sec-check" style="margin-top:12px"><input type="checkbox" id="py-tout-ok"/> J'ai vérifié la liste et je confirme le paiement de ${money(total)}</label>`, () => {
    if (!g('py-tout-ok').checked){ toast('Cochez la case de confirmation après avoir vérifié la liste', 'red'); return; }
    closeM('m-ec'); payerToutConfirme(mois, aPayer);
  }, 'Payer ' + money(total));
}
async function payerToutConfirme(mois, aPayer){
  await commitEcole(() => {
    aPayer.forEach(e => { const l = lignePaie(e, mois); const p = { id: nid('PY'), employeId: e.id, mois, salaireBase: l.salaireBase, primes: l.primes, brut: l.brut, cnss: l.cnss, its: l.its, avances: l.avances, net: l.net, chargesEmployeur: l.chargesEmployeur, payeLe: today(), mode: 'Espèces', par: CU?.label };
      db.paies = [...db.paies.filter(x => !(x.employeId === e.id && x.mois === mois)), p];
      db.mouvements.unshift({ id: 'MV' + p.id, date: today(), lib: 'Salaire ' + EC.labelMois(mois) + ' — ' + nomEmploye(e), type: 'out', montant: p.net, mode: 'Espèces', paieId: p.id });
      (db.avances || []).forEach(a => { if (a.employeId === e.id && a.moisRetenue === mois) a.retenue = true; }); });
  }, aPayer.length + ' salaire(s) payé(s)');
}
function annulerPaie(employeId){
  const mois = g('py-mois').value, p = db.paies.find(x => x.employeId === employeId && x.mois === mois);
  confirmDo('Annuler le paiement de ce salaire ? La sortie d\'argent sera retirée de la trésorerie.', () => commitEcole(() => { db.paies = db.paies.filter(x => x !== p); db.mouvements = db.mouvements.filter(m => m.paieId !== p.id); (db.avances || []).forEach(a => { if (a.employeId === employeId && a.moisRetenue === mois) a.retenue = false; }); }, 'Paiement annulé'));
}
function imprimerFichePaie(employeId){
  const e = (db.employes || []).find(x => x.id === employeId), mois = g('py-mois').value || moisCourant(), l = lignePaie(e, mois), r = db.reglagesPaie;
  imprimer('Bulletin de paie — ' + nomEmploye(e), `<h2 class="doc-title">BULLETIN DE PAIE — ${esc(EC.labelMois(mois).toUpperCase())}</h2>
    <table><tr><td>Employé : <strong>${esc(nomEmploye(e))}</strong></td><td>Poste : ${esc(e.poste || '')}</td></tr><tr><td>Date d'embauche : ${esc(fmtDate(e.date || ''))}</td><td>Téléphone : ${esc(e.tel || '')}</td></tr></table>
    <table style="margin-top:12px"><thead><tr><th>Rubrique</th><th class="r">Base</th><th class="r">Taux</th><th class="r">Retenue</th><th class="r">Montant</th></tr></thead><tbody>
      <tr><td>Salaire de base</td><td class="r"></td><td></td><td></td><td class="r">${money(l.salaireBase)}</td></tr>
      ${l.primes ? `<tr><td>Primes et indemnités</td><td></td><td></td><td></td><td class="r">${money(l.primes)}</td></tr>` : ''}
      <tr class="tot"><td>SALAIRE BRUT</td><td></td><td></td><td></td><td class="r">${money(l.brut)}</td></tr>
      <tr><td>CNSS (part salariale)</td><td class="r">${money(Math.min(l.brut, r.cnssPlafond))}</td><td class="r">${r.cnssTaux} %</td><td class="r">${money(l.cnss)}</td><td></td></tr>
      <tr><td>Impôt sur les traitements et salaires (ITS)</td><td></td><td></td><td class="r">${money(l.its)}</td><td></td></tr>
      ${l.avances ? `<tr><td>Avances sur salaire</td><td></td><td></td><td class="r">${money(l.avances)}</td><td></td></tr>` : ''}
      <tr class="tot"><td>NET À PAYER</td><td></td><td></td><td class="r">${money(l.cnss + l.its + l.avances)}</td><td class="r">${money(l.net)}</td></tr></tbody></table>
    <p>Arrêté le présent bulletin à la somme nette de : <em>${esc(enLettres(l.net))} francs CFA</em>.</p>
    <p class="sec-sub">Charges patronales estimées : ${money(l.chargesEmployeur)}${l.payeLe ? ' · Payé le ' + esc(fmtDate(l.payeLe)) + ' (' + esc(l.mode || '') + ')' : ''}</p>
    ${r.verifie ? '' : '<p style="color:#b45309">Taux non encore vérifiés par un comptable.</p>'}
    <div class="sign"><div>Signature de l'employeur</div><div>Signature de l'employé</div></div>`);
}
function imprimerEtatPaie(){
  const mois = g('py-mois').value, lignes = employesActifs().map(e => ({ e, l: lignePaie(e, mois) }));
  const t = k => money(lignes.reduce((s, x) => s + Number(x.l[k] || 0), 0));
  imprimer('État de paie — ' + EC.labelMois(mois), `<h2 class="doc-title">ÉTAT DE PAIE — ${esc(EC.labelMois(mois).toUpperCase())}</h2><table><thead><tr><th>Employé</th><th>Poste</th><th class="r">Brut</th><th class="r">CNSS</th><th class="r">ITS</th><th class="r">Avances</th><th class="r">Net</th><th>Signature</th></tr></thead><tbody>${lignes.map(({ e, l }) => `<tr><td>${esc(nomEmploye(e))}</td><td>${esc(e.poste || '')}</td><td class="r">${money(l.brut)}</td><td class="r">${money(l.cnss)}</td><td class="r">${money(l.its)}</td><td class="r">${money(l.avances)}</td><td class="r"><strong>${money(l.net)}</strong></td><td style="width:110px"></td></tr>`).join('')}<tr class="tot"><td colspan="2">TOTAL</td><td class="r">${t('brut')}</td><td class="r">${t('cnss')}</td><td class="r">${t('its')}</td><td class="r">${t('avances')}</td><td class="r">${t('net')}</td><td></td></tr></tbody></table><div class="sign"><div>Le comptable</div><div>Le Directeur / La Directrice</div></div>`, { paysage: true });
}
function renderPresences(){
  if (!g('pp-date').value) g('pp-date').value = today();
  const date = g('pp-date').value, mois = date.slice(0, 7);
  g('t-presences').innerHTML = employesActifs().map(e => { const p = (db.presencesPersonnel || []).find(x => x.employeId === e.id && x.date === date); const m = (db.presencesPersonnel || []).filter(x => x.employeId === e.id && x.date.startsWith(mois));
    return `<tr data-emp="${esc(e.id)}"><td class="bold">${esc(nomEmploye(e))}</td><td>${esc(e.poste || '')}</td><td><select class="fs" data-f="statut">${['Présent', 'Absent', 'Retard', 'Congé', 'Permission'].map(s => `<option${(p?.statut || 'Présent') === s ? ' selected' : ''}>${s}</option>`).join('')}</select></td><td><input class="fi" data-f="motif" value="${esc(p?.motif || '')}" placeholder="Maladie, mission…"/></td><td><span class="sec-sub">${m.filter(x => x.statut === 'Absent').length} absence(s) · ${m.filter(x => x.statut === 'Retard').length} retard(s)</span></td></tr>`; }).join('') || emptyR(5, 'Aucun employé');
}
async function savePresences(){
  const date = g('pp-date').value;
  const lignes = [...g('t-presences').querySelectorAll('tr[data-emp]')].map(tr => ({ employeId: tr.dataset.emp, statut: tr.querySelector('[data-f=statut]').value, motif: tr.querySelector('[data-f=motif]').value.trim() }));
  await commitEcole(() => { db.presencesPersonnel = [...db.presencesPersonnel.filter(p => p.date !== date), ...lignes.filter(l => l.statut !== 'Présent').map(l => ({ id: nid('PP'), date, ...l }))]; }, 'Présences du ' + fmtDate(date) + ' enregistrées');
}
function renderAvances(){
  g('t-avances').innerHTML = (db.avances || []).slice().sort((a, b) => b.date.localeCompare(a.date)).map(a => { const e = (db.employes || []).find(x => x.id === a.employeId); return `<tr><td>${esc(fmtDate(a.date))}</td><td class="bold">${esc(nomEmploye(e))}</td><td class="mono">${money(a.montant)}</td><td>${esc(EC.labelMois(a.moisRetenue))}</td><td>${esc(a.motif || '')}</td><td>${a.retenue ? '<span class="badge b-green">Retenue sur la paie</span>' : '<span class="badge b-amber">À retenir</span>'}</td><td>${a.retenue ? '' : `<button class="btn btn-danger btn-xs" onclick="supprimerAvance('${esc(a.id)}')">×</button>`}</td></tr>`; }).join('') || emptyR(7, 'Aucune avance');
}
function openAvance(){
  ecModal('Nouvelle avance sur salaire', `<div class="fg"><label class="fl">Employé *</label><select class="fs" id="av-emp">${employesActifs().map(e => `<option value="${esc(e.id)}">${esc(nomEmploye(e))} — ${money(e.salaire || 0)}</option>`).join('')}</select></div><div class="frow ec-frow"><div class="fg"><label class="fl">Montant (FCFA) *</label><input class="fi" type="number" min="1" id="av-montant"/></div><div class="fg"><label class="fl">Date</label><input class="fi" type="date" id="av-date" value="${today()}"/></div><div class="fg"><label class="fl">Retenue sur la paie de</label><input class="fi" type="month" id="av-mois" value="${moisCourant()}"/></div></div><div class="frow ec-frow"><div class="fg"><label class="fl">Versée par</label><select class="fs" id="av-mode">${['Espèces', 'Mobile Money (MTN)', 'Mobile Money (Airtel)', 'Virement'].map(m => `<option>${m}</option>`).join('')}</select></div><div class="fg"><label class="fl">Motif</label><input class="fi" id="av-motif"/></div></div>`, async () => {
    const montant = Math.round(Number(gv('av-montant')) || 0), employeId = gv('av-emp'), e = (db.employes || []).find(x => x.id === employeId);
    if (!e || montant <= 0){ toast('Employé et montant requis', 'red'); return; }
    if (montant > Number(e.salaire || 0)){ toast('L\'avance dépasse le salaire mensuel', 'red'); return; }
    const ok = await commitEcole(() => { const a = { id: nid('AV'), employeId, montant, date: gv('av-date') || today(), moisRetenue: gv('av-mois') || moisCourant(), motif: gv('av-motif').trim(), mode: gv('av-mode') }; db.avances.push(a); db.mouvements.unshift({ id: 'MV' + a.id, date: a.date, lib: 'Avance sur salaire — ' + nomEmploye(e), type: 'out', montant, mode: a.mode, avanceId: a.id }); }, 'Avance enregistrée');
    if (ok) closeM('m-ec');
  });
}
function supprimerAvance(id){ confirmDo('Supprimer cette avance ? La sortie d\'argent sera retirée de la trésorerie.', () => commitEcole(() => { db.avances = db.avances.filter(a => a.id !== id); db.mouvements = db.mouvements.filter(m => m.avanceId !== id); }, 'Avance supprimée')); }
function renderReglagesPaie(){
  const r = db.reglagesPaie;
  g('rp-cnss').value = r.cnssTaux; g('rp-plafond').value = r.cnssPlafond; g('rp-employeur').value = r.cnssEmployeurTaux; g('rp-abattement').value = r.itsAbattement; g('rp-verifie').checked = !!r.verifie;
  g('rp-comptable-bloc').style.display = r.verifie ? '' : 'none'; g('rp-comptable').value = r.verifiePar || ''; sg('rp-verification', r.verifie && r.verifieLe ? 'Vérifiés le ' + fmtDate(r.verifieLe) + (r.verifiePar ? ' par ' + r.verifiePar : '') + '. Si vous changez un taux, faites-le vérifier de nouveau.' : 'Ces taux sont une proposition de départ : Kinta ne peut pas garantir qu\'ils sont à jour.');
  g('rp-tranches').innerHTML = (r.itsTranches || []).map(t => `<tr><td><input class="fi" type="number" data-f="jusqua" value="${t.jusqua ?? ''}" placeholder="au-delà"/></td><td><input class="fi" type="number" step="0.01" data-f="taux" value="${t.taux}"/></td></tr>`).join('');
}
async function saveReglagesPaie(){
  const tranches = [...g('rp-tranches').querySelectorAll('tr')].map(tr => ({ jusqua: tr.querySelector('[data-f=jusqua]').value === '' ? null : Number(tr.querySelector('[data-f=jusqua]').value), taux: Number(tr.querySelector('[data-f=taux]').value) || 0 }));
  const verifie = g('rp-verifie').checked, comptable = gv('rp-comptable').trim(), avant = db.reglagesPaie;
  if (verifie && !comptable){ toast('Indiquez le nom du comptable qui a vérifié', 'red'); return; }
  const taux = r => JSON.stringify([Number(r.cnssTaux), Number(r.cnssPlafond), Number(r.cnssEmployeurTaux), Number(r.itsAbattement), r.itsTranches]);
  const changes = taux(avant) !== taux({ cnssTaux: gv('rp-cnss'), cnssPlafond: gv('rp-plafond'), cnssEmployeurTaux: gv('rp-employeur'), itsAbattement: gv('rp-abattement'), itsTranches: tranches });
  if (verifie && avant.verifie && changes && !confirm('Vous changez un taux déjà vérifié. ' + comptable + ' a-t-il (elle) validé ces nouveaux taux ?')) return;
  await commitEcole(() => { db.reglagesPaie = { ...db.reglagesPaie, verifiePar: verifie ? comptable : '', verifieLe: verifie ? (avant.verifie && !changes && avant.verifiePar === comptable && avant.verifieLe || today()) : '', cnssTaux: Number(gv('rp-cnss')) || 0, cnssPlafond: Number(gv('rp-plafond')) || 0, cnssEmployeurTaux: Number(gv('rp-employeur')) || 0, itsAbattement: Number(gv('rp-abattement')) || 0, itsTranches: tranches, verifie }; }, 'Taux de paie enregistrés');
}

/* Statistiques : voir ecole-stats.js */

/* ════════════════ ESPACE PARENTS ════════════════ */
function familles(){
  const map = new Map();
  for (const e of actifs()) for (const p of e.parents || []) for (const tel of [p.tel, p.tel2]){
    const cle = SC.telCle(tel); if (!cle) continue;
    const f = map.get(cle) || { cle, tel, nom: p.nom || '', enfants: [] };
    if (!f.enfants.some(x => x.id === e.id)) f.enfants.push(e);
    map.set(cle, f);
  }
  return [...map.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}
const codeAleatoire = n => { const a = new Uint32Array(n); crypto.getRandomValues(a); return [...a].map(x => x % 10).join(''); };
function renderParents(init){
  ensureEcole();
  if (init && isDir()){ const r = db.reglagesEcole; g('ep-code').value = r.codeEcole || ''; g('ep-url').value = r.urlEnLigne || ''; g('ep-cle').value = r.cleSynchro || ''; apiCall('GET', '/ecole/parents/etat').then(x => { const s = x.synchro; sg('ep-etat', s ? (s.ok ? resultatEchange(s) : 'Dernier échange échoué : ' + s.message) : r.urlEnLigne ? 'Pas encore d\'échange depuis le démarrage du serveur' : ''); }).catch(() => {}); }
  const q = (gv('ep-q') || '').toLocaleLowerCase('fr'), f = gv('ep-filtre'), vue = gv('ep-vue') || 'familles';
  remplirSelectClasses(g('ep-classe'), { tous: true });
  const cl = gv('ep-classe'), enTete = l => { g('t-parents-tete').innerHTML = '<tr>' + l.map(t => `<th>${t}</th>`).join('') + '</tr>'; };
  if (vue === 'eleves'){
    // Tous les élèves, même sans parent joignable : on voit tout de suite qui n'a pas d'accès.
    const parCle = new Map(familles().map(x => [x.cle, x])), clesDe = e => [...new Set((e.parents || []).flatMap(p => [p.tel, p.tel2]).map(SC.telCle).filter(Boolean))];
    const eleves = actifs().filter(e => { const code = clesDe(e).some(c => db.codesParents[c]); return (!cl || e.classeId === cl) && (!f || (f === 'avec') === code) && (!q || [nomEleve(e), e.matricule, ...(e.parents || []).flatMap(p => [p.nom, p.tel])].join(' ').toLocaleLowerCase('fr').includes(q)); }).sort((a, b) => EC.ordreNiveau(classeById(a.classeId)?.niveau) - EC.ordreNiveau(classeById(b.classeId)?.niveau) || nomEleve(a).localeCompare(nomEleve(b), 'fr'));
    enTete(['Élève', 'Classe', 'Parents', 'Code parent', 'Espace élève']);
    sg('ep-nb', eleves.length + ' élève(s)');
    return renderPaginatedTable('t-parents', eleves.map(e => { const cles = clesDe(e); return `<tr><td class="bold">${esc(nomEleve(e))}<div class="sec-sub mono">${esc(e.matricule || '')}</div></td><td>${esc(nomClasse(e.classeId))}</td><td>${(e.parents || []).map(p => esc(p.nom || p.lien || 'Parent') + ' <span class="sec-sub mono">' + esc(p.tel || 'sans numéro') + '</span>').join('<br>') || '<span class="txt-red">Aucun parent</span>'}</td><td>${cles.map(c => db.codesParents[c] ? `<strong class="mono ep-code">${esc(db.codesParents[c].code)}</strong>` : `<button class="btn btn-outline btn-xs" onclick="genererCode('${esc(c)}')">Créer (${esc(parCle.get(c)?.nom || c)})</button>`).join('<br>') || '<span class="sec-sub">Numéro à compléter</span>'}</td><td>${!EC.espaceEleve(db, e) ? '<span class="sec-sub">À partir de la 4e</span>' : `<button class="btn btn-outline btn-xs" onclick="openCodeEleve('${esc(e.id)}')">${codeEleve(e.id) ? 'Voir le code' : 'Créer le code'}</button>`}</td></tr>`; }), 'Aucun élève', 5);
  }
  enTete(['Parent', 'Téléphone', 'Enfants', 'Code d\'accès', 'Actions']);
  const liste = familles().filter(x => (!cl || x.enfants.some(e => e.classeId === cl)) && (!f || (f === 'sans' ? !db.codesParents[x.cle] : !!db.codesParents[x.cle])) && (!q || (x.nom + ' ' + x.tel + ' ' + x.enfants.map(nomEleve).join(' ')).toLocaleLowerCase('fr').includes(q)));
  sg('ep-nb', liste.length + ' famille(s)');
  const rows = liste.map(x => { const c = db.codesParents[x.cle]; return `<tr><td class="bold">${esc(x.nom || '—')}</td><td class="mono">${esc(x.tel)}</td><td>${x.enfants.map(e => esc(nomEleve(e)) + ' <span class="sec-sub">(' + esc(nomClasse(e.classeId)) + ')</span>').join('<br>')}</td><td>${c ? `<strong class="mono ep-code">${esc(c.code)}</strong>` : '<span class="sec-sub">Pas de code</span>'}</td><td><div style="display:flex;gap:5px;flex-wrap:wrap"><button class="btn btn-outline btn-xs" onclick="genererCode('${esc(x.cle)}')">${c ? 'Nouveau code' : 'Créer un code'}</button>${c ? `<button class="btn btn-outline btn-xs" onclick="imprimerCodes(['${esc(x.cle)}'])">${icon('printer')}</button>${boutonsMessage(x.tel, messageCode(x, c.code))}<button class="btn btn-danger btn-xs" onclick="retirerCode('${esc(x.cle)}')" title="Retirer l'accès">×</button>` : ''}</div></td></tr>`; });
  renderPaginatedTable('t-parents', rows, 'Aucune famille avec un numéro de téléphone valide', 5);
}
// « localhost » ne fonctionne que sur cet ordinateur : on donne son adresse sur le réseau.
const origineReseau = () => ['localhost', '127.0.0.1'].includes(location.hostname) && adresseReseau ? location.protocol + '//' + adresseReseau + (location.port ? ':' + location.port : '') : location.origin;
const adresseParents = () => (db.reglagesEcole.urlEnLigne ? db.reglagesEcole.urlEnLigne.replace(/\/+$/, '') : origineReseau()) + '/parents';
const messageCode = (f, code) => `Bonjour ${f.nom || ''}, voici votre accès à l'espace parents de ${db.settings.nom} : ${adresseParents()} — Code école : ${db.reglagesEcole.codeEcole || '(à venir)'} — Téléphone : ${f.tel} — Code : ${code}. Vous y verrez les notes, absences et paiements de vos enfants.`;
async function assurerCodeEcole(){
  if (db.reglagesEcole.codeEcole) return true;
  const base = String(db.settings.nom || 'ECOLE').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4) || 'ECO';
  return commitEcole(() => { db.reglagesEcole = { ...db.reglagesEcole, codeEcole: base + codeAleatoire(3) }; });
}
async function genererCode(cle){ if (!db.reglagesEcole.codeEcole && !(await assurerCodeEcole())) return; await commitEcole(() => { db.codesParents = { ...db.codesParents, [cle]: { code: codeAleatoire(6), creeLe: today() } }; }, 'Code créé'); }
async function genererTousCodes(){
  const manquants = familles().filter(f => !db.codesParents[f.cle]);
  if (!manquants.length){ toast('Toutes les familles ont déjà un code', 'amber'); return; }
  if (!db.reglagesEcole.codeEcole && !(await assurerCodeEcole())) return;
  await commitEcole(() => { const c = { ...db.codesParents }; manquants.forEach(f => c[f.cle] = { code: codeAleatoire(6), creeLe: today() }); db.codesParents = c; }, manquants.length + ' code(s) créé(s)');
}
function retirerCode(cle){ confirmDo('Retirer l\'accès de cette famille à l\'espace parents ?', () => commitEcole(() => { const c = { ...db.codesParents }; delete c[cle]; db.codesParents = c; }, 'Accès retiré')); }
function imprimerCodes(cles){
  const liste = familles().filter(f => db.codesParents[f.cle] && (!cles || cles.includes(f.cle)));
  if (!liste.length){ toast('Aucun code à imprimer : créez d\'abord les codes', 'amber'); return; }
  imprimer('Codes d\'accès des parents', `<div class="codes">${liste.map(f => `<div class="code-card"><div class="code-h">${esc(db.settings.nom)} — Espace parents</div><div>Parent : <strong>${esc(f.nom || '')}</strong></div><div>Enfant(s) : ${f.enfants.map(e => esc(e.prenom + ' ' + e.nom) + ' (' + esc(nomClasse(e.classeId)) + ')').join(', ')}</div><div class="code-grid"><span>Adresse</span><strong>${esc(adresseParents())}</strong><span>Code école</span><strong>${esc(db.reglagesEcole.codeEcole || '')}</strong><span>Téléphone</span><strong>${esc(f.tel)}</strong><span>Code</span><strong class="code-big">${esc(db.codesParents[f.cle].code)}</strong></div><div class="code-f">Gardez ce code pour vous. En cas de perte, demandez un nouveau code au secrétariat.</div></div>`).join('')}</div>`, { sansEntete: true });
}
function genererCodeEcole(){ const base = String(db.settings.nom || 'ECOLE').normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 4) || 'ECO'; g('ep-code').value = base + codeAleatoire(3); }
function genererCle(){ const a = new Uint8Array(18); crypto.getRandomValues(a); g('ep-cle').value = [...a].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function saveAccesParents(){
  const code = gv('ep-code').trim().toUpperCase(), url = gv('ep-url').trim(), cle = gv('ep-cle').trim();
  if (code && !/^[A-Z0-9-]{4,20}$/.test(code)){ toast('Code de l\'école : 4 à 20 lettres ou chiffres', 'red'); return; }
  if (url && !/^https?:\/\//.test(url)){ toast('L\'adresse doit commencer par https://', 'red'); return; }
  if (url && cle.length < 16){ toast('La clé de synchronisation doit faire au moins 16 caractères (bouton Générer)', 'red'); return; }
  await commitEcole(() => { db.reglagesEcole = { ...db.reglagesEcole, codeEcole: code, urlEnLigne: url, cleSynchro: cle }; }, 'Accès des parents enregistré');
}
const resultatEchange = r => 'Échange réussi le ' + new Date(r.date).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'short' }) + ' : ' + r.familles + ' famille(s) et ' + r.eleves + ' élève(s) ont accès en ligne' + (r.recus ? ', ' + r.recus + ' envoi(s) reçu(s)' : '') + (r.paiements ? ', ' + r.paiements + ' paiement(s) reçu(s)' : '') + (r.documents ? ', ' + r.documents + ' document(s) publié(s)' : '') + (r.documentsEnAttente ? ', ' + r.documentsEnAttente + ' document(s) à renvoyer' : '');
async function synchroniserParents(){
  if (!await persistServer()) return;
  sg('ep-etat', 'Échange en cours…');
  try { const r = await apiCall('POST', '/ecole/parents/synchroniser'); sg('ep-etat', resultatEchange(r)); toast('Espace des familles à jour en ligne', 'green'); if (r.recus || r.paiements) prendrePouls(); }
  catch (e) { sg('ep-etat', 'Échec : ' + e.message); toast(e.message, 'red'); }
}

/* ── Tableau de bord : pédagogie et vie scolaire ── */
const _adminDash = window.renderDash;
window.renderDash = function(){
  _adminDash();
  const box = g('ed-jour'); if (!box) return;
  const t = today(), tri = trimestreCourant(), abs = (db.absences || []).filter(a => a.date === t);
  const saisies = classesTriees().map(c => SC.avancementSaisie(db, c, tri)), tot = saisies.reduce((s, x) => s + x.total, 0), ok = saisies.reduce((s, x) => s + x.avecNote, 0);
  const aTraiter = (db.incidents || []).filter(i => i.statut === 'Signalé').length;
  // Seulement les indicateurs dont le rôle peut ouvrir la page : pas de raccourci vers un module indisponible.
  const kpis = [
    canAccessPage('appel') && `<button type="button" class="ec-kpi" onclick="nav('appel');switchAppelTab('liste')"><span class="ec-kpi-lbl">Absents aujourd'hui</span><strong>${abs.filter(a => a.type === 'absence').length}</strong><em>${abs.filter(a => a.type === 'retard').length} retard(s)</em></button>`,
    canAccessPage('notes') && `<button type="button" class="ec-kpi" onclick="nav('bulletins')"><span class="ec-kpi-lbl">Saisie des notes — ${esc(TRI_LABEL[tri])}</span><strong>${tot ? Math.round(ok / tot * 100) : 0} %</strong><em>${ok} matière(s) notée(s) sur ${tot}</em></button>`,
    canAccessPage('discipline') && `<button type="button" class="ec-kpi" onclick="nav('discipline')"><span class="ec-kpi-lbl">Incidents à traiter</span><strong>${aTraiter}</strong><em>${(db.incidents || []).filter(i => i.statut === 'Traité' && i.date.startsWith(t.slice(0, 7))).length} traité(s) ce mois-ci</em></button>`,
    canAccessPage('parents') && `<button type="button" class="ec-kpi" onclick="nav('parents')"><span class="ec-kpi-lbl">Familles avec un code parent</span><strong>${Object.keys(db.codesParents || {}).length}</strong><em>sur ${familles().length} famille(s)</em></button>`,
  ].filter(Boolean);
  box.innerHTML = kpis.length ? `<div class="ec-kpis ec-kpis-sm">${kpis.join('')}</div>` : '';
};
