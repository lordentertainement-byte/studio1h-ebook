# Studio 1H — page de vente de l'ebook

Page de vente de l'ebook **« Ton Site Pro en 1 Heure avec l'IA »** de Samuel Souza, avec paiement FedaPay (Mobile Money et carte), hébergée sur Vercel.

## Comment ça marche

1. `public/index.html` : la page de vente (démo interactive, simulateur, formulaire de commande).
2. `api/payer.js` : crée la transaction FedaPay et envoie le client vers la page de paiement sécurisée.
3. `api/merci.js` : FedaPay renvoie le client ici ; le statut est **revérifié auprès de l'API FedaPay** (le statut écrit dans l'adresse est ignoré). Si le paiement est approuvé, un lien de téléchargement signé est affiché.
4. `api/telecharger.js` : vérifie la signature et la date d'expiration du lien (7 jours), déchiffre l'ebook et l'envoie.
5. `api/webhook.js` : notification FedaPay. À chaque `transaction.approved`, la transaction est revérifiée auprès de FedaPay, puis l'ebook est envoyé par email (PDF joint + lien) depuis le compte Gmail, même si le client a fermé son navigateur.

L'ebook est stocké **chiffré** dans `private/ebook.pdf.enc` (AES-256-GCM). Le dépôt peut rester public : sans la clé `EBOOK_KEY`, le fichier est illisible.

## Variables d'environnement (Vercel › Settings › Environment Variables)

| Variable | Rôle | Obligatoire |
| --- | --- | --- |
| `FEDAPAY_SECRET_KEY` | Clé secrète FedaPay (`sk_live_…`), pour créer et vérifier les paiements | Oui |
| `FEDAPAY_ENV` | `live` (vraies ventes) ou `sandbox` (tests) | Oui |
| `FEDAPAY_PUBLIC_KEY` | Clé publique FedaPay (`pk_live_…`), conservée pour référence | Non |
| `EBOOK_KEY` | Clé de déchiffrement de l'ebook | Oui |
| `SIGNING_SECRET` | Secret de signature des liens de téléchargement | Oui |
| `PRIX` | Prix facturé en FCFA (défaut 2900) | Non |
| `CONTACT_EMAIL` | Adresse de contact affichée (1haveciabook@gmail.com) | Non |
| `GMAIL_USER` | Compte Gmail qui envoie l'ebook | Pour l'envoi par email |
| `GMAIL_APP_PASSWORD` | Mot de passe d'application Google (16 caractères) | Pour l'envoi par email |
| `WEBHOOK_TOKEN` | Jeton secret à mettre dans l'adresse du webhook FedaPay | Pour l'envoi par email |
| `META_PIXEL_ID`, `TIKTOK_PIXEL_ID` | Pixels publicitaires (événement Achat) | Non |

Après toute modification d'une variable, il faut **redéployer** (Vercel › Deployments › Redeploy).

Le prix, l'email de contact, la date de fin de promo et les pixels **affichés sur la page** se règlent dans le bloc `REGLAGES` en bas de `public/index.html`.

## Remplacer l'ebook

`EBOOK_KEY` est enregistrée en mode « sensible » sur Vercel : elle n'est plus lisible. Pour changer d'ebook, génère une **nouvelle** clé (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`), chiffre le nouveau PDF avec elle, remplace `EBOOK_KEY` sur Vercel, puis pousse le fichier.

```bash
EBOOK_KEY=<nouvelle clé> node -e "
const c=require('crypto'),fs=require('fs');const k=Buffer.from(process.env.EBOOK_KEY,'base64'),iv=c.randomBytes(12);
const x=c.createCipheriv('aes-256-gcm',k,iv);const e=Buffer.concat([x.update(fs.readFileSync('ebook.pdf')),x.final()]);
fs.writeFileSync('private/ebook.pdf.enc',Buffer.concat([iv,x.getAuthTag(),e]));"
```

## Tests

```bash
EBOOK_KEY=... SIGNING_SECRET=... npm test
```

Le test simule FedaPay et vérifie tout le parcours : formulaire, redirection, refus d'un faux statut, lien signé, déchiffrement du PDF, lien falsifié ou expiré.

## Client « j'ai payé mais je n'ai rien reçu »

Vérifie la transaction dans le tableau de bord FedaPay, puis envoie-lui `https://<ton-domaine>/merci?id=NUMERO` : la page revérifie le paiement et donne un nouveau lien.

## Envoi automatique de l'ebook par email

1. Sur le compte Google 1haveciabook@gmail.com : active la **validation en deux étapes**, puis crée un **mot de passe d'application** (Compte Google › Sécurité › Mots de passe des applications), nommé « Studio 1H ».
2. Dans Vercel, ajoute `GMAIL_APP_PASSWORD` (type *Sensitive*, cibles Production et Preview) avec ce mot de passe, puis redéploie.
3. Dans FedaPay › Webhooks, crée un webhook vers `https://studio1h-ebook.vercel.app/api/webhook?cle=<WEBHOOK_TOKEN>` pour l'événement `transaction.approved`.

Gmail limite l'envoi à environ 500 emails par jour sur un compte gratuit.
