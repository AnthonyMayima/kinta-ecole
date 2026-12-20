'use strict';

const jwt = require('jsonwebtoken');
const { get } = require('../../database/schema');
const { etatEcole } = require('../etat');

const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV !== 'production'
  ? 'kinta-local-development-secret-change-me'
  : '');

if (!JWT_SECRET) throw new Error('JWT_SECRET est obligatoire en production');

// Mots de passe écrits dans la documentation ou trop courants : à remplacer dès la première connexion.
const MDP_CONNUS = ['kinta2026', 'ecole2026', 'kinta-admin-2026', 'motdepasse', '12345678', '123456789', 'password', 'azertyui', 'azerty123'];
// Sur l'école fictive ou encore vide (hors production), on peut remettre le changement à plus tard pour faire des essais.
// MDP_FACULTATIF=true : le changement n'est plus demandé du tout (essais seulement, à retirer avant une vraie école).
const sansChangementMdp = () => process.env.MDP_FACULTATIF === 'true';
function mdpFacultatif(boutiqueId) {
  if (sansChangementMdp()) return true;
  if (process.env.NODE_ENV === 'production') return false;
  return !etatEcole(boutiqueId) || !!etatEcole(boutiqueId).reglagesEcole?.donneesFictives;
}

function generateToken(payload, expiresIn = '8h') {
  return jwt.sign(payload, JWT_SECRET, { expiresIn });
}

// Empreinte qui dépend du secret du serveur.
const sceau = texte => require('crypto').createHmac('sha256', JWT_SECRET).update(String(texte)).digest('hex');

function verifyToken(token) {
  try { return jwt.verify(token, JWT_SECRET); }
  catch(e) { return null; }
}

function authMiddleware(req, res, next) {
  const header = req.headers['authorization'];
  const token = header && header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Non authentifié — veuillez vous connecter' });
  const payload = verifyToken(token);
  if (!payload?.userId) return res.status(401).json({ error: 'Session expirée — reconnectez-vous' });
  const user = get('SELECT u.*, b.nom as boutique_nom FROM utilisateurs u JOIN boutiques b ON u.boutique_id = b.id WHERE u.id = ? AND u.actif = 1', [payload.userId]);
  if (!user) return res.status(401).json({ error: 'Utilisateur introuvable' });
  const subscription=get('SELECT statut,fin FROM abonnements WHERE boutique_id=?',[user.boutique_id]);
  if(subscription?.statut==='suspendu')return res.status(403).json({error:'Commerce suspendu. Contactez Kinta.'});
  if(subscription&&new Date(subscription.fin)<new Date())return res.status(402).json({error:'Abonnement expiré. Renouvelez votre formule Kinta.'});
  // Mot de passe connu de tous ou donné par la direction : rien d'autre n'est possible avant de le changer.
  if (user.mdp_provisoire && !mdpFacultatif(user.boutique_id) && !/^\/api\/auth\/(me|change-password)\b/.test(req.originalUrl))
    return res.status(403).json({ error: 'Choisissez d\'abord votre mot de passe personnel', code: 'MDP_PROVISOIRE' });
  req.user = { id: user.id, login: user.login, role: user.role, nom: user.nom, boutiqueId: user.boutique_id, boutiqueNom: user.boutique_nom, mdpProvisoire: !!user.mdp_provisoire && !sansChangementMdp() };
  next();
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Accès réservé aux administrateurs' });
  next();
}

function notVendeur(req, res, next) {
  if (req.user.role === 'vendeur') return res.status(403).json({ error: 'Accès non autorisé' });
  next();
}

function accountingOnly(req, res, next) {
  if (!['admin','comptable'].includes(req.user.role)) return res.status(403).json({ error: 'Accès réservé à la comptabilité' });
  next();
}

module.exports = { sceau, MDP_CONNUS, mdpFacultatif, sansChangementMdp, generateToken, verifyToken, authMiddleware, adminOnly, notVendeur, accountingOnly };
