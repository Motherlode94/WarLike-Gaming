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

## WarLike Retro Gaming (RETRO.03a, 0.7.0)

L'espace local `/retro/` exécute les premiers programmes NES, Game Boy / Color et SNES expérimentale localement, sans serveur ni dépendance réseau. Le registre expose les systèmes prévus et leur disponibilité réelle. Le contrat d'adaptateur permet de démarrer, mettre en pause, reprendre, avancer d'une image, arrêter et libérer un runtime. Un diagnostic Canvas 2D original valide ce cycle. Aucune ROM commerciale ni compatibilité avec un jeu commercial n'est certifiée. Les systèmes non installés ne peuvent pas démarrer.

L'importation lit au maximum 64 octets d'en-tête (fichier de 1 Gio maximum) et conserve le fichier seulement dans la session locale, sans réseau ni stockage permanent. NES et N64 ont des signatures reconnues ; pour les autres familles l'extension n'est qu'un indice, pas une validation. Les fichiers inconnus, archives et contradictions détectées sont refusés. RETRO.02–03 chargent les octets d'une ROM NES, Game Boy ou Super Nintendo uniquement dans un Web Worker dédié, après validation supplémentaire.

### RETRO.02a–b — NES / Famicom

JSNES 2.0.0, moteur JavaScript Apache-2.0 auto-hébergé, sources amont inchangées sous `public/retro/vendor/jsnes/` (licence, auteurs et manifeste SHA-256). Aucun CDN, WASM, BIOS ou jeu téléchargé. Le Worker reçoit une ROM locale avec un fichier iNES 1.0 strict, NTSC, sans trainer, 4 Mio maximum et longueur exacte. Les configurations validées par des tests de commutation de banques et de démarrage d'une ROM synthétique sont les suivantes :

| Mapper | PRG | CHR |
| --- | --- | --- |
| 0 NROM | 16/32 Kio | RAM ou 8 Kio |
| 1 MMC1 | 16–256 Kio | RAM ou 8–128 Kio |
| 2 UxROM | 32–256 Kio | RAM |
| 3 CNROM | 16/32 Kio | 8–32 Kio |
| 4 MMC3 | 32–512 Kio | 8–256 Kio |
| 7 AxROM | 32–256 Kio | RAM |

Les tailles non fixes sont des puissances de deux. Les autres mappers, variantes non couvertes, fichiers PAL, NES 2.0 et extensions non certifiées ne sont pas pris en charge. Ces tests ciblés ne certifient pas tous les modes de chaque mapper (notamment IRQ, timings ou RAM batterie), ni la compatibilité des jeux commerciaux.

Image native 256 × 240, cadence cible 60 images/s selon l'appareil, clavier (flèches, X, Z, Entrée, Maj droite), pause, reprise, pas d'une image, arrêt. Le focus de l'écran capture uniquement les touches affectées ; perte de focus libère les boutons. Un seul calcul d'image à la fois, délai de 2 s imposé par commande, terminaison du Worker en cas d'erreur ou d'arrêt. L'APU du moteur produit des échantillons stéréo PCM à 48 kHz transférés avec chaque image. Web Audio les lit avec une file bornée (12 sources, avance nominale maximale 180 ms hors bloc courant), gain fixe 0,45, coupure du son, et nettoyage lors de la pause ou de l'arrêt. L'étape image par image reste silencieuse ; si Web Audio n'est pas disponible ou est bloqué, la vidéo continue. Le son réel sur les haut-parleurs et le mixage en conditions de navigateur ne sont pas certifiés. Les sauvegardes (dont RAM batterie persistante) et les manettes ne sont pas implémentées.

Certification locale : le test Node worker_threads exécute la source JSNES dans le protocole Worker de production, avec une ROM 6502 originale synthétique générée uniquement dans les tests. Les tests vérifient les images, le changement de palette par la touche A, la commutation de banques, le démarrage des six mappers, la génération PCM par une ROM de tonalité originale, la file Web Audio simulée, les opérations et la libération ; ils ne valident pas Chromium ni une ROM commerciale. La CSP n'a pas été modifiée. Note : aucune certification visuelle navigateur dans cet environnement (Chromium indisponible).

### RETRO.02c–d — Game Boy / Game Boy Color

Moteur GameBoy-Online de Grant Galitz (MIT), épinglé à la révision `47f9f638a8a9445aaa75050f634e437baa34aae0`. Le port Worker modifie uniquement le cœur amont : export ES module, paramètres privés, neutralisation de l'ancienne interface DOM et du pont audio, mise à zéro de la HRAM au démarrage (aucune donnée graphique issue d'un démarrage de console). Les tableaux BIOS restent vides et leur chargement est désactivé. Attribution, empreintes et liste des modifications dans `public/retro/vendor/gameboy-online/manifest.json`. Aucun BIOS, jeu, logo, téléchargement ou serveur de ROM fourni.

Modes GB monochrome et GBC par l'en-tête (0x80/0xC0 pour GBC), contrôle de somme d'en-tête et taille exacte, 32 Kio à 8 Mio selon la carte :

| Cartouche | Types hexadécimaux | ROM | RAM volatile |
| --- | --- | --- | --- |
| ROM seule | 00 | 32 Kio | aucune |
| MBC1 | 01–03 | 32–512 Kio | 0/8/32 Kio |
| MBC2 | 05–06 | 32–256 Kio | 512 cellules de 4 bits |
| MBC3 sans RTC | 11–13 | 32 Kio–2 Mio | 0/8/32 Kio |
| MBC5 sans rumble | 19–1B | 32 Kio–8 Mio | 0/8/32/64/128 Kio |

