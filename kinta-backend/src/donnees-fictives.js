'use strict';
/* École fictive : installée par la direction (Paramètres) ou, sur un site d'essai en ligne,
   à chaque démarrage. L'offre gratuite de l'hébergeur ne garde pas la base. */
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');
const { run, get, transaction, copierBase } = require('../database/schema');
const fichiers = require('./fichiers');

function installerDonneesFictives(bid,userId,{state,archives,comptes,documents}){
  const ligne=get('SELECT version FROM app_state WHERE boutique_id=?',[bid]);
  let sauvegarde=null;
  if(ligne){sauvegarde='avant-donnees-fictives-'+new Date().toISOString().replace(/[:.]/g,'-');copierBase(sauvegarde);}
  const joints={};for(const d of documents||[])joints[d.cle]=fichiers.enregistrer(bid,d,'ressource','U:'+userId);
  for(const r of [...(state.ressources||[]),...(state.notifications||[])])if(r.fichier?.cle)r.fichier=joints[r.fichier.cle]||null;
  const version=(Number(ligne?.version)||0)+1;
  const hash=(comptes||[]).length?bcrypt.hashSync('ecole2026',10):null;
  transaction(()=>{
    run("INSERT INTO app_state (boutique_id,data,updated_at,version) VALUES (?,?,datetime('now'),?) ON CONFLICT(boutique_id) DO UPDATE SET data=excluded.data,updated_at=datetime('now'),version=excluded.version",[bid,JSON.stringify(state),version]);
    run('DELETE FROM annees_archivees WHERE boutique_id=?',[bid]);
    for(const a of archives)if(/^\d{4}-\d{4}$/.test(a.anneeId))run("INSERT INTO annees_archivees (boutique_id,annee_id,data,cree_le) VALUES (?,?,?,?)",[bid,a.anneeId,JSON.stringify(a),a.archiveLe]);
    run('DELETE FROM portail_messages WHERE boutique_id=?',[bid]);for(const t of ['portail_lectures','notes_historique','alertes','paiements_portail'])run('DELETE FROM '+t+' WHERE boutique_id=?',[bid]);
    if(hash){
      for(const c of comptes)if(!get('SELECT id FROM utilisateurs WHERE id=? OR (boutique_id=? AND login=?)',[c.id,bid,c.login]))run('INSERT INTO utilisateurs (id,boutique_id,login,password_hash,role,nom,mdp_provisoire) VALUES (?,?,?,?,?,?,1)',[c.id,bid,c.login,hash,'professeur',c.nom]);
      run('UPDATE abonnements SET limite_utilisateurs=MAX(limite_utilisateurs,60) WHERE boutique_id=?',[bid]);
    }
    run('INSERT INTO audit_log (id,boutique_id,user_id,action,details) VALUES (?,?,?,?,?)',[uuidv4(),bid,userId,'DONNEES_FICTIVES',JSON.stringify({version,sauvegarde})]);
  });
  return {version,sauvegarde};
}

/* Seulement si COMPTES_DEMO=true, pour l'école des comptes de démonstration, et si elle n'a encore
   aucune donnée : rien n'est jamais remplacé ici. */
function preparerSiteDEssai(){
  if(process.env.COMPTES_DEMO!=='true')return false;
  const bid=get("SELECT boutique_id FROM utilisateurs WHERE id='demo-secretaire'")?.boutique_id;
  if(!bid||get('SELECT 1 AS ok FROM app_state WHERE boutique_id=?',[bid]))return false;
  const admin=get("SELECT id FROM utilisateurs WHERE boutique_id=? AND role='admin'",[bid]);if(!admin)return false;
  const demo=require('../../assets/js/ecole-demo'),jour=new Date().toISOString().slice(0,10),state=JSON.parse(JSON.stringify(demo.etatDemo(jour)));
  installerDonneesFictives(bid,admin.id,{state,...demo.ecoleDemoComplet(jour,state.settings)});
  return true;
}
module.exports={installerDonneesFictives,preparerSiteDEssai};
