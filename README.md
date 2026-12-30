# PersonalLocker

Petite web app (PWA) pour centraliser en famille les informations de comptes bancaires. Les données restent sur le téléphone : aucun serveur, aucun compte, aucune synchronisation. Ce dépôt ne contient que le code.

## Fonctionnalités

- Fiche par compte : banque, titulaire, type, numéro, IBAN, BIC, adresse, contact, note libre, montant
- Liste de types de compte, avec ajout libre ; les crédits et prêts sont exclus du total
- Section **prêts en cours** : intitulé, banque, emprunteur, contrat, dates, taux, assurance, montants
- Parents : **argent disponible / bloqué** et **projection** des liquidités par année (curseur), montants bruts avant imposition à la sortie
- Mode **parent** : saisie, modification, total des montants
- Mode **enfant** : lecture seule, **sans les montants** (ils sont retirés du fichier à l'export)
- Partage par fichier chiffré (AirDrop)
- Fonctionne hors ligne

## Installation sur iPhone

1. Ouvrir l'adresse GitHub Pages du dépôt dans Safari.
2. *Partager > Sur l'écran d'accueil*.
3. Ouvrir l'app **depuis l'icône**, puis créer le coffre ou importer un fichier.

## Partage des données

| Depuis | Vers | Action | Effet à l'import |
|---|---|---|---|
| Parent | Parent | Exporter pour l'autre parent | Fusion : la fiche modifiée en dernier l'emporte |
| Parent | Enfant | Exporter pour les enfants | Les données de l'enfant sont remplacées |

Sur un téléphone qui n'a pas encore de coffre, le mot de passe du fichier importé devient celui du coffre.

## Sécurité

- Chiffrement AES-256-GCM, clé dérivée par PBKDF2-SHA-256 (600 000 itérations)
- Mot de passe : 20 caractères minimum, avec majuscule, minuscule, chiffre et caractère spécial
- Verrouillage au retour dans l'app après plus de 60 secondes en arrière-plan
- Politique de sécurité de contenu (CSP) restrictive, aucune dépendance externe

## Précautions

- **Ne jamais saisir** de mot de passe bancaire, code secret ou numéro de carte.
- Un mot de passe oublié est **irrécupérable**.
- Supprimer l'icône peut effacer les données : conserver un export parent en lieu sûr.
- Protéger le compte GitHub par MFA ou passkey : qui modifie le code peut voler les données.
- Projet personnel, **sans audit de sécurité** indépendant.

## Mise à jour

Après une modification du code, incrémenter la version du cache dans `sw.js` (`coffre-v7` → `coffre-v8`), sinon les téléphones gardent l'ancienne version. Fermer puis rouvrir l'app deux fois.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Page et CSP |
| `app.js` | Logique, chiffrement, import/export |
| `style.css` | Mise en forme |
| `sw.js` | Fonctionnement hors ligne |
| `manifest.json`, `icon.png` | Installation sur l'écran d'accueil |
