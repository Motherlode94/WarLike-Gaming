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

## WarLike Retro Gaming (RETRO.SAVE.01, 0.10.0)

L'espace local `/retro/` exécute les premiers programmes NES, Game Boy / Color, SNES expérimentale et Mega Drive / Genesis localement, sans serveur ni dépendance réseau. Le registre expose les systèmes prévus et leur disponibilité réelle. Le contrat d'adaptateur permet de démarrer, mettre en pause, reprendre, avancer d'une image, arrêter et libérer un runtime. Un diagnostic Canvas 2D original valide ce cycle. Aucune ROM commerciale ni compatibilité avec un jeu commercial n'est certifiée. Les systèmes non installés ne peuvent pas démarrer.

L'importation lit au maximum 64 octets d'en-tête, ou 272 octets pour .md/.gen/.bin afin de détecter la signature Mega Drive (fichier de 1 Gio maximum) et conserve le fichier seulement dans la session locale, sans réseau ni stockage permanent. NES, N64 et Mega Drive ont des signatures reconnues ; pour les autres familles l'extension n'est qu'un indice, pas une validation. Les fichiers inconnus, archives et contradictions détectées sont refusés. RETRO.02–04 chargent les octets d'une ROM NES, Game Boy, Super Nintendo ou Mega Drive uniquement dans un Web Worker dédié, après validation supplémentaire.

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
| MBC3 avec RTC | 0F–10 | 32 Kio–2 Mio | 0/8/32 Kio |
| MBC5 sans rumble | 19–1B | 32 Kio–8 Mio | 0/8/32/64/128 Kio |

La RAM respecte la taille déclarée et le verrou d'accès ; aucune RAM externe fictive n'est créée pour les cartouches sans RAM. MBC2 utilise le bit d'adresse A8 et les miroirs de RAM nibble ; MBC3 gère les types avec et sans RTC (correctif 0.8.1) ; MBC5 utilise les neuf bits de sélection ROM y compris la banque zéro. Les registres et limites sont testés sur des ROM synthétiques. Les cartouches sans pile restent volatiles ; les variantes avec pile sont désormais couvertes par RETRO.SAVE.01. Le rumble, les fonctions spécifiques Super Game Boy (bordures, commandes et palettes SGB), les autres MBC et la liaison série restent hors périmètre. Référence technique : [Pan Docs MBC2](https://gbdev.io/pandocs/MBC2.html).

Image 160 × 144, une itération de 70 224 cycles à 4 194 304 Hz (~59,73 Hz), mêmes touches que NES, pause, pas d'une image (une itération locale), reprise, arrêt et timeout. Le rendu peut rester identique quand la ROM ne modifie pas l'écran ou éteint le LCD. Le transport Worker de RETRO.02b est mutualisé sans relâcher la CSP ou changer le moteur NES. RETRO.02d raccorde l'APU amont au transport PCM stéréo : cadence native arrondie 44 151 Hz, maximum 4096 flottants par itération, suppression de la composante continue par filtre numérique (non calibré sur l'amplificateur physique). La même file Web Audio bornée que NES lit les blocs au taux natif, avec coupure, pause silencieuse, reprise et nettoyage. Le pont audio historique reste désactivé.

Certification Node : programmes originaux sans données graphiques fournies, modes GB/GBC, palette qui change par entrée clavier, MBC1/2/3/5 (commutation ROM/RAM, registre 9 bits et RAM 128 Kio), PCM GB/GBC d'une ROM de tonalité originale, lecture simulée, nettoyage Worker et régression NES. Les tests ne certifient pas les jeux commerciaux, la précision exhaustive du matériel, ni Chromium. Le site conserve l'isolement du Game Design privé et n'engage aucun coût supplémentaire.

### Correctif GB RTC — 0.8.1

