'use strict';
/*
 * Étape 1 du paiement : crée la transaction chez FedaPay
 * puis envoie le client sur la page de paiement sécurisée FedaPay.
 */
const { CFG, fedapay, transaction, e, lienWhatsapp, page } = require('../lib/outils');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.statusCode = 303;
    res.setHeader('Location', '/#commander');
    return res.end();
  }

  const corps = typeof req.body === 'object' && req.body ? req.body : Object.fromEntries(new URLSearchParams(String(req.body || '')));
  const prenom = String(corps.prenom || '').trim().slice(0, 60);
  const nom = String(corps.nom || '').trim().slice(0, 60);
  const email = String(corps.email || '').trim().slice(0, 120);

  if (!prenom || !nom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return page(res, 400, 'Informations incomplètes',
      '<h1>Il manque une information</h1><p>Merci de renseigner ton prénom, ton nom et une adresse email valide.</p>'
      + '<a class="btn" href="/#commander">Revenir au formulaire</a>');
  }

  const hote = req.headers['x-forwarded-host'] || req.headers.host;
  const creation = await fedapay('POST', '/transactions', {
    description: CFG.description,
    amount: CFG.prix,
    currency: { iso: 'XOF' },
    callback_url: 'https://' + hote + '/merci',
    customer: { firstname: prenom, lastname: nom, email },
  });
  const tx = transaction(creation);

  let urlPaiement = null;
  if (tx && tx.id) {
    const jeton = await fedapay('POST', '/transactions/' + Number(tx.id) + '/token');
    urlPaiement = jeton && jeton.url;
  }

  if (!urlPaiement) {
    return page(res, 502, 'Paiement indisponible',
      "<h1>Le paiement n'a pas pu démarrer</h1><p>Réessaie dans une minute. Si le problème continue, écris-nous sur WhatsApp et on t'aide tout de suite.</p>"
      + '<a class="btn" href="/#commander">Réessayer</a>'
      + '<a class="btn vert" href="' + e(lienWhatsapp("Bonjour, je n'arrive pas à payer l'ebook sur le site.")) + '">Écrire sur WhatsApp</a>');
  }

  console.log('Commande créée', tx.id, email);
  res.statusCode = 303;
  res.setHeader('Location', urlPaiement);
  res.end();
};
