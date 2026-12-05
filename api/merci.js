'use strict';
/*
 * Étape 2 : FedaPay renvoie le client ici avec ?id=...&status=...
 * On ne fait PAS confiance au "status" de l'adresse : on redemande
 * le vrai statut à FedaPay avec la clé secrète avant de livrer l'ebook.
 */
const { CFG, fedapay, transaction, lienTelechargement, e, lienWhatsapp, pixelsAchat, page } = require('../lib/outils');

module.exports = async (req, res) => {
  const id = parseInt(String((req.query && req.query.id) || ''), 10);
  if (!(id > 0)) {
    res.statusCode = 303;
    res.setHeader('Location', '/');
    return res.end();
  }

  const tx = transaction(await fedapay('GET', '/transactions/' + id));
  const statut = tx ? tx.status : null;
  const montant = tx ? Number(tx.amount) : 0;
  const ws = (m) => e(lienWhatsapp(m));

  if (tx && statut === 'approved' && montant >= CFG.prix) {
    console.log('Vente approuvée', id, montant);
    return page(res, 200, 'Merci pour ton achat',
      '<h1>Paiement reçu. Bienvenue !</h1>'
      + '<p>Ton ebook est prêt. Télécharge-le maintenant et garde cette page dans tes favoris : tu peux y revenir pour retélécharger le PDF.</p>'
      + '<a class="btn" href="' + e(lienTelechargement(id)) + '">Télécharger mon ebook (PDF)</a>'
      + '<a class="btn vert" href="' + ws("Bonjour, je viens d'acheter l'ebook (commande " + id + '). Je veux rejoindre le groupe des acheteurs.') + '">Rejoindre le groupe WhatsApp des acheteurs</a>'
      + '<p class="petit">Numéro de commande : ' + id + '. Un souci ? Écris-nous sur WhatsApp avec ce numéro.</p>',
      pixelsAchat(montant, id));
  }

  if (!tx) {
    return page(res, 200, 'Vérification en cours',
      '<h1>On vérifie ton paiement…</h1><p>La vérification avec FedaPay n\'a pas répondu. Attends quelques secondes puis actualise. Ton paiement n\'est pas perdu.</p>'
      + '<a class="btn" href="/merci?id=' + id + '">Actualiser</a>'
      + '<a class="btn vert" href="' + ws("Bonjour, j'ai payé l'ebook (commande " + id + ') mais je ne le reçois pas.') + '">Écrire sur WhatsApp</a>'
      + '<p class="petit">Numéro de commande : ' + id + '</p>');
  }

  if (statut === 'pending') {
    return page(res, 200, 'Paiement en cours',
      '<h1>Ton paiement est en cours de validation</h1><p>Valide la demande sur ton téléphone avec ton code Mobile Money, puis actualise cette page.</p>'
      + '<a class="btn" href="/merci?id=' + id + '">Actualiser</a><p class="petit">Numéro de commande : ' + id + '</p>');
  }

  return page(res, 200, 'Paiement non abouti',
    "<h1>Le paiement n'a pas abouti</h1><p>Aucun montant n'a été validé. Tu peux réessayer, ou nous écrire si ton compte a été débité.</p>"
    + '<a class="btn" href="/#commander">Réessayer le paiement</a>'
    + '<a class="btn vert" href="' + ws("Bonjour, mon paiement pour l'ebook n'a pas abouti (commande " + id + ').') + '">Écrire sur WhatsApp</a>');
};
