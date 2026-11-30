# Photos de groupe — conception

Outil pour nommer les personnes d'une photo de groupe (jusqu'à 200 personnes, photos de mariage). **Toutes les données sont dans la photo** (XMP) : l'outil ne fait que les afficher et les modifier. Conception validée le 30/11/2026 ; maquettes : https://claude.ai/artifact/3QAv1YZih8RvpJ353eUAVL.

## Principes

* **Un seul fichier HTML**, autonome (tout compris, fonctionne ouvert depuis le disque) ; rien à installer. La photo ne quitte jamais le navigateur.
* Le même fichier est publié derrière la connexion de faceDetector (realm « Généalogie », groupe maphoto), pour le téléphone surtout. Le fichier peut circuler librement : il ne contient aucune donnée et n'appelle aucun service.
* **L'image n'est jamais réencodée** par l'enregistrement : seul le bloc XMP est remplacé.
* **faceDetector** reste un site à part : il rend la photo d'origine avec les visages détectés inscrits en XMP (même format que l'outil). L'outil n'a aucun lien vers faceDetector. faceDetector n'est modifié qu'une fois l'outil pleinement opérationnel.

## Fonctionnement

* **Photo** : titre, date du cliché (jour, mois ou année ; la date de l'appareil est reprise si aucune n'est saisie ; une approximation « vers 1950 » va dans le titre), lieu en trois champs (lieu précis, ville, pays).
* **Visage** : zone, numéro, rang, nom, lien facultatif (fiche GeneWeb par exemple).
* **Numéros gardés dans la photo** : un visage ajouté prend le numéro libre suivant ; « Renuméroter » remet l'ordre par rangs (de haut en bas, de gauche à droite), à la demande, après un aperçu des rangs (un fil coloré par rang, un rang mis en avant à la fois, correction d'un visage mal classé vers le rang voisin, avertissement sur les numéros déjà communiqués). Si un autre logiciel a effacé les numéros, l'outil renumérote par rangs à la réouverture.
* **Saisie** : un clic pose un cadre à la taille moyenne des visages ; Maj + glisser trace un cadre ; glisser déplace la photo. Entrée valide le nom et passe au visage suivant sans nom ; Tab passe ; Échap ferme. Les noms et liens déjà saisis sont proposés (retenus dans le navigateur).
* **Zoom** : molette ou pincement centré sur le pointeur, double-clic, −/+/Ajuster, aperçu de la photo entière cliquable ; clic dans la liste = centrer sur le visage. Selon le zoom : cadres fins (orange sans nom), puis numéros, puis noms.
* **Liste** filtrable (tous, sans nom) et recherche par nom ou numéro.
* **Ajouter les visages d'une autre photo** (celle rendue par faceDetector, mêmes dimensions) : les visages existants restent, seuls ceux qui ne chevauchent aucun cadre sont ajoutés, avec les numéros libres suivants.
* **Enregistrer** remplace le fichier ouvert (Chrome, Edge) ; **Enregistrer une copie** partout.
* **Exports** (JPEG, pleine résolution, avec les métadonnées) : photo numérotée ; photo légendée (titre, lieu, date, puis les noms rang par rang, « ? » pour un visage sans nom ; zones recalculées pour la bande de légende). Noms : `<original>-numerotee.jpg`, `<original>-legendee.jpg`.
* **Téléphone** : consultation (toucher un visage : numéro, nom, rang, « Ouvrir la fiche ») et corrections ponctuelles ; appui long pour ajouter un visage. Le travail en série se fait sur ordinateur.

## Données dans la photo

