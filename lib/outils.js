'use strict';
/*
 * Fonctions partagées : configuration, API FedaPay, liens signés, déchiffrement de l'ebook, pages HTML.
 * Toute la configuration sensible vient des variables d'environnement Vercel (jamais du code).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const CFG = {
  environnement: (process.env.FEDAPAY_ENV || 'live').trim(),
  cleSecrete: (process.env.FEDAPAY_SECRET_KEY || '').trim(),
  cleSignature: (process.env.SIGNING_SECRET || '').trim(),
  cleEbook: (process.env.EBOOK_KEY || '').trim(),
  prix: parseInt(process.env.PRIX || '2900', 10),            // prix de lancement (le plus bas)
  prixApres: parseInt(process.env.PRIX_APRES || '4900', 10),  // prix après la fin de la promo
  finPromo: new Date(process.env.FIN_PROMO || '2026-12-20T23:59:00+01:00'),
  description: process.env.DESCRIPTION || "Kit Business 1H - Crée des sites pro avec l'IA",
  contact: (process.env.CONTACT_EMAIL || 'ssourleader@gmail.com').trim(),
  metaPixel: (process.env.META_PIXEL_ID || '').replace(/[^0-9]/g, ''),
  tiktokPixel: (process.env.TIKTOK_PIXEL_ID || '').toUpperCase().replace(/[^A-Z0-9]/g, ''),
  nomFichier: 'Kit-Business-1H.pdf',
  dureeLienJours: 7,
};

/* Prix en vigueur maintenant : prix de lancement jusqu'à la fin de la promo, puis prix normal. */
const prixActuel = (maintenant = new Date()) => (maintenant < CFG.finPromo ? CFG.prix : CFG.prixApres);

const apiBase = () => process.env.FEDAPAY_API_BASE || (CFG.environnement === 'sandbox' ? 'https://sandbox-api.fedapay.com/v1' : 'https://api.fedapay.com/v1');

