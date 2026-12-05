'use strict';
/*
 * Notification FedaPay (webhook) : à chaque paiement approuvé, envoie l'ebook par email.
 * Fonctionne même si le client ferme son navigateur avant de revenir sur le site.
 *
 * Sécurité : l'adresse du webhook contient un jeton secret (?cle=...), et le contenu
 * de la notification n'est jamais cru sur parole : la transaction est redemandée à
 * FedaPay avec la clé secrète avant tout envoi.
 */
const crypto = require('crypto');
const { CFG, fedapay, transaction, lienTelechargement, lireEbook } = require('../lib/outils');
const { envoyerEbook } = require('../lib/email');

function jetonValide(recu) {
  const attendu = (process.env.WEBHOOK_TOKEN || '').trim();
  if (!attendu || typeof recu !== 'string' || recu.length !== attendu.length) return false;
  return crypto.timingSafeEqual(Buffer.from(recu), Buffer.from(attendu));
}

module.exports = async (req, res) => {
  const repondre = (code, texte) => { res.statusCode = code; res.setHeader('Content-Type', 'text/plain'); res.end(texte); };

  if (req.method !== 'POST') return repondre(405, 'POST uniquement');
  if (!jetonValide(String((req.query && req.query.cle) || ''))) return repondre(401, 'Jeton invalide');

  let evenement = req.body;
  if (typeof evenement === 'string') { try { evenement = JSON.parse(evenement); } catch { evenement = null; } }
  const nom = evenement && evenement.name;
  const idRecu = evenement && evenement.entity && evenement.entity.id;

  if (nom !== 'transaction.approved' || !idRecu) return repondre(200, 'Ignoré : ' + (nom || 'inconnu'));

  // On redemande la transaction à FedaPay : la seule source de vérité.
  const tx = transaction(await fedapay('GET', '/transactions/' + Number(idRecu)));
  if (!tx) return repondre(503, 'FedaPay injoignable, réessayer');
  if (tx.status !== 'approved' || Number(tx.amount) < CFG.prix) return repondre(200, 'Transaction non approuvée');

  if (!CFG.emailActif) {
    console.log('Vente approuvée (webhook)', tx.id, '— envoi par email désactivé : GMAIL_USER / GMAIL_APP_PASSWORD manquants');
    return repondre(200, 'Email non configuré');
  }

  // Email du client : dans la transaction, sinon via sa fiche client FedaPay.
  let client = tx.customer || (evenement.entity && evenement.entity.customer) || null;
  if ((!client || !client.email) && tx.customer_id) {
    const fiche = await fedapay('GET', '/customers/' + Number(tx.customer_id));
    client = fiche && (fiche['v1/customer'] || fiche.customer || fiche);
  }
  if (!client || !client.email) {
    console.error('Vente', tx.id, ': email du client introuvable');
    return repondre(200, 'Email client introuvable');
  }

  const hote = req.headers['x-forwarded-host'] || req.headers.host;
  try {
    const messageId = await envoyerEbook({
      destinataire: client.email,
      prenom: client.firstname,
      id: tx.id,
      lienAbsolu: 'https://' + hote + lienTelechargement(tx.id),
      pdf: lireEbook(),
    });
    console.log('Ebook envoyé par email', tx.id, messageId);
    return repondre(200, 'Envoyé');
  } catch (err) {
    console.error('Échec envoi email', tx.id, err.message);
    return repondre(500, 'Échec envoi, FedaPay réessaiera');
  }
};
