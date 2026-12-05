'use strict';
/*
 * Envoi de l'ebook par email depuis le compte Gmail de Studio 1H.
 * Nécessite GMAIL_USER et GMAIL_APP_PASSWORD (mot de passe d'application Google,
 * à créer après avoir activé la validation en deux étapes du compte).
 */
const { CFG, e } = require('./outils');

let transporteurTest = null; // remplacé dans les tests, jamais en production
function definirTransporteurTest(t) { transporteurTest = t; }

function transporteur() {
  if (transporteurTest) return transporteurTest;
  const nodemailer = require('nodemailer');
  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: process.env.GMAIL_USER.trim(), pass: process.env.GMAIL_APP_PASSWORD.replace(/\s+/g, '') },
  });
}

function corpsHtml(prenom, id, lien) {
  return '<!doctype html><html lang="fr"><body style="margin:0;background:#F6F4EF;font-family:Arial,Helvetica,sans-serif;color:#0E1A3A">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden">'
    + '<tr><td style="background:#0E1A3A;padding:28px 32px"><span style="display:inline-block;background:#FFB423;color:#0E1A3A;font-weight:bold;font-size:18px;border-radius:10px;padding:6px 10px">1H</span>'
    + '<span style="color:#ffffff;font-weight:bold;font-size:20px;margin-left:10px">Studio <span style="color:#FFB423">1H</span></span></td></tr>'
    + '<tr><td style="padding:32px">'
    + '<h1 style="margin:0 0 12px;font-size:26px;line-height:1.2">Merci ' + e(prenom || '') + ', ton ebook est là !</h1>'
    + '<p style="font-size:16px;line-height:1.6;color:#3B4563;margin:0 0 20px">Tu trouveras <strong>« Ton Site Pro en 1 Heure avec l\'IA »</strong> en pièce jointe de cet email. Tu peux aussi le télécharger avec le bouton ci-dessous (lien valable 7 jours).</p>'
    + '<p style="margin:0 0 24px"><a href="' + e(lien) + '" style="display:inline-block;background:#FFB423;color:#0E1A3A;text-decoration:none;font-weight:bold;font-size:17px;padding:16px 28px;border-radius:999px">Télécharger mon ebook</a></p>'
    + '<p style="font-size:16px;line-height:1.6;color:#3B4563;margin:0 0 8px"><strong>Mon conseil :</strong> lis les chapitres 1 à 3 aujourd\'hui, puis bloque une heure cette semaine pour suivre le chapitre 4 avec un chronomètre.</p>'
    + '<p style="font-size:16px;line-height:1.6;color:#3B4563;margin:0 0 20px">Une question ? Réponds simplement à cet email.</p>'
    + '<p style="font-size:16px;margin:0">À très vite en ligne,<br><strong>Samuel Souza</strong>, Studio 1H</p>'
    + '</td></tr><tr><td style="padding:18px 32px;background:#F6F4EF;font-size:12px;color:#6B7390">Commande n° ' + Number(id) + ' · Paiement sécurisé par FedaPay</td></tr>'
    + '</table></td></tr></table></body></html>';
}

function corpsTexte(prenom, id, lien) {
  return 'Merci ' + (prenom || '') + ', ton ebook est là !\n\n'
    + "« Ton Site Pro en 1 Heure avec l'IA » est en pièce jointe de cet email.\n"
    + 'Tu peux aussi le télécharger ici (lien valable 7 jours) :\n' + lien + '\n\n'
    + 'Une question ? Réponds simplement à cet email.\n\nSamuel Souza, Studio 1H\nCommande n° ' + Number(id) + '\n';
}

/* Envoie l'ebook (PDF en pièce jointe + lien de secours). */
async function envoyerEbook({ destinataire, prenom, id, lienAbsolu, pdf }) {
  const info = await transporteur().sendMail({
    from: { name: 'Samuel Souza · Studio 1H', address: process.env.GMAIL_USER.trim() },
    replyTo: CFG.contact,
    to: destinataire,
    subject: "Ton ebook « Ton Site Pro en 1 Heure avec l'IA »",
    text: corpsTexte(prenom, id, lienAbsolu),
    html: corpsHtml(prenom, id, lienAbsolu),
    attachments: [{ filename: CFG.nomFichier, content: pdf, contentType: 'application/pdf' }],
  });
  return info && info.messageId;
}

module.exports = { envoyerEbook, definirTransporteurTest };
