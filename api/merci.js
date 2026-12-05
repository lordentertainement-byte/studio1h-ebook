'use strict';
/*
 * Étape 2 : FedaPay renvoie le client ici avec ?id=...&status=...
 * On ne fait PAS confiance au "status" de l'adresse : on redemande
 * le vrai statut à FedaPay avec la clé secrète avant de livrer l'ebook.
 */
const { CFG, fedapay, transaction, lienTelechargement, e, lienContact, pixelsAchat, page } = require('../lib/outils');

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
  const contact = (sujet) => '<a class="btn second" href="' + e(lienContact(sujet)) + '">Nous écrire : ' + e(CFG.contact) + '</a>';

  if (tx && statut === 'approved' && montant >= CFG.prix) {
    console.log('Vente approuvée', id, montant);
    return page(res, 200, 'Merci pour ton achat',
      '<h1>Paiement reçu. Bienvenue !</h1>'
      + '<p>Ton ebook est prêt. Télécharge-le maintenant et garde cette page dans tes favoris : tu peux y revenir pour retélécharger le PDF.</p>'
      + '<a class="btn" href="' + e(lienTelechargement(id)) + '">Télécharger mon ebook (PDF)</a>'
      + (CFG.emailActif ? '<p>Tu reçois aussi l\'ebook par email dans quelques minutes (pense à regarder dans les spams).</p>' : '')
      + '<p class="petit">Numéro de commande : ' + id + '. Une question ? Écris-nous à <a href="' + e(lienContact('Commande ' + id)) + '">' + e(CFG.contact) + '</a> avec ce numéro.</p>',
      pixelsAchat(montant, id));
  }

  if (!tx) {
    return page(res, 200, 'Vérification en cours',
      '<h1>On vérifie ton paiement…</h1><p>La vérification avec FedaPay n\'a pas répondu. Attends quelques secondes puis actualise. Ton paiement n\'est pas perdu.</p>'
      + '<a class="btn" href="/merci?id=' + id + '">Actualiser</a>'
      + contact('Commande ' + id + " : paiement effectué, ebook non reçu")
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
    + contact('Commande ' + id + ' : paiement non abouti'));
};
