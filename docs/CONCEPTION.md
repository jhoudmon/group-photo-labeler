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
* **Saisie** : un clic sur un endroit libre (en général le nez) pose un cadre centré sur le clic, à la taille des visages voisins du même rang (médiane des 4 plus proches ; sans voisin du même rang, des 3 visages les plus proches ; 8 % du petit côté s'il n'y a aucun visage) ; Maj + glisser trace un cadre ; glisser déplace la photo (même en partant d'un visage, sauf le visage choisi, qui se déplace ; ses coins le redimensionnent). Entrée valide le nom et passe au visage suivant sans nom (vue recentrée) ; Tab dans un nom vide passe au suivant, sinon va au champ du lien ; Échap ferme en gardant ce qui est tapé. Les noms et liens déjà saisis sont proposés (retenus dans le navigateur dès qu'un nom est validé ; ↑ ↓ pour choisir).
* **Date de l'appareil** : sans date saisie, le champ est prérempli avec celle de l'appareil, sans marquer la photo comme modifiée ; elle n'est écrite que si l'on enregistre pour une autre raison.
* **Zoom** : molette ou pincement centré sur le pointeur, double-clic, −/+/Ajuster, aperçu de la photo entière cliquable ; clic dans la liste = centrer sur le visage.
* **Affichage** (bouton près du zoom, choix retenu d'une photo à l'autre) : « Aucun » (photo nue), « Cadres » (par défaut ; orange pour un visage sans nom), « Numéros », « Noms » (les noms seulement quand les visages sont assez grands pour être lus, les numéros sinon). Au survol d'un visage sur la photo, ou de son nom dans la liste, son cadre, son numéro et son nom apparaissent, quelle que soit la position ; de même pour le visage choisi.
* **Liste** filtrable (tous, sans nom) et recherche par nom ou numéro.
* **Ajouter les visages d'une autre photo** (celle rendue par faceDetector, mêmes dimensions) : les visages existants restent ; un visage de l'autre photo qui recouvre un cadre existant à 30 % ou plus est déjà là, les autres sont ajoutés avec les numéros libres suivants (dans l'ordre de leurs numéros).
* **Enregistrer** remplace le fichier ouvert (Chrome, Edge) ; **Enregistrer une copie** partout.
* **Exports** (menu « Exporter », JPEG qualité 0,92, pleine résolution, avec les métadonnées ; ils reprennent les modifications non enregistrées) : photo numérotée ; photo légendée (titre, lieu, date en toutes lettres, puis les noms rang par rang de gauche à droite, « ? » pour un visage sans nom ; zones recalculées pour la bande de légende). Noms : `<original>-numerotee.jpg`, `<original>-legendee.jpg`. Numéro dans le style de faceDetector (chiffres rouges cerclés de noir, d'un tiers de la hauteur du visage, avec un minimum de 10 px et de 0,6 % du petit côté de la photo pour rester lisibles, sur un ovale blanc à 30 % d'opacité), centré juste sous le menton, assez haut pour ne pas masquer le visage du rang du dessous (au-dessus du visage s'il touche le bas de la photo). Légende : texte proportionnel à la largeur de la photo (1/64), coupé entre deux personnes ; rangs nommés « Rang du haut », « 2e rang »…, « Rang du bas » (aucun intitulé pour un seul rang). L'image est redessinée droite : l'orientation EXIF disparaît, et les autres données EXIF (appareil, date de l'appareil) ne sont pas reprises ; la date saisie, elle, l'est dans le XMP.
* **Téléphone** : consultation (toucher un visage : numéro, nom, rang, « Ouvrir la fiche ») et corrections ponctuelles ; appui long pour ajouter un visage. Le travail en série se fait sur ordinateur.

## Calcul des rangs

Chaque visage est relié à son voisin de droite le plus proche à peu près à la même hauteur (écart vertical d'au plus une demi-hauteur de visage, horizontal d'au plus trois largeurs) ; une chaîne forme un rang, et deux morceaux d'un rang coupé par un trou se rejoignent (jusqu'à huit largeurs). Les rangs sont rangés de haut en bas, chacun de gauche à droite. Mesuré le 30/11/2026 sur des groupes simulés (`tests/rows.test.ts`) : juste pour des rangs serrés (espacés d'une hauteur de visage), penchés ou en arc, là où le calcul d'origine de faceDetector (`sort_lines`) coupait les rangs et classait mal jusqu'à 40 visages ; seuls des rangs qui se chevauchent (plus serrés qu'un visage) restent hors de portée. faceDetector adoptera le même calcul à sa reprise.