| Donnée | Emplacement |
|---|---|
| Zone et nom de chaque visage | Régions MWG (`mwg-rs:Regions`, `Type` = `Face`, zone normalisée centrée), `AppliedToDimensions` = dimensions de l'image |
| Numéro, rang, lien | Liste de l'outil **au niveau de la photo**, `pdg:Faces` (espace de noms `http://ns.photos-de-groupe.org/1.0/`, adresse neutre volontairement : elle figure dans chaque photo) ; chaque élément : `Number`, `Row`, `Link` et la zone du visage (`X`, `Y`, `W`, `H`), par laquelle il est rattaché au visage à la lecture (recouvrement d'au moins 50 %). Hors des régions, parce que digiKam les réécrit entièrement en perdant ce qu'il ne connaît pas |
| Titre | `dc:title` (`x-default`) |
| Date du cliché | `photoshop:DateCreated` (AAAA, AAAA-MM ou AAAA-MM-JJ) ; lue aussi : EXIF `DateTimeOriginal` |
| Lieu | `Iptc4xmpCore:Location` (lieu précis), `photoshop:City`, `photoshop:Country` |
| Personnes représentées | `Iptc4xmpExt:PersonInImage`, recalculée à chaque enregistrement (noms dans l'ordre des numéros, sans doublon) |

* L'outil **ne remplace que ces propriétés** ; tout le reste du XMP est recopié (mots-clés, notes…), ainsi que les champs d'autres logiciels dans une région de visage et les régions qui ne sont pas des visages (animaux, objets, mise au point).
* Visages au **format Microsoft** (`MP:RegionInfo`, ancienne Galerie de photos de Windows) : lus quand il n'y a pas de visages MWG, réécrits en MWG ; les données Microsoft d'origine restent intactes (non mises à jour).
* **Repère des zones** : l'image telle qu'elle est enregistrée, avant l'orientation EXIF (comme digiKam).
* **JPEG** : XMP compact ; au-delà de 64 Ko (grand groupe avec liens), XMP étendu d'Adobe : la liste de l'outil y part d'abord, puis seulement les visages (digiKam ne lit pas le XMP étendu). **PNG** : bloc `iTXt` `XML:com.adobe.xmp`, sans limite.

## Technique

* Vite + TypeScript + Vue 3, compilé en un seul `index.html` ; ni Bootstrap, ni panzoom, ni file-saver (zoom écrit pour l'outil, téléchargement natif).
* `src/metadata/` : lecture et écriture (JPEG, PNG, XMP, EXIF en lecture seule) ; `readPhoto()`, `writePhoto()`.
* Tests (Vitest) sur des photos synthétiques (`tests/fixtures/make-fixtures.sh` ; aucune photo réelle dans le dépôt) ; chaque fichier écrit est relu par **exiftool**, contrôle indépendant de notre propre lecture.
* Développement dans Docker (`bin/npm`, image `docker/Dockerfile` : Node et exiftool) : `bin/npm install`, `bin/npm test`, `bin/npm run type-check`.

## Réalisation

1. Lecture et écriture des métadonnées — **fait** (branche `feat/lot1-metadonnees`).
2. Visionneuse : zoom, aperçu, saisie en série, liste, ajout et tracé, fusion avec une autre photo.
3. Renuméroter et aperçu des rangs (essai sur de vraies photos ; en réserve : tracer soi-même la ligne d'un rang).
4. Exports.
5. Téléphone.
6. Fichier unique ; puis, à la reprise de faceDetector, sa sortie en XMP et la publication de l'outil derrière sa connexion.

## Comportement des autres logiciels

Constaté avec **digiKam 7.9** (30/11/2026) :
* renommer un visage réécrit toutes les régions depuis sa base (ordre alphabétique, plus de décimales) : ce qu'il ne connaît pas dans une région est perdu, mais une propriété inconnue au niveau de la photo est conservée (d'où la liste de l'outil à ce niveau) ;
* il écrit aussi les visages au format Microsoft, ne met pas à jour la liste des personnes représentées, et inscrit comme date du cliché la date à laquelle il a découvert la photo quand elle n'en a pas ;
* il ne lit pas le XMP étendu ;
* il exprime les zones dans le repère de l'image enregistrée, avant orientation.

À vérifier : Lightroom et Immich ; si digiKam conserve le XMP étendu quand il réécrit une photo.
