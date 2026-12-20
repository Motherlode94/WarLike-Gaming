# WarLike Gaming — deux espaces distincts

## Gaming Public
Site statique, catalogue public et fiches individuelles générées à partir de `data/games.json`. Node.js 22+, `npm test` puis `npm run build`. Pages : branche main, commande npm run build, sortie dist. Aucun téléchargement, achat ou lancement n'est annoncé tant qu'une vraie version n'existe pas. Six projets : deux concepts signalés comme tels, quatre projets historiques dont deux renommés avec URL stable. Les titres sont des noms de travail.

## Game Design privé (GD.01)
Le dossier `design/` est un Worker indépendant, **jamais copié dans dist**. Il héberge les fiches modifiables des projets Engine, recherche, filtres, statuts, import/export JSON et CRUD persistant. Les fiches initiales peuvent être chargées une seule fois depuis les liaisons privées DESIGN_SEED_1 à DESIGN_SEED_12, sans écrasement des titres déjà présents. Les sept sections couvrent notamment les commandes, les comportements attendus, les contrats de scripts et les scénarios de validation. Les données réelles sont importées ou créées après authentification ; ne jamais commiter les fiches privées dans ce dépôt public. L'import ajoute de nouvelles fiches, il ne remplace pas celles qui existent. Aucune publication automatique vers Gaming Public.

### Authentification et déploiement
Utiliser exclusivement le compte administrateur WarLike Server existant (rôle owner). URL privée prévue : https://warlike-server.pages.dev/game-design/ . Le Server valide sa session native et le rôle sur chaque requête, puis transmet la requête via une liaison de service interne. Aucun mot de passe propre à Game Design, aucun token transmis au navigateur.

Le compte D1 a atteint son quota : cette version utilise une Durable Object SQLite par espace de conception interne. Déployer un Worker neuf `warlike-game-design` via l'API Workers (ou l'outil Cloudflare cf). Point d'entrée `design/worker.mjs`, modules `domain.mjs` et `ui.mjs` dans le même répertoire virtuel. Liaison Durable Object `DESIGN_DB` vers classe `DesignCatalog` du même Worker, migration initiale `new_tag: v1`, `new_sqlite_classes: ["DesignCatalog"]`. Ne pas réappliquer cette migration lors des mises à jour. Désactiver workers.dev et les URLs de preview. Le handler HTTP par défaut répond 404 ; seule la classe nommée `GameDesignGateway` est utilisable par une liaison de service authentifiée.

Le Worker Server doit avoir une liaison `GAME_DESIGN` vers `warlike-game-design`, entrypoint `GameDesignGateway`. Le proxy Server conserve l'origine canonique, supprime le préfixe /game-design des chemins transmis, ne transmet ni cookie ni Authorization, et applique ses contrôles natifs. L'interface et les requêtes navigateur utilisent le préfixe /game-design. Pas de modification des bases D1 existantes. Contrôles d'origine sur les écritures, pas de CORS, révisions pour prévenir l'écrasement concurrent, aucun cache privé. Sauvegarder via export JSON.

### Suite
GD.02 : import contrôlé des métadonnées Engine, historique des révisions et restauration. GD.03 : bibliothèque de mécaniques et références d'assets. WG.04 : publication explicite d'une fiche publique approuvée. WG.05 : distribution réelle des builds.

Tests Node : validation des fiches, import, isolation des données publiques. Le déploiement et les tests d'intégration sur un véritable Durable Object restent à effectuer.

Les règles du dépôt sont dans `AGENTS.md`.

## WarLike Retro Gaming (RETRO.02a, 0.3.0)

L'espace local `/retro/` exécute les premiers programmes NES localement, sans serveur ni dépendance réseau. Le registre expose les systèmes prévus et leur disponibilité réelle. Le contrat d'adaptateur permet de démarrer, mettre en pause, reprendre, avancer d'une image, arrêter et libérer un runtime. Un diagnostic Canvas 2D original valide ce cycle. Aucune ROM commerciale ni compatibilité avec un jeu commercial n'est certifiée. Les systèmes non installés ne peuvent pas démarrer.

L'importation lit au maximum 64 octets d'en-tête (fichier de 1 Gio maximum) et conserve le fichier seulement dans la session locale, sans réseau ni stockage permanent. NES et N64 ont des signatures reconnues ; pour les autres familles l'extension n'est qu'un indice, pas une validation. Les fichiers inconnus, archives et contradictions détectées sont refusés. RETRO.02a charge les octets d'une ROM NES uniquement dans un Web Worker dédié, après validation supplémentaire.

### RETRO.02a — NES / Famicom

JSNES 2.0.0, moteur JavaScript Apache-2.0 auto-hébergé, sources amont inchangées sous `public/retro/vendor/jsnes/` (licence, auteurs et manifeste SHA-256). Aucun CDN, WASM, BIOS ou jeu téléchargé. Le Worker reçoit une ROM locale avec un fichier iNES 1.0 strict, NTSC, NROM (mapper 0, PRG 16/32 Kio, CHR 0/8 Kio), sans trainer, 4 Mio maximum et longueur exacte. Les autres mappers, fichiers PAL, NES 2.0 et extensions non certifiées ne sont pas pris en charge dans ce lot.

Image native 256 × 240, cadence cible 60 images/s selon l'appareil, clavier (flèches, X, Z, Entrée, Maj droite), pause, reprise, pas d'une image, arrêt. Le focus de l'écran capture uniquement les touches affectées ; perte de focus libère les boutons. Un seul calcul d'image à la fois, délai de 2 s imposé par commande, terminaison du Worker en cas d'erreur ou d'arrêt. Le son est désactivé ; les sauvegardes et autres manettes ne sont pas implémentées.

Certification locale : le test Node worker_threads exécute la source JSNES dans le protocole Worker de production, avec une ROM 6502 originale synthétique générée uniquement dans les tests. Le test vérifie les images, le changement de palette par la touche A, les opérations et la libération ; il ne valide pas Chromium ni une ROM commerciale. La CSP n'a pas été modifiée. Note : aucune certification visuelle navigateur dans cet environnement (Chromium indisponible).

RETRO.02b : élargir le support NES (audio et mappers) et préparer les moteurs Game Boy / Color séparément. RETRO.03 et suivants : intégrer les autres moteurs ouverts avec les mêmes garanties, par étapes. Le stockage de sauvegardes, les manettes, l'intégration WarLike PC et les outils d'analyse LAB restent à faire. Aucune modification du Worker privé, de la CSP, des déploiements ou de la facturation.
