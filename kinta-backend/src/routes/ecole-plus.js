'use strict';

/* Protection des données et services aux familles : sauvegardes, historique des notes,
   alertes SMS / WhatsApp, paiements en ligne. */
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { run } = require('../../database/schema');
const { etatEcole } = require('../etat');
const historique = require('../historique-notes');
const sauvegardes = require('../sauvegardes');
const alertes = require('../alertes');
const paiements = require('../paiements-en-ligne');

const role = (...r) => (req, res, next) => r.includes(req.user.role) ? next() : res.status(403).json({ error: 'Accès non autorisé' });
const faire = fn => async (req, res) => { try { res.json(await fn(req)); } catch (e) { if (!e.status) console.error(e.message); res.status(e.status || 400).json({ error: e.message }); } };
const tracer = (req, action, details = {}) => run('INSERT INTO audit_log (id,boutique_id,user_id,action,details) VALUES (?,?,?,?,?)', [uuidv4(), req.user.boutiqueId, req.user.id, action, JSON.stringify(details)]);

function createRouter(){
  const r = express.Router(), id = req => req.user.boutiqueId;
  const maBase = (req, res, next) => sauvegardes.autorise() ? next() : res.status(403).json({ error: 'Ce serveur contient plusieurs écoles : la sauvegarde est gérée par son responsable' });
  const vue = () => { const { dossier, derniere } = sauvegardes.lire(); return { dossier: dossier || '', derniere: derniere || null, emplacements: sauvegardes.emplacements(), ...sauvegardes.resume() }; };
  r.get('/ecole/sauvegardes', role('admin'), maBase, faire(vue));
  r.put('/ecole/sauvegardes', role('admin'), maBase, faire(req => { const dossier = String(req.body?.dossier || ''); sauvegardes.configurer(dossier); tracer(req, 'SAUVEGARDE_DOSSIER', { dossier }); if (dossier) sauvegardes.sauvegarder(); return vue(); }));
  r.post('/ecole/sauvegardes/maintenant', role('admin'), maBase, faire(() => { sauvegardes.sauvegarder(); return vue(); }));

  // La direction et le censeur voient tout ; un professeur voit ce qu'il a saisi et ses matières.
  r.get('/ecole/historique-notes', role('admin', 'censeur', 'professeur'), faire(req => {
    const q = req.query, f = { eleve: q.eleve, classe: q.classe, evaluation: q.evaluation, corrections: q.corrections === '1', page: q.page };
    if (req.user.role !== 'professeur') return historique.lister(id(req), f);
    const s = etatEcole(id(req)), ev = (s?.evaluations || []).find(e => e.id === q.evaluation);
    const sienne = ev && (s.affectations || []).some(a => a.profId === req.user.id && a.classeId === ev.classeId && a.matiereId === ev.matiereId);
    return historique.lister(id(req), sienne ? f : { ...f, user: req.user.id });
  }));

  r.get('/ecole/alertes', role('admin', 'secretaire', 'censeur'), faire(req => ({ reglages: req.user.role === 'admin' ? alertes.publique(id(req)) : undefined, journal: alertes.journal(id(req)) })));
  r.put('/ecole/alertes', role('admin'), faire(req => { const reglages = alertes.configurer(id(req), req.body || {}); tracer(req, 'ALERTES_REGLAGES', { canal: reglages.canal }); return { reglages }; }));
  r.post('/ecole/alertes/essai', role('admin'), faire(req => alertes.essayer(id(req), req.body?.tel)));

  r.get('/ecole/paiements-en-ligne', role('admin', 'secretaire'), faire(req => ({ reglages: req.user.role === 'admin' ? paiements.publique(id(req)) : undefined, paiements: paiements.lister(id(req)) })));
  r.put('/ecole/paiements-en-ligne', role('admin'), faire(req => { const reglages = paiements.configurer(id(req), req.body || {}); tracer(req, 'PAIEMENT_EN_LIGNE_REGLAGES', { actif: reglages.actif }); return { reglages }; }));
  r.post('/ecole/paiements-en-ligne/:id/verifier', role('admin', 'secretaire'), faire(async req => {
    if (!paiements.lister(id(req)).some(p => p.id === req.params.id)) throw Object.assign(new Error('Paiement introuvable'), { status: 404 });
    return { paiement: await paiements.verifier(req.params.id) };
  }));
  r.post('/ecole/paiements-en-ligne/:id/excedent', role('admin'), faire(req => { paiements.reglerExcedent(id(req), req.params.id, req.user, req.body?.note); tracer(req, 'TROP_PERCU_REGLE', { paiement: req.params.id }); return { success: true }; }));
  return r;
}
module.exports = { createRouter };
