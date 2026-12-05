'use strict';
/*
 * Test de bout en bout sans réseau : un faux serveur FedaPay + les 3 fonctions.
 * Lancer avec : EBOOK_KEY=... SIGNING_SECRET=... node scripts/test-local.js
 */
const http = require('http');
const assert = require('assert');

let statutFaux = 'approved';
const faux = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'POST' && req.url === '/v1/transactions') return res.end(JSON.stringify({ 'v1/transaction': { id: 4242, status: 'pending', amount: 2900 } }));
  if (req.method === 'POST' && req.url === '/v1/transactions/4242/token') return res.end(JSON.stringify({ token: 'tok', url: 'https://checkout.fedapay.test/tok' }));
  if (req.method === 'GET' && req.url === '/v1/transactions/4242') return res.end(JSON.stringify({ 'v1/transaction': { id: 4242, status: statutFaux, amount: 2900, customer_id: 77 } }));
  if (req.method === 'GET' && req.url === '/v1/customers/77') return res.end(JSON.stringify({ 'v1/customer': { id: 77, firstname: 'Awa', email: 'awa@test.com' } }));
  res.statusCode = 404; res.end('{}');
});

function appeler(handler, { method = 'GET', query = {}, body } = {}) {
  return new Promise((resolve) => {
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b; resolve(this); } };
    handler({ method, query, body, headers: { host: 'studio1h-ebook.vercel.app' } }, res);
  });
}

faux.listen(0, async () => {
  process.env.FEDAPAY_API_BASE = 'http://127.0.0.1:' + faux.address().port + '/v1';
  process.env.FEDAPAY_SECRET_KEY = 'sk_test_faux';
  process.env.GMAIL_USER = 'studio1h@test.com';
  process.env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';
  process.env.WEBHOOK_TOKEN = 'jeton-de-test-123';
  const envoyes = [];
  require('../lib/email').definirTransporteurTest({ sendMail: async (m) => { envoyes.push(m); return { messageId: 'id-' + envoyes.length }; } });
  const webhook = require('../api/webhook');
  const payer = require('../api/payer');
  const merci = require('../api/merci');
  const telecharger = require('../api/telecharger');

  let r = await appeler(payer, { method: 'POST', body: { prenom: 'Awa', nom: 'K', email: 'pas-un-email' } });
  assert.strictEqual(r.statusCode, 400); console.log('✓ formulaire invalide refusé');

  r = await appeler(payer, { method: 'POST', body: { prenom: 'Awa', nom: 'K', email: 'awa@test.com' } });
  assert.strictEqual(r.statusCode, 303); assert.strictEqual(r.headers.location, 'https://checkout.fedapay.test/tok'); console.log('✓ redirection vers FedaPay');

  statutFaux = 'pending';
  r = await appeler(merci, { query: { id: '4242', status: 'approved' } });
  assert.ok(r.body.includes('en cours de validation')); console.log("✓ un faux « status=approved » dans l'adresse est ignoré");

  statutFaux = 'approved';
  r = await appeler(merci, { query: { id: '4242' } });
  const lien = r.body.match(/href="(\/telecharger\?[^"]+)"/)[1].replace(/&amp;/g, '&');
  console.log('✓ paiement approuvé, lien signé :', lien.slice(0, 60) + '…');

  const q = Object.fromEntries(new URLSearchParams(lien.split('?')[1]));
  r = await appeler(telecharger, { query: q });
  assert.strictEqual(r.headers['content-type'], 'application/pdf');
  assert.ok(r.body.subarray(0, 5).toString() === '%PDF-'); console.log('✓ PDF déchiffré et envoyé (' + r.body.length + ' octets)');

  r = await appeler(telecharger, { query: { ...q, t: 'a'.repeat(64) } });
  assert.strictEqual(r.statusCode, 403); console.log('✓ lien falsifié refusé');

  r = await appeler(telecharger, { query: { ...q, exp: '1000' } });
  assert.strictEqual(r.statusCode, 403); console.log('✓ lien expiré refusé');

  statutFaux = 'declined';
  r = await appeler(merci, { query: { id: '4242' } });
  assert.ok(r.body.includes("n'a pas abouti")); console.log('✓ paiement refusé bien signalé');

  // ---- Webhook : envoi automatique par email ----
  r = await appeler(webhook, { method: 'POST', query: { cle: 'mauvais-jeton-12' }, body: { name: 'transaction.approved', entity: { id: 4242 } } });
  assert.strictEqual(r.statusCode, 401); assert.strictEqual(envoyes.length, 0); console.log('✓ webhook sans le bon jeton refusé');

  statutFaux = 'pending';
  r = await appeler(webhook, { method: 'POST', query: { cle: 'jeton-de-test-123' }, body: { name: 'transaction.approved', entity: { id: 4242 } } });
  assert.strictEqual(envoyes.length, 0); console.log("✓ webhook « approuvé » mais transaction non payée chez FedaPay : aucun envoi");

  statutFaux = 'approved';
  r = await appeler(webhook, { method: 'POST', query: { cle: 'jeton-de-test-123' }, body: { name: 'transaction.approved', entity: { id: 4242 } } });
  assert.strictEqual(r.statusCode, 200); assert.strictEqual(envoyes.length, 1);
  const m = envoyes[0];
  assert.strictEqual(m.to, 'awa@test.com'); assert.strictEqual(m.replyTo, '1haveciabook@gmail.com');
  assert.ok(m.attachments[0].content.subarray(0, 5).toString() === '%PDF-');
  assert.ok(m.html.includes('https://studio1h-ebook.vercel.app/telecharger?id=4242'));
  console.log('✓ ebook envoyé par email à', m.to, '(PDF joint, ' + m.attachments[0].content.length + ' octets, réponse vers', m.replyTo + ')');

  r = await appeler(webhook, { method: 'POST', query: { cle: 'jeton-de-test-123' }, body: { name: 'transaction.created', entity: { id: 4242 } } });
  assert.strictEqual(envoyes.length, 1); console.log('✓ autres événements ignorés');

  r = await appeler(merci, { query: { id: '4242' } });
  assert.ok(r.body.includes('aussi l&#39;ebook par email') || r.body.includes("aussi l'ebook par email")); assert.ok(!/wa\.me/.test(r.body)); console.log('✓ page de confirmation : mention de l\'email, aucun lien WhatsApp');

  console.log('Tous les tests passent.');
  faux.close();
});