Prise en charge des cartouches MBC3 avec horloge (0F sans SRAM, 10 avec SRAM), sélection des registres 08–0C, accès protégé par le verrou RAM/RTC, verrouillage des valeurs par séquence 00→01, compteur 512 jours, arrêt/reprise et retenue de débordement. L'horloge de session utilise une source monotone et avance également pendant la pause ; elle démarre à zéro lorsqu’aucune sauvegarde n’est disponible. Les valeurs d'écriture hors plages usuelles sont bornées, et le comportement cycle-exact du quartz n'est pas certifié. Référence : [Pan Docs MBC3](https://gbdev.io/pandocs/MBC3.html). Les cartouches signalées « SGB Enhanced » (indicateur 03) ne sont plus refusées : elles démarrent en mode GB/CGB standard selon leur en-tête CGB, sans fonctionnalités SGB. Les diagnostics affichent désormais les codes de type, ROM et RAM. Depuis RETRO.SAVE.01, la SRAM et l’horloge des cartouches avec pile peuvent être restaurées à la session suivante. Les tests n'incluent que des programmes synthétiques originaux.

### RETRO.SAVE.01 — Sauvegardes Game Boy / Color locales

Types batterie pris en charge : MBC1 03, MBC2 06, MBC3 0F/10/13 et MBC5 1B. La mémoire SRAM (0 à 128 Kio selon la cartouche) et les registres de l’horloge RTC live sont conservés sans ROM, identifiés par le SHA-256 intégral de la ROM. La sauvegarde versionnée JSON suit le format `warlike-gb-save` v1 (type de cartouche, empreinte, taille SRAM, timestamp mural, RAM base64 canonique, état RTC). Les données non conformes ou associées à une ROM différente sont refusées avant le démarrage. La RTC tient compte du temps hors session, sans revenir en arrière si l’horloge système recule, et conserve halt/carry.

Le Worker renvoie une copie de la RAM toutes les 60 images (~1 s au rythme nominal), à la pause, à l’arrêt et lors d’une demande manuelle. Le navigateur stocke le JSON sous `warlike.retro.gb.save.v1:<sha256>` dans localStorage de l’origine. Aucun fichier ROM, compte, serveur ou synchronisation réseau n’est utilisé. Un Web Lock exclusif par ROM est requis pour écrire, avec vérification de la dernière valeur connue avant remplacement. Si le stockage ou le verrou est indisponible, la session est en lecture seule avec export manuel ; un conflit ou une erreur de quota désactive les écritures. Un record corrompu est conservé et le démarrage refusé jusqu’à import explicite d’une sauvegarde compatible. L’import se prépare avant le démarrage avec confirmation, puis est vérifié avant le premier checkpoint. L’export reprend la SRAM et la RTC courantes au format .wlgb.json (220 Kio maximum accepté à l’import).

Il faut sauvegarder **dans le jeu** : il ne s’agit pas d’un snapshot complet de la console. L’arrêt brutal du navigateur peut perdre les dernières écritures non capturées ; cliquer sur « Sauvegarder maintenant » ou « Arrêter » avant de fermer. Le stockage est propre au navigateur, à son profil et à l’origine du site ; suppression des données ou navigation privée peuvent le perdre. Exporter une copie pour conserver ou transférer la progression. Les succès concernent des programmes originaux de test, pas une ROM commerciale. Certification : 85 tests Node (SRAM copiée et restaurée avant exécution, limite MBC2, 128 Kio, RTC halt/carry et temps hors session, refus d’un fichier invalide, verrou/quota/conflit) et test Chromium 143 réussi (écriture SRAM par le CPU après entrée clavier, checkpoint automatique, deuxième onglet en lecture seule, rechargement et restauration avant boot, téléchargement réel et import confirmé). Aucun changement de CSP, aucun abonnement.

### RETRO.03a–b — Super Nintendo (expérimental)

