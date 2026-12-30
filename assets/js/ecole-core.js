'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — RÈGLES MÉTIER PARTAGÉES
   Utilisé par le navigateur et par le serveur (require), pour que les frais,
   les échéances, les réductions, l'affectation des paiements, les impayés et
   les droits de chaque rôle soient calculés exactement de la même façon.
════════════════════════════════════════════ */
(function(root, factory){
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ECOLE = api;
})(typeof self !== 'undefined' ? self : this, function(){

  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const arrondi = n => Math.round(num(n));
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const addDays = (date, days) => { const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + days); return iso(d); };

  /* ── NIVEAUX DU SYSTÈME CONGOLAIS ── */
  const NIVEAUX = [
    { code: 'PS', nom: 'Petite section', cycle: 'Maternelle', age: 3 },
    { code: 'MS', nom: 'Moyenne section', cycle: 'Maternelle', age: 4 },
    { code: 'GS', nom: 'Grande section', cycle: 'Maternelle', age: 5 },
    { code: 'CP1', nom: 'CP1', cycle: 'Primaire', age: 6 },
    { code: 'CP2', nom: 'CP2', cycle: 'Primaire', age: 7 },
    { code: 'CE1', nom: 'CE1', cycle: 'Primaire', age: 8 },
    { code: 'CE2', nom: 'CE2', cycle: 'Primaire', age: 9 },
    { code: 'CM1', nom: 'CM1', cycle: 'Primaire', age: 10 },
    { code: 'CM2', nom: 'CM2', cycle: 'Primaire', age: 11, examen: 'CEPE' },
    { code: '6e', nom: '6e', cycle: 'Collège', age: 12 },
    { code: '5e', nom: '5e', cycle: 'Collège', age: 13 },
    { code: '4e', nom: '4e', cycle: 'Collège', age: 14 },
    { code: '3e', nom: '3e', cycle: 'Collège', age: 15, examen: 'BEPC' },
    { code: '2nde', nom: '2nde', cycle: 'Lycée', age: 16, series: ['A', 'C'] },
    { code: '1re', nom: '1re', cycle: 'Lycée', age: 17, series: ['A', 'C', 'D'] },
    { code: 'Tle', nom: 'Terminale', cycle: 'Lycée', age: 18, series: ['A', 'C', 'D'], examen: 'BAC' }
  ];
  const CYCLES = ['Maternelle', 'Primaire', 'Collège', 'Lycée'];
  const niveau = code => NIVEAUX.find(n => n.code === code) || null;
  // Le CEPE n'est plus un examen d'État à partir de 2026-2027 ; les années archivées le gardent.
  const DERNIERE_ANNEE_CEPE = 2025;
  const examenNiveau = (code, anneeId) => { const ex = niveau(code)?.examen || ''; return ex === 'CEPE' && parseInt(anneeId, 10) > DERNIERE_ANNEE_CEPE ? '' : ex; };
  const ordreNiveau = code => { const i = NIVEAUX.findIndex(n => n.code === code); return i < 0 ? 99 : i; };
  const CATEGORIES_FRAIS = { inscription: 'Inscription', reinscription: 'Réinscription', ecolage: 'Écolage', cantine: 'Cantine', transport: 'Transport', examen: 'Examen', activite: 'Activité', fournitures: 'Tenue et fournitures', autre: 'Autre' };
  const MODES_PAIEMENT = ['Espèces', 'Mobile Money (MTN)', 'Mobile Money (Airtel)', 'Versement bancaire', 'Chèque'];
  const TYPES_REDUCTION = ['Fratrie', 'Enfant du personnel', 'Bourse', 'Autre'];
  const STATUTS_ELEVE = ['Inscrit', 'Transféré', 'Abandon', 'Exclu', 'Sorti'];
  // Inscription faite après la période d'inscription : elle attend la décision du directeur.
  const ATTENTE = 'En attente', REFUSE = 'Refusé';
  const MOIS_NOMS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  /* ── ANNÉE SCOLAIRE ET CALENDRIER ── */
  function paques(annee){ // calcul grégorien (algorithme de Meeus)
    const a = annee % 19, b = Math.floor(annee / 100), c = annee % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
    return annee + '-' + pad(mois) + '-' + pad(jour);
  }
  function anneeParDefaut(aujourdhui){
    const d = new Date((aujourdhui || iso(new Date())) + 'T12:00:00');
    const debut = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1;
    return { id: debut + '-' + (debut + 1), libelle: 'Année scolaire ' + debut + '-' + (debut + 1), debut: debut + '-10-01', fin: (debut + 1) + '-06-30', moisEcolage: 9, jourEcheance: 10 };
  }
  // Mois d'écolage : à partir du mois de début de l'année, avec une date limite de paiement.
  function moisDeLAnnee(annee){
    const [y, m] = String(annee.debut).split('-').map(Number);
    const out = [];
    for (let i = 0; i < Math.max(1, num(annee.moisEcolage) || 9); i++){
      const d = new Date(y, m - 1 + i, 1);
      const cle = d.getFullYear() + '-' + pad(d.getMonth() + 1);
      out.push({ cle, label: MOIS_NOMS[d.getMonth()] + ' ' + d.getFullYear(), echeance: cle + '-' + pad(Math.min(28, Math.max(1, num(annee.jourEcheance) || 10))) });
    }
    return out;
  }
  const deMois = cle => { const l = labelMois(cle); return (/^[aeiouâéo]/i.test(l) ? 'd\'' : 'de ') + l; }; // « d'octobre », « de mars »
  const labelMois = cle => { const [y, m] = String(cle).split('-').map(Number); return m ? MOIS_NOMS[m - 1] + ' ' + y : cle; };
  function calendrierParDefaut(annee){
    const y = Number(String(annee.debut).slice(0, 4)), y2 = y + 1, p = paques(y2);
    return {
      trimestres: [
        { id: 'T1', nom: '1er trimestre', debut: y + '-10-01', fin: y + '-12-18', compositions: y + '-12-07' },
        { id: 'T2', nom: '2e trimestre', debut: y2 + '-01-04', fin: addDays(p, -3), compositions: addDays(p, -19) },
        { id: 'T3', nom: '3e trimestre', debut: addDays(p, 9), fin: annee.fin, compositions: y2 + '-06-07' }
      ],
      conges: [
        { id: 'V1', nom: 'Vacances de Noël', debut: y + '-12-19', fin: y2 + '-01-03' },
        { id: 'V2', nom: 'Vacances de Pâques', debut: addDays(p, -2), fin: addDays(p, 8) }
      ],
      feries: [
        { date: y + '-11-01', nom: 'Toussaint' }, { date: y + '-11-28', nom: 'Proclamation de la République' },
        { date: y + '-12-25', nom: 'Noël' }, { date: y2 + '-01-01', nom: 'Jour de l\'an' },
        { date: addDays(p, 1), nom: 'Lundi de Pâques' }, { date: y2 + '-05-01', nom: 'Fête du travail' },
        { date: addDays(p, 39), nom: 'Ascension' }, { date: addDays(p, 50), nom: 'Lundi de Pentecôte' },
        { date: y2 + '-06-10', nom: 'Fête de la Réconciliation' }
      ],
      evenements: []
    };
  }
  function jourSansCours(calendrier, date){
    if (!date) return null;
    const ferie = (calendrier?.feries || []).find(f => f.date === date);
    if (ferie) return ferie.nom;
    const conge = (calendrier?.conges || []).find(c => date >= c.debut && date <= c.fin);
    return conge ? conge.nom : null;
  }

  /* ── BARÈME DES FRAIS ── */
  function baremeParDefaut(){
    const t = { Maternelle: [15000, 10000, 15000], Primaire: [15000, 10000, 15000], 'Collège': [20000, 15000, 20000], 'Lycée': [25000, 20000, 25000] };
    return Object.fromEntries(NIVEAUX.map(n => [n.code, { inscription: t[n.cycle][0], reinscription: t[n.cycle][1], ecolage: t[n.cycle][2] }]));
  }
  function fraisAnnexesParDefaut(){
    return [
      { id: 'FA-CANTINE', nom: 'Cantine', categorie: 'cantine', periodicite: 'mensuel', montant: 10000, actif: true },
      { id: 'FA-TRANSPORT-A', nom: 'Transport — zone proche', categorie: 'transport', periodicite: 'mensuel', montant: 12500, actif: true },
      { id: 'FA-TRANSPORT-B', nom: 'Transport — zone éloignée', categorie: 'transport', periodicite: 'mensuel', montant: 17500, actif: true },
      { id: 'FA-ASSURANCE', nom: 'Assurance scolaire', categorie: 'autre', periodicite: 'unique', montant: 2500, actif: true },
      { id: 'FA-EXAMEN', nom: 'Frais d\'examen blanc', categorie: 'examen', periodicite: 'unique', montant: 5000, actif: true },
      { id: 'FA-TENUE', nom: 'Tenue scolaire', categorie: 'fournitures', periodicite: 'unique', montant: 8000, actif: true }
    ];
  }
  const fraisNiveau = (bareme, code) => ({ inscription: num(bareme?.[code]?.inscription), reinscription: num(bareme?.[code]?.reinscription), ecolage: num(bareme?.[code]?.ecolage) });

  // Réduction applicable à une catégorie de frais : la plus avantageuse si plusieurs.
  function reductionPour(reductions, categorie, montant){
    let meilleure = 0, libelle = '';
    for (const r of reductions || []){
      const cible = r.sur || 'ecolage';
      if (cible !== 'tout' && cible !== categorie) continue;
      const remise = r.mode === 'montant' ? Math.min(montant, num(r.valeur)) : montant * Math.min(100, Math.max(0, num(r.valeur))) / 100;
      if (remise > meilleure){ meilleure = remise; libelle = r.type || 'Réduction'; }
    }
    return { remise: arrondi(meilleure), libelle };
  }
  function nouvelleCharge(base){
    const brut = arrondi(base.montantBrut ?? base.montant);
    const { remise, libelle } = base.sansReduction ? { remise: 0, libelle: '' } : reductionPour(base.reductions, base.categorie, brut);
    const charge = { id: base.id, eleveId: base.eleveId, anneeId: base.anneeId, categorie: base.categorie, libelle: base.libelle, montantBrut: brut, remise, montant: Math.max(0, brut - remise), echeance: base.echeance, creeLe: base.creeLe };
    if (libelle) charge.motifRemise = libelle;
    if (base.mois) charge.mois = base.mois;
    if (base.fraisId) charge.fraisId = base.fraisId;
    return charge;
  }
  /* Charges créées à l'inscription : inscription (ou réinscription) puis un écolage par mois,
     à partir du mois d'arrivée de l'élève. */
  function chargesInscription({ eleve, classe, annee, bareme, nouveau, depuisMois, date, idGen }){
    const frais = fraisNiveau(bareme, classe.niveau), out = [];
    const reductions = eleve.reductions || [];
    const cat = nouveau ? 'inscription' : 'reinscription';
    const montantInscription = nouveau ? frais.inscription : frais.reinscription;
    if (montantInscription > 0) out.push(nouvelleCharge({ id: idGen(), eleveId: eleve.id, anneeId: annee.id, categorie: cat, libelle: CATEGORIES_FRAIS[cat] + ' ' + annee.id, montant: montantInscription, echeance: date, creeLe: date, reductions }));
    if (frais.ecolage > 0) for (const mois of moisDeLAnnee(annee)){
      if (depuisMois && mois.cle < depuisMois) continue;
      out.push(nouvelleCharge({ id: idGen(), eleveId: eleve.id, anneeId: annee.id, categorie: 'ecolage', libelle: 'Écolage ' + mois.label, montant: frais.ecolage, echeance: mois.echeance, mois: mois.cle, creeLe: date, reductions }));
    }
    return out;
  }
  // Abonnement à un service (cantine, transport…) ou frais unique facturé à un élève.
  function chargesFrais({ eleve, frais, annee, depuisMois, date, idGen, libelle, montant }){
    const reductions = eleve.reductions || [];
    if (frais.periodicite === 'mensuel'){
      return moisDeLAnnee(annee).filter(m => !depuisMois || m.cle >= depuisMois).map(m => nouvelleCharge({ id: idGen(), eleveId: eleve.id, anneeId: annee.id, categorie: frais.categorie, libelle: frais.nom + ' ' + m.label, montant: frais.montant, echeance: m.echeance, mois: m.cle, fraisId: frais.id, creeLe: date, reductions }));
    }
    return [nouvelleCharge({ id: idGen(), eleveId: eleve.id, anneeId: annee.id, categorie: frais.categorie || 'autre', libelle: libelle || frais.nom, montant: montant ?? frais.montant, echeance: frais.echeance || date, fraisId: frais.id, creeLe: date, reductions })];
  }

  /* ── PAIEMENTS ── */
  const paiementsValides = paiements => (paiements || []).filter(p => !p.annule);
  function payeParCharge(paiements){
    const m = new Map();
    for (const p of paiementsValides(paiements)) for (const a of p.affectations || []) m.set(a.chargeId, (m.get(a.chargeId) || 0) + num(a.montant));
    return m;
  }
  const ORDRE_CAT = { inscription: 0, reinscription: 0, examen: 1, fournitures: 1, autre: 1, activite: 1, ecolage: 2, cantine: 3, transport: 3 };
  // L'inscription se paie toujours en premier, puis les frais du plus ancien au plus récent.
  const premier = c => (c.categorie === 'inscription' || c.categorie === 'reinscription') ? 0 : 1;
  const trierCharges = charges => charges.slice().sort((a, b) => premier(a) - premier(b) || String(a.echeance).localeCompare(String(b.echeance)) || (ORDRE_CAT[a.categorie] ?? 5) - (ORDRE_CAT[b.categorie] ?? 5));
  function chargesOuvertes(eleveId, charges, paiements){
    const paye = payeParCharge(paiements);
    return trierCharges((charges || []).filter(c => c.eleveId === eleveId && !c.annulee))
      .map(c => ({ ...c, paye: paye.get(c.id) || 0, reste: Math.max(0, num(c.montant) - (paye.get(c.id) || 0)) }))
      .filter(c => c.reste > 0);
  }
  /* Répartit un montant sur les charges choisies (ou sur toutes), la plus ancienne d'abord.
     Le paiement partiel et le paiement de plusieurs mois d'avance sont acceptés. */
  function affecterPaiement(montant, ouvertes, chargeIds){
    let reste = arrondi(montant);
    const cibles = chargeIds && chargeIds.length ? ouvertes.filter(c => chargeIds.includes(c.id)) : ouvertes;
    const affectations = [];
    for (const c of cibles){
      if (reste <= 0) break;
      const part = Math.min(reste, c.reste);
      if (part > 0){ affectations.push({ chargeId: c.id, montant: part }); reste -= part; }
    }
    return { affectations, nonAffecte: reste };
  }
  /* Pour calculer la situation de toute l'école : à créer une fois avant la boucle, jamais à garder. */
  function indexFrais(charges, paiements){
    const parEleve = new Map();
    for (const c of charges || []){ const l = parEleve.get(c.eleveId); if (l) l.push(c); else parEleve.set(c.eleveId, [c]); }
    return { parEleve, paye: payeParCharge(paiements) };
  }
  /* Échéances regroupées par date : l'écolage, la cantine et le transport d'un même mois
     tombent le même jour, et la famille doit voir le total à payer ce jour-là. */
  function grouperEcheances(ouvertes, aujourdhui){
    const parDate = new Map();
    for (const c of ouvertes){
      const g = parDate.get(c.echeance) || { echeance: c.echeance, reste: 0, lignes: [], retard: !!aujourdhui && c.echeance <= aujourdhui };
      g.reste += num(c.reste); g.lignes.push({ libelle: c.libelle, reste: num(c.reste) }); parDate.set(c.echeance, g);
    }
    return [...parDate.values()].sort((a, b) => String(a.echeance).localeCompare(String(b.echeance))).map(g => ({ ...g, libelle: libelleGroupe(g.lignes) }));
  }
  const libelleGroupe = lignes => lignes.length <= 2 ? lignes.map(l => l.libelle).join(' + ') : lignes[0].libelle + ' + ' + (lignes.length - 1) + ' autres frais';
  function situationEleve(eleveId, charges, paiements, aujourdhui, index){
    const paye = index ? index.paye : payeParCharge(paiements);
    let du = 0, regle = 0, echu = 0, moisRetard = 0, prochaine = null;
    for (const c of ((index ? index.parEleve.get(eleveId) : charges) || []).filter(x => x.eleveId === eleveId && !x.annulee)){
      const p = Math.min(num(c.montant), paye.get(c.id) || 0), r = num(c.montant) - p;
      du += num(c.montant); regle += p;
      if (r > 0 && c.echeance <= aujourdhui){ echu += r; if (c.categorie === 'ecolage') moisRetard++; }
      // Prochaine échéance : le total de tous les frais dus ce jour-là, pas seulement le premier.
      if (r > 0 && c.echeance > aujourdhui){
        if (!prochaine || c.echeance < prochaine.echeance) prochaine = { echeance: c.echeance, reste: 0, lignes: [] };
        if (c.echeance === prochaine.echeance){ prochaine.reste += r; prochaine.lignes.push({ libelle: c.libelle, reste: r }); }
      }
    }
    if (prochaine) prochaine.libelle = libelleGroupe(prochaine.lignes);
    return { du, paye: regle, reste: du - regle, echu, moisRetard, prochaine, aJour: echu <= 0 };
  }
  // Mois couverts par un paiement (pour le reçu).
  function detailPaiement(paiement, charges){
    return (paiement.affectations || []).map(a => { const c = (charges || []).find(x => x.id === a.chargeId); return { libelle: c ? c.libelle : 'Frais supprimés', categorie: c?.categorie, montant: num(a.montant), totalCharge: num(c?.montant) }; });
  }

  /* ── COMPTABILITÉ DE L'ÉCOLE ──
     Produit (droits constatés) : un frais devient un produit à sa date d'échéance, qu'il soit
     payé ou non. Encaissement : l'argent reçu, à la date du reçu. Les deux diffèrent dès qu'une
     famille paie en retard (arriérés) ou d'avance : ce n'est pas une erreur, le rapprochement
     ci-dessous montre d'où vient l'écart. */
  const moisDe = d => String(d || '').slice(0, 7);
  // Compte de trésorerie selon le mode de paiement (SYSCOHADA révisé : 55 = monnaie électronique).
  const compteTresorerie = mode => /mobile|momo|airtel|mtn/i.test(mode || '') ? '55' : /banc|virement|ch[eè]que|carte|banque/i.test(mode || '') ? '52' : '57';
  function rapprochementMois(state, mois){
    const charges = new Map((state.charges || []).filter(c => !c.annulee).map(c => [c.id, c]));
    const r = { mois, produits: 0, encaisse: 0, nbRecus: 0, duMoisPayeDansLeMois: 0, arrieres: 0, avances: 0, nonAffecte: 0, duMoisPayeAvant: 0, duMoisPayeApres: 0, duMoisImpaye: 0, parCategorie: {} };
    for (const c of charges.values()) if (moisDe(c.echeance) === mois){ r.produits += num(c.montant); r.parCategorie[c.categorie] = (r.parCategorie[c.categorie] || 0) + num(c.montant); }
    for (const p of paiementsValides(state.paiements)){
      const mp = moisDe(p.date); let affecte = 0;
      for (const a of p.affectations || []){
        const c = charges.get(a.chargeId), v = num(a.montant); affecte += v;
        if (!c){ if (mp === mois) r.nonAffecte += v; continue; }
        const mc = moisDe(c.echeance);
        if (mp === mois){ if (mc < mois) r.arrieres += v; else if (mc > mois) r.avances += v; else r.duMoisPayeDansLeMois += v; }
        else if (mc === mois){ if (mp < mois) r.duMoisPayeAvant += v; else r.duMoisPayeApres += v; }
      }
      if (mp === mois){ r.encaisse += num(p.montant); r.nbRecus++; r.nonAffecte += Math.max(0, num(p.montant) - affecte); }
    }
    r.duMoisImpaye = Math.max(0, r.produits - r.duMoisPayeDansLeMois - r.duMoisPayeAvant - r.duMoisPayeApres);
    return r;
  }
  // Salaires du mois de paie : brut et charges patronales (charges), retenues et net (dettes réglées).
  function paieMois(state, mois){
    const out = { nb: 0, brut: 0, cnss: 0, its: 0, avances: 0, net: 0, patronal: 0 };
    for (const p of state.paies || []) if (p.mois === mois){ out.nb++; for (const k of ['brut', 'cnss', 'its', 'avances', 'net']) out[k] += num(p[k]); out.patronal += num(p.chargesEmployeur); }
    return out;
  }
  /* Bilan de l'école à une date : frais échus encore dus (créances sur les familles) et sommes
     reçues pour des frais pas encore échus (avances des familles, une dette envers elles). */
  function situationFamilles(state, date){
    const paye = new Map();
    for (const p of paiementsValides(state.paiements)) if (String(p.date) <= date) for (const a of p.affectations || []) paye.set(a.chargeId, (paye.get(a.chargeId) || 0) + num(a.montant));
    let creances = 0, avances = 0;
    for (const c of state.charges || []){
      if (c.annulee) continue;
      const p = Math.min(num(c.montant), paye.get(c.id) || 0);
      if (c.echeance <= date) creances += num(c.montant) - p; else avances += p;
    }
    return { creances, avances };
  }
  /* Écritures de l'école, regroupées pour rester lisibles : une par mois et par sorte de frais,
     une par jour et par mode d'encaissement, une par mois de paie. Chaque groupe est équilibré. */
  function ecrituresEcole(state){
    const out = [], ligne = (date, lib, compte, intitule, type, montant) => { if (num(montant) > 0) out.push({ date, lib, compte, intitule, type, montant: num(montant), auto: true }); };
    const produits = new Map();
    for (const c of state.charges || []){
      if (c.annulee || !(num(c.montant) > 0)) continue;
      const k = moisDe(c.echeance) + '|' + c.categorie, g = produits.get(k) || { date: c.echeance, montant: 0, eleves: new Set(), mois: moisDe(c.echeance), categorie: c.categorie };
      g.montant += num(c.montant); g.eleves.add(c.eleveId); if (c.echeance < g.date) g.date = c.echeance; produits.set(k, g);
    }
    for (const g of produits.values()){
      const lib = (CATEGORIES_FRAIS[g.categorie] || 'Frais') + ' — ' + labelMois(g.mois) + ' (' + g.eleves.size + ' élève' + (g.eleves.size > 1 ? 's' : '') + ')';
      ligne(g.date, lib, '41', 'Familles et clients', 'debit', g.montant); ligne(g.date, lib, '706', 'Frais de scolarité', 'credit', g.montant);
    }
    const recus = new Map();
    for (const p of paiementsValides(state.paiements)){ const k = p.date + '|' + compteTresorerie(p.mode), g = recus.get(k) || { date: p.date, compte: compteTresorerie(p.mode), montant: 0, n: 0 }; g.montant += num(p.montant); g.n++; recus.set(k, g); }
    const NOM_TRESO = { 57: 'Caisse', 52: 'Banque', 55: 'Mobile Money' };
    for (const g of recus.values()){
      const lib = 'Scolarité encaissée — ' + NOM_TRESO[g.compte].toLowerCase() + ' (' + g.n + ' reçu' + (g.n > 1 ? 's' : '') + ')';
      ligne(g.date, lib, g.compte, NOM_TRESO[g.compte], 'debit', g.montant); ligne(g.date, lib, '41', 'Familles et clients', 'credit', g.montant);
    }
    const paies = new Map();
    for (const p of state.paies || []){ const g = paies.get(p.mois) || { date: p.payeLe || p.mois + '-28', mois: p.mois, brut: 0, patronal: 0, cnss: 0, its: 0, avances: 0, net: new Map() }; for (const k of ['brut', 'cnss', 'its', 'avances']) g[k] += num(p[k]); g.patronal += num(p.chargesEmployeur); const t = compteTresorerie(p.mode); g.net.set(t, (g.net.get(t) || 0) + num(p.net)); if (p.payeLe && p.payeLe > g.date) g.date = p.payeLe; paies.set(p.mois, g); }
    for (const g of paies.values()){
      const lib = 'Salaires ' + labelMois(g.mois);
      ligne(g.date, lib, '66', 'Charges de personnel', 'debit', g.brut + g.patronal);
      ligne(g.date, lib + ' — CNSS', '43', 'Organismes sociaux (CNSS)', 'credit', g.cnss + g.patronal);
      ligne(g.date, lib + ' — impôt retenu', '447', 'État, impôt sur salaires', 'credit', g.its);
      ligne(g.date, lib + ' — avances retenues', '42', 'Personnel, avances', 'credit', g.avances);
      for (const [t, v] of g.net) ligne(g.date, lib + ' — net payé', t, NOM_TRESO[t], 'credit', v);
    }
    for (const a of state.avances || []){ const t = compteTresorerie(a.mode); ligne(a.date, 'Avance sur salaire', '42', 'Personnel, avances', 'debit', a.montant); ligne(a.date, 'Avance sur salaire', t, NOM_TRESO[t], 'credit', a.montant); }
    return out;
  }

  /* ── STATISTIQUES ── */
  function recouvrement(state, aujourdhui, filtre){
    const eleves = new Map((state.eleves || []).map(e => [e.id, e]));
    const paye = payeParCharge(state.paiements);
    const out = { attenduTotal: 0, attenduEchu: 0, encaisse: 0, encaisseEchu: 0, reste: 0, resteEchu: 0 };
    for (const c of state.charges || []){
      if (c.annulee) continue;
      const e = eleves.get(c.eleveId); if (!e || (filtre && !filtre(e, c))) continue;
      const p = Math.min(num(c.montant), paye.get(c.id) || 0);
      out.attenduTotal += num(c.montant); out.encaisse += p; out.reste += num(c.montant) - p;
      if (c.echeance <= aujourdhui){ out.attenduEchu += num(c.montant); out.encaisseEchu += p; out.resteEchu += num(c.montant) - p; }
    }
    out.taux = out.attenduEchu ? Math.round(out.encaisseEchu / out.attenduEchu * 100) : 100;
    return out;
  }
  /* ── PÉRIODE D'INSCRIPTION ──
     La direction choisit la date de fin ; sinon, c'est la fin du 1er trimestre. */
  function finInscriptions(state){
    const f = state.reglagesEcole?.finInscriptions, a = state.annee || {};
    if (f && f >= addDays(a.debut || f, -200) && f <= (a.fin || f)) return f;
    return (state.calendrier?.trimestres || []).find(t => t.id === 'T1')?.fin || '';
  }
  const inscriptionTardive = (state, date) => { const f = finInscriptions(state); return !!f && !!date && date > f; };
  const inscriptionsEnAttente = state => (state.eleves || []).filter(e => e.statut === ATTENTE);
  /* Accord du directeur : l'élève est inscrit et ses frais sont créés d'après la demande. */
  function approuverInscription(state, id, { aujourdhui, idGen, par }){
    const e = (state.eleves || []).find(x => x.id === id), d = e?.demande || {}, classe = e && (state.classes || []).find(c => c.id === e.classeId);
    if (!e || e.statut !== ATTENTE) throw new Error('Cette inscription n\'attend plus de décision');
    if (!classe) throw new Error('Classe introuvable');
    const charges = d.sansFrais ? [] : chargesInscription({ eleve: e, classe, annee: state.annee, bareme: state.bareme, nouveau: d.nouveau !== false, depuisMois: d.depuisMois, date: aujourdhui, idGen });
    if (!d.sansFrais) e.abonnements = [];
    for (const fid of d.fraisIds || []){
      const f = (state.fraisAnnexes || []).find(x => x.id === fid); if (!f) continue;
      charges.push(...chargesFrais({ eleve: e, frais: f, annee: state.annee, depuisMois: d.depuisMois, date: aujourdhui, idGen }));
      if (f.periodicite === 'mensuel') e.abonnements.push({ fraisId: f.id, depuis: d.depuisMois });
    }
    Object.assign(e, { statut: 'Inscrit', dateInscription: aujourdhui, demande: { ...d, decision: 'Approuvée', decidePar: par, decideLe: aujourdhui } });
    state.charges = [...(state.charges || []), ...charges];
    return e;
  }
  /* Qui peut changer le statut d'un élève : seuls le directeur et le censeur général excluent
     (ou réintègrent) ; seul le directeur accepte une inscription tardive. */
  function refusStatut(avant, apres, role, tardive){
    const a = avant ? avant.statut || 'Inscrit' : null, b = apres.statut || 'Inscrit', attente = [ATTENTE, REFUSE];
    if (role === 'admin' || a === b) return null;
    if (role === 'censeur') return !(a === 'Inscrit' && b === 'Exclu') && !(a === 'Exclu' && b === 'Inscrit') ? 'Le censeur général peut seulement exclure ou réintégrer un élève' : null;
    if (a === 'Exclu' || b === 'Exclu') return 'Seuls le directeur et le censeur général peuvent exclure ou réintégrer un élève';
    if (a === REFUSE && b === ATTENTE) return null;
    if (attente.includes(a) || b === REFUSE) return 'Cette inscription attend la décision du directeur';
    if (b === 'Inscrit' && tardive) return 'La période d\'inscription est terminée : cette inscription doit être approuvée par le directeur';
    return null;
  }

  /* ── ESPACE ÉLÈVE : de la 4e à la Terminale ── */
  const NIVEAU_ESPACE_ELEVE = '4e';
  const niveauEspaceEleve = code => { const i = ordreNiveau(code); return i < 99 && i >= ordreNiveau(NIVEAU_ESPACE_ELEVE); };
  const espaceEleve = (state, e) => !!e && niveauEspaceEleve((state.classes || []).find(c => c.id === e.classeId)?.niveau);

  const elevesActifs = state => (state.eleves || []).filter(e => (e.statut || 'Inscrit') === 'Inscrit');

  /* ── MESSAGES AUX PARENTS ── */
  // Numéros congolais : 06 123 45 67 → 242061234567 (format international sans « + »).
  function numeroInternational(tel){
    let d = String(tel || '').replace(/\D/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.length === 9 && d.startsWith('0')) d = '242' + d;
    else if (d.length === 8) d = '2420' + d;
    return d.length >= 11 ? d : '';
  }
  const MODELES_MESSAGES = {
    rappel: 'Bonjour {parent}, l\'école {ecole} vous rappelle que la scolarité de {eleve} ({classe}) présente un reste à payer de {montant} ({details}). Merci de passer au secrétariat. Bonne journée.',
    absence: 'Bonjour {parent}, l\'école {ecole} vous informe que {eleve} ({classe}) était absent(e) le {date}. Merci de nous contacter.',
    convocation: 'Bonjour {parent}, vous êtes convoqué(e) à l\'école {ecole} le {date} au sujet de {eleve} ({classe}). Merci de votre présence.',
    incident: 'Bonjour {parent}, l\'école {ecole} vous informe : {type} concernant {eleve} ({classe}) le {date}. Merci de nous contacter.'
  };
  const remplir = (modele, valeurs) => String(modele || '').replace(/\{(\w+)\}/g, (m, k) => valeurs[k] ?? m);

  /* ── DROITS PAR RÔLE (appliqués par le serveur) ── */
  const ROLES = {
    admin: 'Direction',
    secretaire: 'Secrétariat / comptabilité',
    censeur: 'Censeur général',
    professeur: 'Professeur',
    comptable: 'Comptable'
  };
  const CLES_ECOLE = ['annee', 'calendrier', 'classes', 'eleves', 'charges', 'paiements', 'bareme', 'fraisAnnexes', 'reglagesEcole',
    'matieres', 'programme', 'affectations', 'evaluations', 'validations', 'conseils', 'decisionsAnnuelles', 'examens',
    'emploiDuTemps', 'absences', 'incidents', 'presencesPersonnel', 'avances', 'paies', 'reglagesPaie', 'codesParents',
    'codesEleves', 'convocations', 'notifications', 'ressources', 'cahierTextes', 'demandesReouverture', 'bulletinsMensuels', 'remplacements', 'appels', 'alertesEquipe'];
  const CLES_PEDAGOGIE = ['matieres', 'programme', 'affectations', 'evaluations', 'validations', 'conseils', 'decisionsAnnuelles', 'examens', 'bulletinsMensuels'];
  // appels : trace de chaque appel fait (45 jours) ; remplacements : cours d'un professeur absent.
  const CLES_VIE_SCOLAIRE = ['emploiDuTemps', 'absences', 'incidents', 'remplacements', 'appels'];
  const JOURS_APPELS = 45;
  const CLES_COMMUNICATION = ['convocations', 'notifications'];
  const CLES_RESSOURCES = ['ressources', 'cahierTextes', 'demandesReouverture'];
  const CLES_OBJETS = ['programme', 'validations', 'conseils', 'bulletinsMensuels', 'decisionsAnnuelles', 'examens', 'codesParents', 'codesEleves', 'bareme', 'reglagesEcole', 'reglagesPaie', 'calendrier', 'annee'];
  // Valeur vide d'une donnée absente : une vraie école ne doit jamais hériter des données de démonstration.
  const valeurVide = k => CLES_OBJETS.includes(k) ? {} : [];
  const pick = (obj, keys) => Object.fromEntries(keys.map(k => [k, obj[k] ?? valeurVide(k)]));
  // Classes où un professeur intervient (affectations ou emploi du temps).
  const classesDuProf = (state, userId) => new Set([...(state.affectations || []).filter(a => a.profId === userId).map(a => a.classeId), ...(state.emploiDuTemps || []).filter(c => c.profId === userId).map(c => c.classeId)]);

  /* ── QUI VOIT UNE ACTIVITÉ DU CALENDRIER ──
     publics : parents, eleves, professeurs (la direction, le censeur et le secrétariat voient tout).
     classeIds vide = toutes les classes. Les anciens événements « parents: false » restent réservés à l'équipe. */
  const PUBLICS = { parents: 'Parents', eleves: 'Élèves', professeurs: 'Professeurs' };
  const publicsEvenement = ev => Array.isArray(ev?.publics) ? ev.publics : ev?.parents === false ? ['professeurs'] : ['parents', 'eleves', 'professeurs'];
  function evenementVisible(ev, public_, classeIds){
    if (!publicsEvenement(ev).includes(public_)) return false;
    const cibles = ev.classeIds || [];
    return !cibles.length || [...(classeIds || [])].some(id => cibles.includes(id));
  }

  /* ── SAISIE DES NOTES : seulement pour un trimestre déjà commencé ── */
  function trimestreCommence(calendrier, trimestre, aujourdhui){
    const t = (calendrier?.trimestres || []).find(x => x.id === trimestre);
    return !!t && (!t.debut || !aujourdhui || aujourdhui >= t.debut);
  }
  // Raison pour laquelle cette personne ne peut pas saisir ces notes (null si elle le peut).
  function refusSaisie(state, ev, userId, aujourdhui){
    if (!(state.affectations || []).some(a => a.profId === userId && a.classeId === ev.classeId && a.matiereId === ev.matiereId)) return 'matière non attribuée';
    if (!trimestreCommence(state.calendrier, ev.trimestre, aujourdhui)) return 'ce trimestre n\'a pas encore commencé';
    // « rouvertes » : matières que la direction a rouvertes à la demande d'un professeur.
    const validation = state.validations?.[ev.classeId + '|' + ev.trimestre];
    if (validation && !(validation.rouvertes || []).includes(ev.matiereId)) return 'trimestre déjà validé : demandez à la direction de rouvrir la saisie';
    return null;
  }
  /* Applique les notes envoyées par un enseignant : uniquement ses matières, les trimestres
     commencés et non validés, et toujours des notes sur 20. */
  function fusionnerNotes(current, recues, uid, aujourdhui){
    const avant = current.evaluations || [], parId = new Map(avant.map(x => [x.id, x]));
    for (const ev of recues){
      const old = parId.get(ev.id);
      if (old && memeObjet(old, ev)) continue;
      const refus = refusSaisie(current, ev, uid, aujourdhui) || (old ? refusSaisie(current, old, uid, aujourdhui) : null);
      if (refus) return { erreur: 'Notes refusées : ' + refus };
      if (num(ev.sur) !== 20) return { erreur: 'Les notes vont de 0 à 20' };
      if (aujourdhui && ev.date > aujourdhui) return { erreur: 'La date d\'une évaluation ne peut pas être dans le futur' };
    }
    const recusIds = new Set(recues.map(x => x.id));
    const gardees = avant.filter(ev => !recusIds.has(ev.id) && refusSaisie(current, ev, uid, aujourdhui));
    return { evaluations: [...gardees, ...recues] };
  }
  const CHAMPS_FINANCIERS_ELEVE = ['reductions', 'abonnements', 'derogation'];
  // Ce que chaque rôle reçoit du serveur.
  function etatVisible(stored, role, publicSettings, user){
    if (role === 'admin') return stored;
    const reglages = { ...(stored.reglagesEcole || {}) }; delete reglages.cleSynchro;
    const commun = { settings: publicSettings, annee: stored.annee, calendrier: stored.calendrier, classes: stored.classes || [], reglagesEcole: reglages, matieres: stored.matieres || [], programme: stored.programme || {}, affectations: stored.affectations || [], emploiDuTemps: stored.emploiDuTemps || [] };
    const sansFinances = e => { const copie = { ...e }; for (const k of CHAMPS_FINANCIERS_ELEVE) delete copie[k]; return copie; };
    if (role === 'secretaire') return { ...commun, ...pick(stored, [...CLES_PEDAGOGIE, ...CLES_VIE_SCOLAIRE, ...CLES_COMMUNICATION, 'codesParents', 'codesEleves', 'alertesEquipe']), eleves: stored.eleves || [], charges: stored.charges || [], paiements: stored.paiements || [], bareme: stored.bareme || {}, fraisAnnexes: stored.fraisAnnexes || [] };
    if (role === 'censeur') return { ...commun, ...pick(stored, [...CLES_PEDAGOGIE, ...CLES_VIE_SCOLAIRE, ...CLES_COMMUNICATION, ...CLES_RESSOURCES]), eleves: (stored.eleves || []).map(sansFinances) };
    if (role === 'professeur'){
      const mesClasses = classesDuProf(stored, user?.id);
      const deMesClasses = x => (x.classeIds || [x.classeId]).some(id => mesClasses.has(id));
      return { ...commun, calendrier: { ...(stored.calendrier || {}), evenements: (stored.calendrier?.evenements || []).filter(ev => evenementVisible(ev, 'professeurs', mesClasses)) },
        validations: stored.validations || {},
        ressources: (stored.ressources || []).filter(r => r.profId === user?.id || deMesClasses(r)),
        cahierTextes: (stored.cahierTextes || []).filter(deMesClasses),
        demandesReouverture: (stored.demandesReouverture || []).filter(d => d.profId === user?.id),
        notifications: (stored.notifications || []).filter(n => !n.eleveId && (n.publics || []).includes('professeurs') && (!(n.classeIds || []).length || n.classeIds.some(id => mesClasses.has(id)))),
        remplacements: (stored.remplacements || []).filter(r => r.profId === user?.id || r.absentId === user?.id),
        appels: (stored.appels || []).filter(deMesClasses),
        // Seulement les élèves de ses classes : les listes des autres classes ne lui sont pas utiles.
        eleves: (stored.eleves || []).filter(e => (e.statut || 'Inscrit') === 'Inscrit' && mesClasses.has(e.classeId)).map(({ id, matricule, nom, prenom, sexe, classeId }) => ({ id, matricule, nom, prenom, sexe, classeId })),
        evaluations: (stored.evaluations || []).filter(ev => (stored.affectations || []).some(a => a.profId === user?.id && a.classeId === ev.classeId && a.matiereId === ev.matiereId)),
        absences: (stored.absences || []).filter(a => mesClasses.has(a.classeId)),
        incidents: (stored.incidents || []).filter(i => i.signaleParId === user?.id) };
    }
    return null;
  }
  const memeObjet = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /* Fusionne ce qu'un rôle limité envoie avec l'état actuel du serveur :
     - secrétariat : ajoute des élèves, des frais et des paiements, modifie les fiches
       des élèves, mais ne modifie ni ne supprime un paiement ou des frais existants ;
       chaque nouveau mouvement de trésorerie doit correspondre à un nouveau paiement ;
     - censeur : classes, calendrier et fiches des élèves (sans les champs financiers),
       sans ajouter ni supprimer d'élève. */
  function fusionnerPourRole(current, envoye, role, user, aujourdhui){
    const err = message => ({ erreur: message }), parId = l => new Map((l || []).map(x => [x.id, x]));
    if (role === 'professeur'){
      const uid = user?.id, out = { ...current };
      const mesClasses = classesDuProf(current, uid);
      const notes = fusionnerNotes(current, envoye.evaluations || [], uid, aujourdhui);
      if (notes.erreur) return err(notes.erreur);
      out.evaluations = notes.evaluations;
      // Cours, devoirs et cahier de textes : seulement les siens, pour ses classes.
      for (const k of ['ressources', 'cahierTextes']){
        const recus = (envoye[k] || []).filter(x => x.profId === uid);
        if (recus.some(x => { const ids = x.classeIds || [x.classeId]; return !ids.length || ids.some(id => !mesClasses.has(id)); })) return err('Publication refusée : classe non attribuée');
        if (envoye[k]) out[k] = [...(current[k] || []).filter(x => x.profId !== uid), ...recus];
      }
      if (envoye.demandesReouverture) out.demandesReouverture = [...(current.demandesReouverture || []).filter(d => !(d.profId === uid && d.statut === 'En attente')), ...envoye.demandesReouverture.filter(d => d.profId === uid && d.statut === 'En attente')];
      const absMoi = a => mesClasses.has(a.classeId) && a.parId === uid;
      if ((envoye.absences || []).some(a => !absMoi(a) && !(current.absences || []).some(x => x.id === a.id && memeObjet(x, a)))) return err('Appel refusé : classe non attribuée');
      out.absences = [...(current.absences || []).filter(a => !absMoi(a)), ...(envoye.absences || []).filter(absMoi)];
      if (envoye.appels){ const limite = aujourdhui ? addDays(aujourdhui, -JOURS_APPELS) : ''; out.appels = [...(current.appels || []).filter(a => !absMoi(a)), ...envoye.appels.filter(absMoi)].filter(a => a.date >= limite); }
      const incMoi = i => i.signaleParId === uid && i.statut === 'Signalé' && !i.parentsInformes && (!i.sanction || i.sanction === 'Aucune');
      out.incidents = [...(current.incidents || []).filter(i => !incMoi(i)), ...(envoye.incidents || []).filter(incMoi)];
      return { state: out };
    }
    if (role === 'secretaire'){
      const out = { ...current };
      const ids = new Set((current.paiements || []).map(p => p.id));
      const nouveauxPaiements = (envoye.paiements || []).filter(p => !ids.has(p.id));
      const recusP = parId(envoye.paiements), recusC = parId(envoye.charges), avantE = parId(current.eleves), recusA = parId(envoye.absences), avantM = parId(current.mouvements);
      for (const p of current.paiements || []){
        const recu = recusP.get(p.id);
        if (!recu || !memeObjet(recu, p)) return err('Seule la direction peut modifier ou annuler un paiement déjà enregistré');
      }
      const idsCharges = new Set((current.charges || []).map(c => c.id));
      for (const c of current.charges || []){
        const recu = recusC.get(c.id);
        if (!recu || !memeObjet(recu, c)) return err('Seule la direction peut modifier ou supprimer des frais déjà enregistrés');
      }
      const elevesAvecPaiement = new Set((current.paiements || []).map(p => p.eleveId));
      const idsEnvoyes = new Set((envoye.eleves || []).map(e => e.id));
      if ((current.eleves || []).some(e => !idsEnvoyes.has(e.id) && elevesAvecPaiement.has(e.id))) return err('Un élève qui a déjà payé ne peut pas être supprimé');
      if ((current.eleves || []).some(e => e.statut === 'Exclu' && !idsEnvoyes.has(e.id))) return err('Seuls le directeur et le censeur général décident pour un élève exclu');
      const tardive = inscriptionTardive(current, aujourdhui);
      for (const e of envoye.eleves || []){
        const avant = avantE.get(e.id);
        if (avant && CHAMPS_FINANCIERS_ELEVE.some(k => k !== 'abonnements' && !memeObjet(avant[k] || null, e[k] || null))) return err('Seule la direction peut modifier les réductions et dérogations');
        if (!avant && (e.derogation)) return err('Seule la direction peut accorder une dérogation');
        if (avant?.statut === 'Exclu' && ['motifStatut', 'dateStatut'].some(k => (avant[k] || '') !== (e[k] || ''))) return err('Seuls le directeur et le censeur général peuvent modifier une exclusion');
        const refus = refusStatut(avant, e, role, tardive); if (refus) return err(refus);
      }
      out.eleves = envoye.eleves || [];
      // Tant que le directeur n'a pas accepté l'inscription, aucun frais ni paiement n'est créé.
      const attente = new Set(out.eleves.filter(e => [ATTENTE, REFUSE].includes(e.statut)).map(e => e.id));
      if (nouveauxPaiements.some(p => attente.has(p.eleveId)) || (envoye.charges || []).some(c => !idsCharges.has(c.id) && attente.has(c.eleveId))) return err('Cette inscription attend la décision du directeur : aucun paiement possible pour le moment');
      // Absences : le secrétariat enregistre seulement les justificatifs reçus.
      out.absences = (current.absences || []).map(a => { const r = recusA.get(a.id); if (!r || memeObjet(r, a)) return a; const maj = { ...a, justifie: !!r.justifie, motif: r.motif || '' }; if (r.fichier) maj.fichier = r.fichier; else delete maj.fichier; return maj; });
      for (const k of ['codesParents', 'codesEleves', ...CLES_COMMUNICATION]) if (envoye[k]) out[k] = envoye[k];
      // Événements du calendrier : le secrétariat en ajoute comme la direction (pas les vacances ni les jours fériés).
      if (Array.isArray(envoye.calendrier?.evenements)) out.calendrier = { ...(current.calendrier || {}), evenements: envoye.calendrier.evenements };
      out.charges = [...(current.charges || []), ...(envoye.charges || []).filter(c => !idsCharges.has(c.id))];
      out.paiements = [...(current.paiements || []), ...nouveauxPaiements];
      const nouveauxMouvements = (envoye.mouvements || []).filter(m => !avantM.has(m.id));
      for (const m of nouveauxMouvements){
        const p = nouveauxPaiements.find(x => x.id === m.paiementId);
        if (!p || m.type !== 'in' || num(m.montant) !== num(p.montant)) return err('Mouvement de trésorerie non autorisé');
      }
      out.mouvements = [...nouveauxMouvements, ...(current.mouvements || [])];
      return { state: out };
    }
    if (role === 'censeur'){
      const out = { ...current, classes: envoye.classes || current.classes, calendrier: envoye.calendrier || current.calendrier };
      // Le censeur valide les notes et prépare le conseil ; seul le directeur publie (ou retire) les bulletins aux familles.
      const publicationChangee = (avant, apres) => apres !== undefined && Object.keys({ ...avant, ...apres }).some(k => !!avant?.[k]?.publie !== !!apres?.[k]?.publie);
      if (publicationChangee(current.conseils, envoye.conseils) || publicationChangee(current.bulletinsMensuels, envoye.bulletinsMensuels)) return err('Seul le directeur publie les bulletins aux familles');
      for (const k of [...CLES_PEDAGOGIE, ...CLES_VIE_SCOLAIRE, ...CLES_COMMUNICATION, ...CLES_RESSOURCES]) if (k !== 'evaluations' && envoye[k] !== undefined) out[k] = envoye[k];
      // Le censeur ne change que les notes des matières qu'il enseigne lui-même.
      if (envoye.evaluations !== undefined){ const notes = fusionnerNotes(current, envoye.evaluations, user?.id, aujourdhui); if (notes.erreur) return err(notes.erreur); out.evaluations = notes.evaluations; }
      if (envoye.reglagesEcole?.creneaux && !memeObjet(envoye.reglagesEcole.creneaux, current.reglagesEcole?.creneaux)) out.reglagesEcole = { ...(current.reglagesEcole || {}), creneaux: envoye.reglagesEcole.creneaux };
      const avant = current.eleves || [], recus = envoye.eleves || [];
      const recusE = parId(recus);
      if (recus.length !== avant.length || avant.some(e => !recusE.has(e.id))) return err('Seuls la direction et le secrétariat inscrivent ou retirent des élèves');
      for (const e of avant){ const refus = refusStatut(e, recusE.get(e.id), role); if (refus) return err(refus); }
      out.eleves = avant.map(e => { const r = recusE.get(e.id); const fusion = { ...r }; for (const k of CHAMPS_FINANCIERS_ELEVE){ if (e[k] !== undefined) fusion[k] = e[k]; else delete fusion[k]; } return fusion; });
      return { state: out };
    }
    return err('Votre rôle ne permet pas d\'enregistrer ces données');
  }
  /* La direction ne touche pas aux notes : elle rouvre la saisie et le professeur corrige.
     Seule exception : le passage à une nouvelle année, quand l'ancienne est archivée. */
  function refusDirection(current, envoye, anneeArchivee){
    const avant = current.evaluations || [], apres = envoye.evaluations || [];
    if (memeObjet(avant, apres)) return null;
    if (!apres.length && envoye.annee?.id !== current.annee?.id && anneeArchivee) return null;
    const parId = new Map(avant.map(x => [x.id, x]));
    if (apres.length === avant.length && apres.every(x => parId.has(x.id) && memeObjet(parId.get(x.id), x))) return null;
    return 'La direction ne peut pas modifier les notes. Rouvrez la saisie : le professeur de la matière fera la correction.';
  }

  /* ── MODIFICATIONS SIMULTANÉES ──
     Fusion à trois : « base » (dernier état connu), « local » (cet appareil), « serveur »
     (modifié entre-temps par un collègue). Les éléments différents sont réunis ; un même
     élément changé des deux côtés est signalé comme conflit. */
  function fusionner3(base, local, serveur){
    const conflits = [], egal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const liste = v => Array.isArray(v) && v.every(x => x && typeof x === 'object' && x.id !== undefined);
    const objet = v => v && typeof v === 'object' && !Array.isArray(v);
    const fus = (b, l, s, chemin) => {
      if (egal(l, b) || egal(l, s)) return s;
      if (egal(s, b)) return l;
      if (liste(l) && liste(s) && (b === undefined || liste(b))){
        const B = new Map((b || []).map(x => [x.id, x])), L = new Map(l.map(x => [x.id, x])), S = new Set(s.map(x => x.id)), out = [];
        for (const x of s){
          if (L.has(x.id)) out.push(fus(B.get(x.id), L.get(x.id), x, chemin + '.' + x.id));
          else if (!B.has(x.id)) out.push(x);                                  // ajouté par un collègue
          else if (!egal(B.get(x.id), x)){ conflits.push(chemin); out.push(x); } // supprimé ici, modifié là-bas
        }
        const neufs = l.filter(x => !S.has(x.id) && !B.has(x.id));
        l.filter(x => !S.has(x.id) && B.has(x.id) && !egal(B.get(x.id), x)).forEach(() => conflits.push(chemin));
        return l.length && neufs.includes(l[0]) ? [...neufs, ...out] : [...out, ...neufs];
      }
      if (objet(l) && objet(s)){
        const out = {}, bb = objet(b) ? b : {};
        for (const k of new Set([...Object.keys(s), ...Object.keys(l)])){ const v = fus(bb[k], l[k], s[k], chemin ? chemin + '.' + k : k); if (v !== undefined) out[k] = v; }
        return out;
      }
      conflits.push(chemin); return s;
    };
    return { state: fus(base, local, serveur, ''), conflits };
  }

  // Contrôles de cohérence appliqués à chaque sauvegarde, quel que soit le rôle.
  function validerEtat(state){
    const charges = new Map((state.charges || []).map(c => [c.id, c]));
    const affecte = new Map();
    for (const p of state.paiements || []){
      if (!Number.isFinite(Number(p.montant)) || num(p.montant) <= 0) return 'Paiement ' + (p.num || '') + ' : montant invalide';
      const somme = (p.affectations || []).reduce((s, a) => s + num(a.montant), 0);
      if (Math.abs(somme - num(p.montant)) > 0.5) return 'Paiement ' + (p.num || '') + ' : la répartition ne correspond pas au montant';
      if (p.annule) continue;
      for (const a of p.affectations || []){
        if (!charges.has(a.chargeId) || num(a.montant) <= 0) return 'Le reçu ' + (p.num || '') + ' porte sur des frais qui n\'existent plus : un élève ou des frais déjà payés ne peuvent pas être supprimés';
        affecte.set(a.chargeId, (affecte.get(a.chargeId) || 0) + num(a.montant));
      }
    }
    for (const [id, total] of affecte){ if (total - num(charges.get(id).montant) > 0.5) return 'Des frais sont payés plus que leur montant (' + charges.get(id).libelle + ')'; }
    for (const k of CLES_ECOLE){ if (state[k] !== undefined && state[k] !== null && Array.isArray(valeurVide(k)) !== Array.isArray(state[k])) return 'Donnée invalide : ' + k; }
    const nums = new Set();
    for (const p of state.paiements || []){ if (p.num){ if (nums.has(p.num)) return 'Numéro de reçu en double : ' + p.num; nums.add(p.num); } }
    for (const ev of state.evaluations || []){
      for (const v of Object.values(ev.notes || {})){
        if (v === 'abs' || v === '' || v === null || ['A', 'EC', 'NA'].includes(v)) continue;
        const n = Number(String(v).replace(',', '.'));
        if (!Number.isFinite(n) || n < 0 || n > num(ev.sur || 20)) return 'Note invalide dans « ' + (ev.libelle || 'évaluation') + ' » (entre 0 et ' + (ev.sur || 20) + ')';
      }
    }
    const capacites = new Map((state.classes || []).map(c => [c.id, c]));
    for (const e of state.eleves || []){ if (e.classeId && !capacites.has(e.classeId)) return ((e.nom || '') + ' ' + (e.prenom || '')).trim() + ' est inscrit(e) dans une classe qui n\'existe plus : une classe qui a des élèves ne peut pas être supprimée'; }
    return null;
  }

  /* ── NUMÉROS SUIVIS (reçus, matricules) ── */
  function suivant(liste, champ, base, taille){
    const max = (liste || []).reduce((m, x) => String(x[champ] || '').startsWith(base) ? Math.max(m, Number(String(x[champ]).slice(base.length)) || 0) : m, 0);
    return base + String(max + 1).padStart(taille, '0');
  }
  const prochainRecu = state => suivant(state.paiements, 'num', 'RC-' + state.annee.id.slice(0, 4) + '-', 5);
  const prochainMatricule = state => suivant(state.eleves, 'matricule', ((state.reglagesEcole?.prefixeMatricule || 'E').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'E') + state.annee.id.slice(2, 4) + '-', 4);
  /* Deux personnes ont enregistré en même temps : le numéro déjà pris sur le serveur y reste,
     ce que cet appareil vient d'ajouter prend le suivant. */
  function corrigerNumeros(state, serveur){
    const recus = new Set((serveur.paiements || []).map(p => p.num)), mats = new Set((serveur.eleves || []).map(e => e.matricule));
    const paiementsServeur = new Set((serveur.paiements || []).map(p => p.id)), elevesServeur = new Set((serveur.eleves || []).map(e => e.id));
    for (const p of state.paiements || []){
      if (paiementsServeur.has(p.id) || !recus.has(p.num)) continue;
      const ancien = p.num; p.num = prochainRecu(state);
      for (const m of state.mouvements || []) if (m.paiementId === p.id) m.lib = String(m.lib).replace(ancien, p.num);
    }
    for (const e of state.eleves || []) if (!elevesServeur.has(e.id) && e.matricule && mats.has(e.matricule)) e.matricule = prochainMatricule(state);
    return state;
  }

  /* ── MONTANTS EN LETTRES (reçus) ── */
  function enLettres(n){
    n = Math.round(Math.abs(n));
    const u = ['zéro','un','deux','trois','quatre','cinq','six','sept','huit','neuf','dix','onze','douze','treize','quatorze','quinze','seize','dix-sept','dix-huit','dix-neuf'];
    const d = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];
    const sous100 = (x, finale = true) => {
      if (x < 20) return u[x];
      const t = Math.floor(x / 10), r = x % 10;
      if (t === 7 || t === 9) return d[t] + (r === 1 && t === 7 ? ' et ' : '-') + u[10 + r];
      if (r === 0) return t === 8 ? (finale ? 'quatre-vingts' : 'quatre-vingt') : d[t];
      return d[t] + (r === 1 && t !== 8 ? ' et ' : '-') + u[r];
    };
    // Orthographe traditionnelle des chèques et reçus : « deux cent cinquante mille ».
    const sous1000 = (x, finale = true) => {
      const c = Math.floor(x / 100), r = x % 100;
      const centaines = c === 0 ? '' : c === 1 ? 'cent' : u[c] + ' cent' + (r === 0 && finale ? 's' : '');
      return [centaines, r ? sous100(r, finale) : ''].filter(Boolean).join(' ');
    };
    if (n === 0) return 'zéro';
    const parts = [];
    const mds = Math.floor(n / 1e9), mns = Math.floor(n % 1e9 / 1e6), mil = Math.floor(n % 1e6 / 1000), rest = n % 1000;
    if (mds) parts.push(sous1000(mds) + (mds > 1 ? ' milliards' : ' milliard'));
    if (mns) parts.push(sous1000(mns) + (mns > 1 ? ' millions' : ' million'));
    if (mil) parts.push(mil === 1 ? 'mille' : sous1000(mil, false) + ' mille');
    if (rest) parts.push(sous1000(rest));
    return parts.join(' ');
  }

  /* ── NOUVELLE ÉCOLE ── */
  function etatEcoleVide(aujourdhui){
    const annee = anneeParDefaut(aujourdhui);
    return { ...Object.fromEntries(CLES_ECOLE.map(k => [k, valeurVide(k)])), annee, calendrier: calendrierParDefaut(annee), classes: [], eleves: [], charges: [], paiements: [], bareme: baremeParDefaut(), fraisAnnexes: fraisAnnexesParDefaut(), reglagesEcole: reglagesParDefaut() };
  }
  function reglagesParDefaut(){
    return { prefixeMatricule: '', bloquerBulletinImpaye: false, calculMoyenne: '50-50', modeles: { ...MODELES_MESSAGES } };
  }

  return {
    NIVEAUX, CYCLES, niveau, examenNiveau, ordreNiveau, CATEGORIES_FRAIS, MODES_PAIEMENT, TYPES_REDUCTION, STATUTS_ELEVE, ATTENTE, REFUSE, finInscriptions, inscriptionTardive, inscriptionsEnAttente, approuverInscription, refusStatut, niveauEspaceEleve, espaceEleve, JOURS_APPELS, ROLES, CLES_ECOLE, CLES_PEDAGOGIE, CLES_VIE_SCOLAIRE, valeurVide, classesDuProf,
    PUBLICS, publicsEvenement, evenementVisible, trimestreCommence, refusSaisie, refusDirection, fusionner3,
    paques, anneeParDefaut, moisDeLAnnee, labelMois, deMois, calendrierParDefaut, jourSansCours, addDays,
    baremeParDefaut, fraisAnnexesParDefaut, fraisNiveau, reductionPour, nouvelleCharge, chargesInscription, chargesFrais,
    rapprochementMois, paieMois, situationFamilles, ecrituresEcole, compteTresorerie,
    payeParCharge, chargesOuvertes, grouperEcheances, affecterPaiement, indexFrais, situationEleve, detailPaiement, trierCharges,
    recouvrement, elevesActifs, numeroInternational, MODELES_MESSAGES, remplir, enLettres,
    etatVisible, fusionnerPourRole, validerEtat, etatEcoleVide, reglagesParDefaut, prochainRecu, prochainMatricule, corrigerNumeros
  };
});