**Rangs connus** : le rang de chaque visage est gardé dans la photo ; l'aperçu de la renumérotation part des rangs connus (y compris ceux corrigés à la main) et seuls les visages sans rang sont placés par le calcul : un visage sans rang prend le rang le plus fréquent parmi les visages de sa chaîne qui en ont un, une chaîne sans aucun rang connu devient un rang placé d'après sa hauteur. Un visage ajouté (clic, tracé, autre photo) reçoit aussitôt son rang de la même façon. « Recalculer les rangs », dans l'aperçu, repart du seul calcul.

**Aperçu de la renumérotation** : un fil par rang (couleur du rang, étiquette R1, R2… à la hauteur médiane du rang), récapitulatif des rangs à droite (clic : mettre un rang en avant), clic sur un visage puis ↑ / ↓ (boutons ou clavier) pour le passer au rang voisin, Maj + clic pour en choisir plusieurs ; la fenêtre du rang est ancrée en bas à droite pour ne pas cacher les voisins.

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

* Vite + TypeScript + Vue 3, compilé en un seul `index.html` ; ni Bootstrap, ni panzoom, ni file-saver (zoom écrit pour l'outil, téléchargement natif). TypeScript 5 (vue-tsc ne fonctionne pas encore avec TypeScript 7).
* `src/domain/` : orientation, date du cliché, taille d'un cadre posé d'un clic, numérotation par rangs (chaînage, voir « Calcul des rangs »), renumérotation, fusion, noms déjà saisis ; `src/state/session.ts` : la photo ouverte, dans le repère de l'image affichée ; `src/io/files.ts` : ouverture et enregistrement ; `src/io/exports.ts` : dessin des exports (canevas du navigateur), `src/domain/caption.ts` : contenu et découpage de la légende ; `src/ui/` : écrans.
* `src/metadata/` : lecture et écriture (JPEG, PNG, XMP, EXIF en lecture seule) ; `readPhoto()`, `writePhoto()`.
* Tests (Vitest) sur des photos synthétiques (`tests/fixtures/make-fixtures.sh` ; aucune photo réelle dans le dépôt) ; chaque fichier écrit est relu par **exiftool**, contrôle indépendant de notre propre lecture.
* Développement dans Docker (`bin/npm`, image `docker/Dockerfile` : Node et exiftool) : `bin/npm install`, `bin/npm test`, `bin/npm run type-check`, `bin/npm run dev` (http://localhost:5174, le port 5173 étant celui de ninapsy).

## Réalisation

1. Lecture et écriture des métadonnées — **fait**.
2. Visionneuse : zoom, aperçu, saisie en série, liste, ajout et tracé, fusion avec une autre photo — **fait** (branche `feat/lot2-visionneuse`) ; essayé dans Chrome sur une photo de 200 visages, sauf « Enregistrer » (remplacement du fichier), à essayer à la main.
3. Renuméroter et aperçu des rangs — **fait** (branche `feat/lot3-renumerotation`) ; reste l'essai sur de vraies photos (en réserve : tracer soi-même la ligne d'un rang).
4. Exports — **fait** (branche `feat/lot4-exports`).
5. Téléphone.
6. Fichier unique ; puis, à la reprise de faceDetector, sa sortie en XMP, sa numérotation alignée sur le chaînage, et la publication de l'outil derrière sa connexion.

## Évolutions envisagées

* **Cadre ajusté au visage** : si la taille des voisins ne suffit pas à l'essai, reconnaître le visage autour du clic avec un petit modèle de détection dans le navigateur (MediaPipe par exemple ; 2 à 3 Mo de plus, hors connexion), la taille des voisins restant le recours quand la détection échoue ; l'outil saurait alors aussi détecter tous les visages lui-même, ce qui reste à décider.
* **Noms déjà saisis** : ils sont gardés dans le stockage local du navigateur (`localStorage`, clé `photos-de-groupe.noms`, 2 000 noms au plus), propres à chaque navigateur et à chaque profil, et la version en ligne a sa propre liste. Prévoir de les vider, d'oublier une proposition (faute de frappe) et de les transférer (export et import d'un fichier). Seuil de 30 % pour « Ajouter les visages d'une autre photo » et position d'affichage par défaut : à revoir à l'usage.

## Comportement des autres logiciels

Constaté avec **digiKam 7.9** (30/11/2026) :
* renommer un visage réécrit toutes les régions depuis sa base (ordre alphabétique, plus de décimales) : ce qu'il ne connaît pas dans une région est perdu, mais une propriété inconnue au niveau de la photo est conservée (d'où la liste de l'outil à ce niveau) ;
* il écrit aussi les visages au format Microsoft, ne met pas à jour la liste des personnes représentées, et inscrit comme date du cliché la date à laquelle il a découvert la photo quand elle n'en a pas ;
* il ne lit pas le XMP étendu ;
* il exprime les zones dans le repère de l'image enregistrée, avant orientation.

À vérifier : Lightroom et Immich ; si digiKam conserve le XMP étendu quand il réécrit une photo.