Port JavaScript de SnesJs (angelo_wf, MIT, [source](https://github.com/angelo-wf/SnesJs)), épinglé à l'arbre Git `b904fdb63be15dc0470b69091622ba5b1bde7275`. Les sources CPU 65C816, PPU, cartouche, système, SPC700 et DSP sont intégrées en modules locaux (licence, empreintes des blobs et SHA-256 dans `public/retro/vendor/snesjs/manifest.json`). Aucun BIOS, IPL, jeu, CDN, WASM ou changement CSP. Le fichier APU amont qui embarquait l'IPL n'est pas distribué.

La phase RETRO.03b ajoute une machine d'états originale WarLike (`snes-apu.mjs`) qui implémente le protocole public de chargement SPC700 ([référence SNESdev](https://snes.nesdev.org/wiki/Booting_the_SPC700)) : initialisation, accusés, compteur circulaire, blocs multiples et démarrage du programme fourni par la ROM locale. Le programme SPC est réellement exécuté par le cœur ouvert ; le DSP décode les échantillons BRR et produit un flux PCM stéréo à 32 040 Hz (cadence du moteur amont). 534 échantillons stéréo par image nominale, bloc borné à 1024; file Web Audio mutualisée, gain, coupure, pause silencieuse et nettoyage. Le chargeur est fonctionnel et non cycle-exact : il ne simule pas chaque instruction de l'IPL absent. L'entrée documentée du chargeur est reconnue, mais les lectures de firmware après démarrage sont refusées lorsqu'il est actif. Echo DSP, comportements matériels non implémentés dans SnesJs et compatibilité commerciale restent non certifiés.

| Cartouche | Mapping | ROM | SRAM volatile |
| --- | --- | --- | --- |
| ROM seule (00) | LoROM 20/30 | 32 Kio–4 Mio | aucune |
| ROM seule (00) | HiROM 21/31 | 64 Kio–4 Mio | aucune |
| ROM+RAM / batterie (01/02) | LoROM 20/30 ou HiROM 21/31 | comme ci-dessus | 2/4/8/16/32 Kio |

Validation : tailles puissances de deux exactement déclarées, somme de contrôle et complément, vecteur de reset, NTSC Japon/Amérique du Nord. En-têtes copieur, ExHiROM, PAL, puces spéciales et autres variantes exclues. Correction du masque HiROM par banques 64 Kio et des fenêtres SRAM conventionnelles. SRAM perdue à l'arrêt, même avec batterie déclarée ; sans persistance de sauvegardes. Une ROM valide n'est pas une garantie qu'un jeu tourne : le moteur amont est ancien et incomplet.

Sortie PPU 512 × 480 (lignes doublées par le moteur), cible 60 images/s selon l'appareil. Clavier pour les 12 boutons du premier port, session Worker mutualisée : pause/reprise, pas d'une image, arrêt et timeout. Le test original 65C816 change la couleur visible en fonction du bouton B. Un second programme original 65C816 charge dans le SPC700 un petit programme audio et un échantillon BRR créés pour les tests ; vérification des accusés, wrap du compteur, blocs, temporisateurs, exécution SPC, PCM stéréo réel, transport Worker et cycle de vie, mappages et SRAM, absence de firmware. Les tests ne certifient ni les ROM commerciales, ni les performances temps réel, ni Chromium, ni la sortie physique du son.


**RETRO.03c — compatibilité des ROM SNES (0.10.1).** La validation suit désormais ce que SnesJs sait réellement charger : les vidages avec en-tête copieur de 512 octets (.smc, .swc, .fig) sont acceptés, l'en-tête est retiré avant le moteur ; les tailles qui ne sont pas des puissances de deux (multiples de 32 Kio, par exemple 1,5, 2,5 ou 3 Mio) sont acceptées, la somme de contrôle étant calculée sur la ROM telle que le bus la voit (partie haute répétée, même règle que le chargeur SnesJs). Une somme de contrôle fausse devient un avertissement, comme sur la console. Chaque refus restant a son message : taille de fichier inattendue, ROM de plus de 4 Mio (ExHiROM), cartouche PAL, coprocesseur de cartouche (DSP, Super FX, SA-1, S-DD1, SPC7110), en-tête déclarant plus de données que le fichier n'en contient, en-têtes LoROM et HiROM indiscernables. Aucune ROM commerciale n'est certifiée.

### RETRO.04a — Mega Drive / Genesis

Cœur [mdcore 0.1.0](https://github.com/andrewnakas/mdcore/tree/3db92517338179ea7797af1559255ccecaffb237) sous licence MIT, traduit en JavaScript avec Binaryen/wasm2js 132.0.0 (Apache-2.0) à partir du binaire amont dont le SHA-256 est épinglé. Le programme généré est encapsulé dans une fabrique à mémoire indépendante de 16 Mio par instance. Seul le JavaScript traduit est livré dans le site ; aucun WebAssembly d'exécution, BIOS, ROM commerciale, player amont, eval ou CDN. Les sources amont, licences et empreintes sont référencées dans `public/retro/vendor/mdcore/manifest.json`. CSP strictement inchangée.

Validation : cartouches brutes .md/.gen/.bin de 32 Kio à 4 Mio, taille paire, en-tête SEGA MEGA DRIVE ou SEGA GENESIS, vecteurs 68000, bornes ROM et somme de contrôle cohérentes. Détection explicite du format .bin avec signature, sans l'assimiler automatiquement aux autres systèmes. Cartouches ROM seule, périphérique manette standard, régions J/U/E ou masque hexadécimal. Si plusieurs régions sont déclarées, priorité U puis J puis E. SMD interleaved, SRAM/EEPROM, autres mappers, périphériques spéciaux, CD et 32X sont hors périmètre de ce lot.

Cœur 68000, Z80, VDP, YM2612 et PSG intégrés. Sortie Canvas 640 × 480 avec mise à l'échelle par voisin le plus proche des modes 256/320 × 224/240 (et lignes entrelacées gérées par le transport), cible 59,923 images/s NTSC et 49,701 PAL. PCM stéréo natif 53 267 Hz NTSC ou 52 781 Hz PAL, 1200 trames stéréo maximum par itération ; adaptation de cadence par session et même file Web Audio bornée. Clavier pour les 12 boutons logiques de la manette six boutons ; la manette physique et le second port ne sont pas exposés. Pause/reprise, pas d'une image, arrêt et timeout via Worker dédié.

Certification : programme original 68000 changeant la couleur du VDP en fonction du bouton B et programmant le PSG, régionalisation PAL/NTSC, largeur H32/H40, transport visuel/PCM, mémoire par instance, contrôles et libération. Le script Node facultatif `node scripts/mdcore-parity.mjs /chemin/mdcore.wasm` vérifie le SHA-256 amont puis compare 180 images (états vidéo, PCM, RAM et cadence) entre WebAssembly amont et JS traduit ; tous les résultats étaient identiques. La certification ne couvre pas tous les modes entrelacés, le protocole six boutons exhaustif, Z80/YM2612 en détail, les ROM commerciales, les performances sur tous appareils ni le son physique.

Reproduction hors site : récupérer uniquement le binaire amont épinglé (lien source et empreinte du manifeste ; vérifier SHA-256), exécuter `wasm2js mdcore.wasm -O3 -o generated.mjs` avec Binaryen 132.0.0 puis `node scripts/mdcore-wrap.mjs generated.mjs public/retro/vendor/mdcore/core.mjs`. Le script vérifie les empreintes exactes avant d'écrire. Aucun outil de compilation ni binaire amont ajouté au site.

### Certification navigateur reproductible (facultative)

`npm run test:browser` sert uniquement le site compilé sur loopback avec ses véritables en-têtes ; utilise des ROM synthétiques originales et vérifie démarrage NES/GB/GBC/SNES/Mega Drive PAL/NTSC, commandes, dimensions, contrôle du son, mobile, violations CSP et absence de requêtes externes. Le script ne télécharge rien ni ne déploie rien. Installer Playwright (outil de test uniquement) et Chromium sur une machine autorisée à télécharger ces outils : par exemple `npm install --no-save --package-lock=false playwright@1.62.1`, puis `npx playwright install chromium`. On peut également préciser un Chromium déjà installé avec `CHROMIUM_PATH`. Exécuter `npm run build` puis `npm run test:browser`. Ne pas ajouter ces outils au site public. RETRO.04a : test de fumée Chromium 143 exécuté localement (7 sessions synthétiques), succès pour les cinq familles/modes, écran mobile de 390 px, contrôles clavier SNES/MD, zéro violation CSP, erreur JavaScript ou requête externe. Ce contrôle inclut l'interface audio mais ne certifie pas la lecture physique sur haut-parleurs ni un jeu commercial. Les constats d'absence de Chromium des lots antérieurs restent historiques.

Suite : RETRO.04b (cartouches Mega Drive avec RAM, SMD, certification Z80/YM2612) et outils d'étude par lots séparés. RETRO.03 et suivants : intégrer les autres moteurs ouverts avec les mêmes garanties, par étapes. Les sauvegardes des autres consoles, les snapshots complets, les manettes, l'intégration WarLike PC et les outils d'analyse LAB restent à faire. Aucune modification du Worker privé, de la CSP, des déploiements ou de la facturation.