/* Appel à l'API FedaPay. Renvoie le JSON décodé, ou null en cas d'erreur. */
async function fedapay(methode, chemin, corps) {
  if (!CFG.cleSecrete) {
    console.error('FEDAPAY_SECRET_KEY manquante dans les variables Vercel');
    return null;
  }
  try {
    const rep = await fetch(apiBase() + chemin, {
      method: methode,
      headers: { Authorization: 'Bearer ' + CFG.cleSecrete, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: corps ? JSON.stringify(corps) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    const texte = await rep.text();
    if (!rep.ok) {
      console.error('FedaPay', methode, chemin, '->', rep.status, texte.slice(0, 400));
      return null;
    }
    return JSON.parse(texte);
  } catch (e) {
    console.error('FedaPay erreur réseau', methode, chemin, e.message);
    return null;
  }
}

/* L'API renvoie la transaction sous la clé "v1/transaction". */
function transaction(donnees) {
  if (!donnees || typeof donnees !== 'object') return null;
  if (donnees['v1/transaction']) return donnees['v1/transaction'];
  if (donnees.transaction) return donnees.transaction;
  return donnees.id ? donnees : null;
}

/* Lien de téléchargement signé et daté (pas de base de données nécessaire). */
function signer(id, expiration) {
  return crypto.createHmac('sha256', CFG.cleSignature).update('ebook.' + id + '.' + expiration).digest('hex');
}
function lienTelechargement(id) {
  const exp = Math.floor(Date.now() / 1000) + CFG.dureeLienJours * 86400;
  return '/telecharger?id=' + id + '&exp=' + exp + '&t=' + signer(id, exp);
}
function signatureValide(id, exp, t) {
  if (!CFG.cleSignature || !/^\d+$/.test(String(id)) || !/^\d+$/.test(String(exp)) || !/^[a-f0-9]{64}$/.test(String(t))) return false;
  if (Number(exp) < Math.floor(Date.now() / 1000)) return false;
  const attendu = Buffer.from(signer(id, exp), 'hex');
  return crypto.timingSafeEqual(attendu, Buffer.from(String(t), 'hex'));
}

/* Le PDF est stocké chiffré (AES-256-GCM) : le dépôt GitHub public ne contient rien de lisible. */
function lireEbook() {
  const brut = fs.readFileSync(path.join(process.cwd(), 'private', 'ebook.pdf.enc'));
  const cle = Buffer.from(CFG.cleEbook, 'base64');
  const iv = brut.subarray(0, 12);
  const tag = brut.subarray(12, 28);
  const dechiffreur = crypto.createDecipheriv('aes-256-gcm', cle, iv);
  dechiffreur.setAuthTag(tag);
  return Buffer.concat([dechiffreur.update(brut.subarray(28)), dechiffreur.final()]);
}

const e = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Lien « écrire un email » vers l'adresse de contact, sujet pré-rempli. */
function lienContact(sujet) {
  return 'mailto:' + CFG.contact + '?subject=' + encodeURIComponent(sujet);
}

/* Scripts des pixels pour l'événement d'achat (dédupliqué par identifiant de commande). */
function pixelsAchat(montant, id) {
  let html = '';
  const v = Number(montant) || 0;
  if (CFG.metaPixel) {
    html += "<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');"
      + "fbq('init','" + CFG.metaPixel + "');fbq('track','PageView');fbq('track','Purchase',{value:" + v + ",currency:'XOF'},{eventID:'achat-" + Number(id) + "'});</script>";
  }
  if (CFG.tiktokPixel) {
    html += "<script>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie'];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e){var n='https://analytics.tiktok.com/i18n/pixel/events.js';ttq._i=ttq._i||{};ttq._i[e]=[];ttq._u=n;var o=d.createElement('script');o.type='text/javascript';o.async=!0;o.src=n+'?sdkid='+e+'&lib='+t;var a=d.getElementsByTagName('script')[0];a.parentNode.insertBefore(o,a)};ttq.load('" + CFG.tiktokPixel + "');ttq.page()}(window,document,'ttq');"
      + "ttq.track('CompletePayment',{value:" + v + ",currency:'XOF',event_id:'achat-" + Number(id) + "'});</script>";
  }
  return html;
}

/* Page simple aux couleurs de Studio 1H. */
function page(res, statut, titre, contenu, teteExtra = '') {
  res.statusCode = statut;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">'
    + '<title>' + e(titre) + ' | Studio 1H</title><link rel="icon" href="/favicon.svg" type="image/svg+xml">'
    + '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700&family=Inter:wght@400;600&display=swap" rel="stylesheet">'
    + '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0E1A3A;font-family:Inter,sans-serif;color:#0E1A3A;padding:24px;box-sizing:border-box}'
    + '.carte{background:#fff;border-radius:24px;max-width:520px;width:100%;padding:40px 32px;text-align:center;box-sizing:border-box}'
    + '.logo{display:inline-flex;align-items:center;gap:10px;font-family:"Space Grotesk",sans-serif;font-weight:700;font-size:20px;margin-bottom:24px}.logo b{background:#FFB423;border-radius:10px;padding:6px 8px}'
    + 'h1{font-family:"Space Grotesk",sans-serif;font-size:30px;line-height:1.15;margin:0 0 12px}p{font-size:16px;line-height:1.6;color:#3B4563;margin:0 0 20px}'
    + '.btn{display:block;background:#FFB423;color:#0E1A3A;font-weight:700;font-size:18px;text-decoration:none;padding:18px;border-radius:999px;margin:12px 0}.btn:hover{background:#FFC555}'
    + '.btn.second{background:#F6F4EF;color:#0E1A3A}.btn.second:hover{background:#ECE8DF}.petit{font-size:13px;color:#6B7390}.petit a{color:#0E1A3A}</style>'
    + teteExtra + '</head><body><main class="carte"><div class="logo"><b>1H</b> Studio 1H</div>' + contenu + '</main></body></html>');
}

module.exports = { prixActuel, CFG, fedapay, transaction, lienTelechargement, signatureValide, lireEbook, e, lienContact, pixelsAchat, page };
