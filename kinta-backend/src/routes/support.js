'use strict';

/* « Besoin d'aide ? » : une demande au support Kinta depuis l'application de l'école.
   Chaque utilisateur suit ses demandes et lit la réponse du support ; l'équipe Kinta les traite
   dans Kinta Admin (/api/kinta-admin/support). */
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { run, get, all } = require('../../database/schema');

const CATEGORIES = {
  connexion: 'Connexion et mots de passe', eleves: 'Élèves et inscriptions', frais: 'Frais, paiements et reçus',
  notes: 'Notes, bulletins et examens', vie: 'Appel, absences et discipline', parents: 'Espace parents et application',
  mobile: 'Paiement Mobile Money', donnees: 'Sauvegarde et données', impression: 'Impression et documents',
  suggestion: 'Suggestion d\'amélioration', autre: 'Autre question'
};
const URGENCES = { bloquant: 'Bloquant : je ne peux plus travailler', gênant: 'Gênant : je contourne le problème', question: 'Simple question' };
const STATUTS = ['Nouvelle', 'En cours', 'Résolue'];
const texte = (v, max) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, max);
const vue = d => ({ id: d.id, numero: d.numero, categorie: d.categorie, categorieNom: CATEGORIES[d.categorie] || d.categorie, urgence: d.urgence, sujet: d.sujet,
  description: d.description, page: d.page || '', contactMode: d.contact_mode || '', contact: d.contact || '', statut: d.statut, reponse: d.reponse || '',
  reponduPar: d.repondu_par || '', reponduLe: d.repondu_le || '', creeLe: d.cree_le, auteur: d.auteur_nom || '' });

// Coordonnées du support, réglées sur le serveur (jamais écrites dans le code).
const contact = () => ({ tel: process.env.KINTA_SUPPORT_TEL || '', whatsapp: process.env.KINTA_SUPPORT_WHATSAPP || '', email: process.env.KINTA_SUPPORT_EMAIL || '', horaires: process.env.KINTA_SUPPORT_HORAIRES || '' });

function createRouter(){
  const r = express.Router();
  r.get('/support', (req, res) => {
    // La direction voit toutes les demandes de l'école ; chacun voit les siennes.
    const l = req.user.role === 'admin'
      ? all('SELECT * FROM support_demandes WHERE boutique_id=? ORDER BY cree_le DESC LIMIT 50', [req.user.boutiqueId])
      : all('SELECT * FROM support_demandes WHERE boutique_id=? AND utilisateur_id=? ORDER BY cree_le DESC LIMIT 30', [req.user.boutiqueId, req.user.id]);
    res.json({ demandes: l.map(vue), categories: CATEGORIES, urgences: URGENCES, contact: contact() });
  });
  r.post('/support', (req, res) => {
    const b = req.body || {}, categorie = String(b.categorie || ''), urgence = String(b.urgence || '');
    const sujet = texte(b.sujet, 140), description = texte(b.description, 4000);
    if (!CATEGORIES[categorie]) return res.status(400).json({ error: 'Choisissez une catégorie' });
    if (!URGENCES[urgence]) return res.status(400).json({ error: 'Indiquez si le problème vous bloque' });
    if (sujet.length < 4) return res.status(400).json({ error: 'Résumez le problème en quelques mots' });
    if (description.length < 15) return res.status(400).json({ error: 'Décrivez le problème : ce que vous faisiez, ce qui s\'est passé' });
    if (Number(get("SELECT COUNT(*) AS n FROM support_demandes WHERE boutique_id=? AND cree_le>datetime('now','-1 day')", [req.user.boutiqueId]).n) >= 20) return res.status(429).json({ error: 'Trop de demandes aujourd\'hui. Appelez le support.' });
    const id = uuidv4(), n = Number(get('SELECT COUNT(*) AS n FROM support_demandes').n) + 1, numero = 'SUP-' + new Date().getFullYear() + '-' + String(n).padStart(5, '0');
    run('INSERT INTO support_demandes (id,numero,boutique_id,utilisateur_id,auteur_nom,role,categorie,urgence,sujet,description,page,contact_mode,contact,technique) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [id, numero, req.user.boutiqueId, req.user.id, req.user.nom || req.user.login, req.user.role, categorie, urgence, sujet, description, texte(b.page, 80), texte(b.contactMode, 20), texte(b.contact, 120), texte(b.technique, 600)]);
    run('INSERT INTO audit_log (id,boutique_id,user_id,action,details) VALUES (?,?,?,?,?)', [uuidv4(), req.user.boutiqueId, req.user.id, 'SUPPORT_DEMANDE', JSON.stringify({ numero, categorie, urgence })]);
    res.json({ demande: vue(get('SELECT * FROM support_demandes WHERE id=?', [id])) });
  });
  return r;
}

/* Côté Kinta Admin : liste de toutes les demandes et réponse. */
function adminRouter(allow){
  const r = express.Router();
  r.get('/support', (req, res) => res.json({ demandes: all('SELECT d.*, b.nom AS ecole FROM support_demandes d LEFT JOIN boutiques b ON b.id=d.boutique_id ORDER BY CASE d.statut WHEN \'Nouvelle\' THEN 0 WHEN \'En cours\' THEN 1 ELSE 2 END, d.cree_le DESC LIMIT 500').map(d => ({ ...vue(d), ecole: d.ecole || '', role: d.role || '', technique: d.technique || '' })) }));
  r.patch('/support/:id', allow('super_admin', 'support'), (req, res) => {
    const d = get('SELECT * FROM support_demandes WHERE id=?', [req.params.id]); if (!d) return res.status(404).json({ error: 'Demande introuvable' });
    const statut = STATUTS.includes(req.body?.statut) ? req.body.statut : d.statut, reponse = req.body?.reponse === undefined ? d.reponse : texte(req.body.reponse, 4000);
    const change = (reponse || '') !== (d.reponse || '');
    run("UPDATE support_demandes SET statut=?, reponse=?, repondu_par=?, repondu_le=CASE WHEN ? THEN datetime('now') ELSE repondu_le END, maj_le=datetime('now') WHERE id=?", [statut, reponse, change ? (req.ka.nom || req.ka.login) : d.repondu_par, change ? 1 : 0, d.id]);
    res.json({ demande: vue(get('SELECT * FROM support_demandes WHERE id=?', [d.id])) });
  });
  return r;
}
module.exports = { createRouter, adminRouter, CATEGORIES, URGENCES };
