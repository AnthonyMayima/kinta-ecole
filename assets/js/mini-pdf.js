'use strict';
/* ════════════════════════════════════════════
   KINTA ÉCOLE — PETITS PDF SANS DÉPENDANCE
   Reçus, bulletins et documents simples créés directement dans le navigateur,
   donc téléchargeables même sans internet. Polices standard Helvetica.
════════════════════════════════════════════ */
(function(root, factory){
  const api = factory(root.ECOLE || (typeof require === 'function' ? require('./ecole-core') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KPDF = api;
})(typeof self !== 'undefined' ? self : this, function(EC){
  const L = 595, H = 842, M = 42; // A4 en points
  const N = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  const B = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
  const CP = { '€': 128, '…': 133, 'Œ': 140, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, 'œ': 156 };
  const propre = t => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ').replace(/[\r\n\t]+/g, ' ');
  const octets = t => [...propre(t)].map(c => CP[c] || (c.codePointAt(0) < 256 ? c.codePointAt(0) : 63));
  const chaine = t => '(' + octets(t).map(o => o === 40 || o === 41 || o === 92 ? '\\' + String.fromCharCode(o) : o < 127 ? String.fromCharCode(o) : '\\' + o.toString(8)).join('') + ')';
  function largeur(t, taille, gras){
    let w = 0;
    for (const c of propre(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '')){ const i = c.codePointAt(0) - 32; w += (gras ? B : N)[i] ?? 556; }
    return w * taille / 1000;
  }
  const rgb = h => [1, 3, 5].map(i => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');

  class Doc {
    constructor(){ this.pages = []; this.page(); }
    page(){ this.ops = []; this.pages.push(this.ops); this.y = M; return this; }
    // y compté depuis le haut de la page
    texte(t, x, y, { taille = 10, gras = false, couleur = '#0f172a', align = 'g', max } = {}){
      t = propre(t);
      if (max){ while (t.length > 1 && largeur(t, taille, gras) > max) t = t.slice(0, -2).trimEnd() + '…'; }
      const w = largeur(t, taille, gras), px = align === 'd' ? x - w : align === 'c' ? x - w / 2 : x;
      this.ops.push(`BT /F${gras ? 2 : 1} ${taille} Tf ${rgb(couleur)} rg ${px.toFixed(2)} ${(H - y).toFixed(2)} Td ${chaine(t)} Tj ET`);
      return this;
    }
    ligne(x1, y1, x2, y2, couleur = '#cbd5e1', ep = 0.7){ this.ops.push(`${rgb(couleur)} RG ${ep} w ${x1} ${(H - y1).toFixed(2)} m ${x2} ${(H - y2).toFixed(2)} l S`); return this; }
    rect(x, y, w, h, fond){ this.ops.push(`${rgb(fond)} rg ${x} ${(H - y - h).toFixed(2)} ${w} ${h} re f`); return this; }
    paragraphe(t, { taille = 10, gras = false, couleur, x = M, large = L - 2 * M, inter = 1.45 } = {}){
      for (const bloc of String(t ?? '').split('\n')){
        let l = '';
        const sortir = () => { if (this.y > H - M - 20) this.page(); this.texte(l, x, this.y + taille, { taille, gras, couleur }); this.y += taille * inter; l = ''; };
        for (const mot of propre(bloc).split(' ')){ if (l && largeur(l + ' ' + mot, taille, gras) > large) sortir(); l = l ? l + ' ' + mot : mot; }
        sortir();
      }
      return this;
    }
    // colonnes : [{ titre, l (largeur), align }], lignes : tableaux de textes ; gras pour la dernière si total
    tableau(colonnes, lignes, { total = false, taille = 9.5 } = {}){
      const h = taille + 10, large = colonnes.reduce((s, c) => s + c.l, 0);
      const tete = () => { this.rect(M, this.y, large, h, '#f1f5f9'); let x = M; for (const c of colonnes){ this.texte(c.titre, c.align === 'd' ? x + c.l - 6 : c.align === 'c' ? x + c.l / 2 : x + 6, this.y + h - 6.5, { taille: taille - 1, gras: true, couleur: '#475569', align: c.align }); x += c.l; } this.y += h; };
      tete();
      lignes.forEach((li, i) => {
        if (this.y + h > H - M){ this.page(); tete(); }
        const fort = total && i === lignes.length - 1; if (fort) this.rect(M, this.y, large, h, '#f8fafc');
        let x = M; colonnes.forEach((c, k) => { this.texte(li[k] ?? '', c.align === 'd' ? x + c.l - 6 : c.align === 'c' ? x + c.l / 2 : x + 6, this.y + h - 6.5, { taille, gras: fort || c.gras, align: c.align, max: c.l - 10 }); x += c.l; });
        this.y += h; this.ligne(M, this.y, M + large, this.y, '#e2e8f0', 0.6);
      });
      return this;
    }
    sortie(){
      const objs = [], n = this.pages.length;
      objs.push('<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${n} /Kids [${this.pages.map((_, i) => (5 + i * 2) + ' 0 R').join(' ')}] >>`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      this.pages.forEach((ops, i) => { const s = ops.join('\n'); objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${L} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`); });
      let out = '%PDF-1.4\n'; const pos = [];
      objs.forEach((o, i) => { pos.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
      const xref = out.length;
      return out + `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    }
    dataURL(){ return 'data:application/pdf;base64,' + btoa(this.sortie()); }
    telecharger(nom){ const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([this.sortie()], { type: 'application/pdf' })); a.download = nom.replace(/[\\/:*?"<>|]/g, '-'); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  }

  /* ── Documents de l'école ── */
  const dateFr = d => String(d || '').slice(0, 10).split('-').reverse().join('/');
  const fcfa = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+$)/g, ' ') + ' FCFA';
  const note = v => v === null || v === undefined ? '—' : String(Math.round(v * 100) / 100).replace('.', ',');
  const TRI = { T1: '1er trimestre', T2: '2e trimestre', T3: '3e trimestre' };
  function entete(doc, ecole, titre){
    doc.texte('RÉPUBLIQUE DU CONGO — Unité * Travail * Progrès', M, 48, { taille: 7.5, gras: true, couleur: '#475569' });
    doc.texte(ecole.nom || 'École', M, 68, { taille: 16, gras: true, max: 380 });
    doc.texte([ecole.adresse, ecole.tel].filter(Boolean).join(' · '), M, 82, { taille: 9, couleur: '#475569', max: 400 });
    doc.texte('Année scolaire ' + (ecole.annee || ''), L - M, 68, { taille: 9.5, gras: true, couleur: '#3142a8', align: 'd' });
    doc.ligne(M, 92, L - M, 92, '#3142a8', 2);
    doc.texte(titre, L / 2, 122, { taille: 15, gras: true, align: 'c' }); doc.y = 142;
  }
  function identite(doc, paires){ // deux colonnes
    paires.forEach(([k, v], i) => { const x = i % 2 ? L / 2 + 6 : M; doc.texte(k + ' :', x, doc.y + 10, { couleur: '#475569' }); doc.texte(v || '—', x + largeur(k + ' : ', 10) + 2, doc.y + 10, { gras: true, max: 170 }); if (i % 2 || i === paires.length - 1) doc.y += 17; });
    doc.y += 8;
  }
  function recu(ecole, enfant, p, finances, parent){
    const doc = new Doc(); entete(doc, ecole, 'REÇU DE PAIEMENT N° ' + p.num);
    identite(doc, [['Élève', enfant.prenom + ' ' + enfant.nom], ['Matricule', enfant.matricule], ['Classe', enfant.classe], ['Date', dateFr(p.date)], ['Mode de paiement', p.mode], [p.ref ? 'Référence' : 'Parent', p.ref || parent]]);
    doc.tableau([{ titre: 'FRAIS RÉGLÉS', l: 371 }, { titre: 'MONTANT PAYÉ', l: 140, align: 'd' }], [...(p.lignes || []).map(l => [l.libelle + (l.montant < l.total ? ' (partiel sur ' + fcfa(l.total) + ')' : ''), fcfa(l.montant)]), ['TOTAL REÇU', fcfa(p.montant)]], { total: true });
    doc.y += 12; doc.paragraphe('Arrêté le présent reçu à la somme de : ' + EC.enLettres(p.montant) + ' francs CFA.');
    if (p.par) doc.paragraphe('Reçu par : ' + p.par);
    doc.y += 8;
    if (finances) doc.paragraphe('Reste à payer sur l\'année au ' + dateFr(new Date().toISOString()) + ' : ' + fcfa(finances.reste) + (finances.echu > 0 ? ' (dont ' + fcfa(finances.echu) + ' en retard)' : ''), { gras: true });
    doc.texte('Copie téléchargée depuis l\'espace parents. L\'original signé est délivré par le secrétariat.', M, H - 50, { taille: 8, couleur: '#64748b' });
    return doc;
  }
  function bulletin(ecole, enfant, b){
    const doc = new Doc(); entete(doc, ecole, 'BULLETIN DE NOTES — ' + (TRI[b.trimestre] || '').toUpperCase());
    identite(doc, [['Élève', enfant.prenom + ' ' + enfant.nom], ['Matricule', enfant.matricule], ['Classe', enfant.classe], ['Effectif', String(b.effectif)]]);
    const C = { A: 'Acquis', EC: 'En cours d\'acquisition', NA: 'Non acquis' };
    if (b.maternelle) doc.tableau([{ titre: 'DOMAINE', l: 311 }, { titre: 'APPRÉCIATION', l: 200 }], b.lignes.map(l => [l.nom, C[l.competence] || '—']));
    else {
      doc.tableau([{ titre: 'MATIÈRE', l: 171 }, { titre: 'COEF.', l: 40, align: 'c' }, { titre: 'DEVOIRS', l: 56, align: 'c' }, { titre: 'COMPO.', l: 52, align: 'c' }, { titre: 'MOY. /20', l: 58, align: 'c', gras: true }, { titre: 'RANG', l: 40, align: 'c' }, { titre: 'APPRÉCIATION', l: 94 }], b.lignes.map(l => [l.nom, String(l.coef), note(l.devoirs), note(l.composition), note(l.moyenne), String(l.rang || '—'), l.appreciation]), { taille: 9 });
      doc.y += 14; doc.rect(M, doc.y, L - 2 * M, 34, '#f0fdf4');
      doc.texte('Moyenne générale : ' + note(b.moyenne) + ' / 20', M + 10, doc.y + 22, { taille: 13, gras: true, couleur: '#3142a8' });
      doc.texte('Rang : ' + (b.rang || '—') + ' sur ' + b.effectif + '   ·   Moyenne de la classe : ' + note(b.moyenneClasse), L - M - 10, doc.y + 21, { align: 'd' }); doc.y += 44;
    }
    doc.y += 8; doc.paragraphe('Absences : ' + (b.absences ?? 0) + '   ·   Retards : ' + (b.retards ?? 0));
    if (b.decision) doc.paragraphe('Décision du conseil : ' + b.decision, { gras: true });
    if (b.observation) doc.paragraphe('Observation : ' + b.observation);
    doc.texte('Copie téléchargée en ligne. Seul le bulletin signé par la direction fait foi.', M, H - 50, { taille: 8, couleur: '#64748b' });
    return doc;
  }
  function emploiDuTemps(ecole, titre, cours){
    const doc = new Doc(); entete(doc, ecole, titre);
    const J = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'], jours = [1, 2, 3, 4, 5, 6].filter(j => j < 6 || cours.some(c => c.jour === 6));
    const heures = [...new Set(cours.map(c => c.debut + '-' + c.fin))].sort(), l = (511 - 61) / jours.length;
    doc.tableau([{ titre: 'HEURE', l: 61, gras: true }, ...jours.map(j => ({ titre: J[j].toUpperCase(), l }))], heures.flatMap(h => [[h.split('-')[0], ...jours.map(j => cours.find(c => c.jour === j && c.debut + '-' + c.fin === h)?.matiere || '')], [h.split('-')[1], ...jours.map(j => { const c = cours.find(x => x.jour === j && x.debut + '-' + x.fin === h); return c ? c.prof || c.classe || '' : ''; })]]), { taille: 8 });
    return doc;
  }
  function cours(ecole, titre, sousTitre, sections){
    const doc = new Doc(); entete(doc, ecole, titre);
    doc.texte(sousTitre, L / 2, doc.y, { align: 'c', couleur: '#475569' }); doc.y += 22;
    for (const [t, texte] of sections){ doc.y += 8; doc.paragraphe(t, { taille: 12, gras: true, couleur: '#3142a8' }); doc.paragraphe(texte, { taille: 10.5 }); }
    return doc;
  }
  function releve(ecole, enfant, f){
    const doc = new Doc(); entete(doc, ecole, 'RELEVÉ DES PAIEMENTS');
    identite(doc, [['Élève', enfant.prenom + ' ' + enfant.nom], ['Classe', enfant.classe], ['Matricule', enfant.matricule], ['Édité le', dateFr(new Date().toISOString())]]);
    doc.tableau([{ titre: 'DATE', l: 70 }, { titre: 'REÇU', l: 110 }, { titre: 'FRAIS RÉGLÉS', l: 211 }, { titre: 'MONTANT', l: 120, align: 'd' }], [...f.paiements.map(p => [dateFr(p.date), p.num, (p.lignes || []).map(l => l.libelle).join(', '), fcfa(p.montant)]), ['TOTAL', '', '', fcfa(f.paiements.reduce((s, p) => s + p.montant, 0))]], { total: true });
    doc.y += 12; doc.paragraphe('Reste à payer sur l\'année : ' + fcfa(f.reste) + (f.echu > 0 ? ' (dont ' + fcfa(f.echu) + ' en retard)' : ''), { gras: true });
    return doc;
  }
  return { Doc, releve, recu, bulletin, emploiDuTemps, cours, fcfa, dateFr };
});
