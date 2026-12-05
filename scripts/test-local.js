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

  r = await appeler(merci, { query: { id: '4242' } });
  assert.ok(r.body.includes('ssourleader@gmail.com')); assert.ok(!/wa\.me|1haveciabook/.test(r.body)); console.log('✓ page de confirmation : contact ssourleader@gmail.com, aucun lien WhatsApp');

  console.log('Tous les tests passent.');
  faux.close();
});
