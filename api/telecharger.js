'use strict';
/*
 * Étape 3 : envoie le PDF uniquement si le lien est signé (délivré après
 * un paiement vérifié) et pas expiré. Le PDF est déchiffré à la volée.
 */
const { CFG, signatureValide, lireEbook, e, lienWhatsapp, page } = require('../lib/outils');

module.exports = async (req, res) => {
  const q = req.query || {};
  const id = String(q.id || '');

  if (!signatureValide(id, q.exp, q.t)) {
    return page(res, 403, 'Lien invalide ou expiré',
      "<h1>Ce lien n'est plus valide</h1><p>Retourne sur ta page de confirmation pour obtenir un nouveau lien, ou écris-nous sur WhatsApp avec ton numéro de commande.</p>"
      + (/^\d+$/.test(id) ? '<a class="btn" href="/merci?id=' + id + '">Obtenir un nouveau lien</a>' : '')
      + '<a class="btn vert" href="' + e(lienWhatsapp('Bonjour, mon lien de téléchargement ne marche pas.')) + '">Écrire sur WhatsApp</a>');
  }

  let pdf;
  try {
    pdf = lireEbook();
  } catch (err) {
    console.error('Lecture de l’ebook impossible :', err.message);
    return page(res, 500, 'Fichier momentanément indisponible',
      "<h1>Petit souci de notre côté</h1><p>Ton paiement est bien enregistré. Écris-nous sur WhatsApp avec ton numéro de commande (" + e(id) + ") et on t'envoie l'ebook tout de suite.</p>"
      + '<a class="btn vert" href="' + e(lienWhatsapp('Bonjour, commande ' + id + " : je n'arrive pas à télécharger l'ebook.")) + '">Écrire sur WhatsApp</a>');
  }

  console.log('Téléchargement', id);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="' + CFG.nomFichier + '"');
  res.setHeader('Content-Length', pdf.length);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.end(pdf);
};
