# WarLike Gaming

WG.01 — Fondation du site officiel du studio. Site statique en français, sans dépendance d'exécution ni comptes fictifs.

## Développement
Node.js 22 ou supérieur. Exécuter `npm test` puis `npm run build`. Pour prévisualiser : `python -m http.server 8080 --directory dist`.

## Cloudflare Pages
Connecter le dépôt à un projet Pages nommé warlike-gaming (nom sous réserve de disponibilité). Branche de production : main. Commande de build : npm run build. Répertoire de sortie : dist. Aucun secret ni binding requis pour WG.01. Le fichier public/_headers est copié dans dist. Le déploiement n'est pas effectué par cette PR.

## Périmètre
Accueil, présentation du studio, navigation interne, responsive, page 404, en-têtes HTTP et CI. Le catalogue officiel (WG.02), les fiches jeux (WG.03), les comptes, le commerce et les services réseau ne sont pas encore implémentés. Aucun jeu n'est annoncé comme disponible.

## WG.02 — Catalogue
Les projets sont définis dans data/games.json. Le build génère dist/games/index.html avec validation des métadonnées et échappement HTML. Recherche et filtre de genre fonctionnent localement, sans compte. Les quatre projets sont présentés comme en développement ; visuels provisoires et aucune distribution active. Fiches individuelles prévues en WG.03.