La RAM respecte la taille déclarée et le verrou d'accès ; aucune RAM externe fictive n'est créée pour les cartouches sans RAM. MBC2 utilise le bit d'adresse A8 et les miroirs de RAM nibble ; MBC3 exclut les types avec RTC ; MBC5 utilise les neuf bits de sélection ROM y compris la banque zéro. Les registres et limites sont testés sur des ROM synthétiques. Aucun stockage persistant : la RAM batterie est perdue à l'arrêt. RTC, rumble, SGB, autres MBC et liaison série restent hors périmètre. Référence technique : [Pan Docs MBC2](https://gbdev.io/pandocs/MBC2.html).

Image 160 × 144, une itération de 70 224 cycles à 4 194 304 Hz (~59,73 Hz), mêmes touches que NES, pause, pas d'une image (une itération locale), reprise, arrêt et timeout. Le rendu peut rester identique quand la ROM ne modifie pas l'écran ou éteint le LCD. Le transport Worker de RETRO.02b est mutualisé sans relâcher la CSP ou changer le moteur NES. RETRO.02d raccorde l'APU amont au transport PCM stéréo : cadence native arrondie 44 151 Hz, maximum 4096 flottants par itération, suppression de la composante continue par filtre numérique (non calibré sur l'amplificateur physique). La même file Web Audio bornée que NES lit les blocs au taux natif, avec coupure, pause silencieuse, reprise et nettoyage. Le pont audio historique reste désactivé.

Certification Node : programmes originaux sans données graphiques fournies, modes GB/GBC, palette qui change par entrée clavier, MBC1/2/3/5 (commutation ROM/RAM, registre 9 bits et RAM 128 Kio), PCM GB/GBC d'une ROM de tonalité originale, lecture simulée, nettoyage Worker et régression NES. Les tests ne certifient pas les jeux commerciaux, la précision exhaustive du matériel, ni Chromium. Le site conserve l'isolement du Game Design privé et n'engage aucun coût supplémentaire.

### RETRO.03a — Super Nintendo (expérimental)

Port JavaScript de SnesJs (angelo_wf, MIT, [source](https://github.com/angelo-wf/SnesJs)), épinglé à l'arbre Git `b904fdb63be15dc0470b69091622ba5b1bde7275`. Les sources CPU 65C816, PPU, cartouche et système sont assemblées dans un module local (licence, empreintes des blobs et SHA-256 dans `public/retro/vendor/snesjs/manifest.json`). **L'APU/SPC/DSP et tout firmware IPL sont exclus : une ROM qui accède aux registres audio échoue explicitement, plutôt que de simuler un périphérique absent.** Pas de jeu ou BIOS fourni, de CDN, WASM, stockage permanent ni de changement CSP.

Validation : LoROM lente (0x20), ROM seule sans SRAM ou coprocesseur, NTSC Japon/Amérique du Nord, taille puissance de deux de 32 Kio à 4 Mio exactement déclarée, sommes de contrôle et vecteur de reset valides. En-têtes copieur, HiROM, FastROM, PAL, SRAM et puces spéciales refusés. Cette validation ne garantit pas la compatibilité des jeux : le moteur amont est ancien et incomplet, et la précision du matériel n'est pas certifiée.

Sortie PPU 512 × 480 (lignes doublées par le moteur), cible 60 images/s selon l'appareil. Clavier pour les 12 boutons du premier port, cycle de session Worker commun aux autres moteurs : pause/reprise, pas d'une image, arrêt et timeout. Pas de son ni de manette physique. Le programme original de test 65C816 initialise CGRAM, lit le bouton B et change la couleur visible ; tests de format, banque ROM, Worker réel, rejet APU, nettoyage et régressions. Aucun jeu commercial testé ; ni performances temps réel ni rendu Chromium certifiés.

### Certification navigateur reproductible (facultative)

`npm run test:browser` sert uniquement le site compilé sur loopback avec ses véritables en-têtes ; utilise des ROM synthétiques originales et vérifie démarrage NES/GB/GBC/SNES, commandes, dimensions, contrôle du son, mobile, violations CSP et absence de requêtes externes. Le script ne télécharge rien ni ne déploie rien. Installer Playwright (outil de test uniquement) et Chromium sur une machine autorisée à télécharger ces outils : par exemple `npm install --no-save --package-lock=false playwright@1.62.1`, puis `npx playwright install chromium`. On peut également préciser un Chromium déjà installé avec `CHROMIUM_PATH`. Exécuter `npm run build` puis `npm run test:browser`. Ne pas ajouter ces outils au site public. Le navigateur exécutable est absent dans l'environnement de travail : le test de fumée est préparé, pas certifié. La sortie audio physique demande une écoute manuelle sur un appareil.

Suite : RETRO.03b (APU SNES sans firmware propriétaire, autres modes de cartouche), puis Mega Drive, sauvegardes et outils d'étude par lots séparés. RETRO.03 et suivants : intégrer les autres moteurs ouverts avec les mêmes garanties, par étapes. Le stockage de sauvegardes, les manettes, l'intégration WarLike PC et les outils d'analyse LAB restent à faire. Aucune modification du Worker privé, de la CSP, des déploiements ou de la facturation.
