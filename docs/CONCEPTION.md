# Photos de groupe — conception

Outil pour nommer les personnes d'une photo de groupe (jusqu'à 200 personnes, photos de mariage). **Toutes les données sont dans la photo** (XMP) : l'outil ne fait que les afficher et les modifier. Conception validée le 30/11/2026 ; maquettes : https://claude.ai/artifact/3QAv1YZih8RvpJ353eUAVL.

## Principes

* **Un seul fichier HTML**, autonome (tout compris, fonctionne ouvert depuis le disque) ; rien à installer. La photo ne quitte jamais le navigateur.
* **Version en ligne** : le même fichier est servi par faceDetector (maphoto.jencause.fr), derrière sa connexion (realm « Généalogie », groupe maphoto), pour le téléphone surtout. faceDetector ajoute à la page une balise qui la déclare en ligne (voir « Version en ligne ») ; seule différence, « Détecter les visages » y est fait par le serveur (YuNet, bien meilleur que BlazeFace), qui reçoit la photo, la traite en mémoire et ne la garde pas. Le fichier local, lui, peut circuler librement : il ne contient aucune donnée, aucune adresse, et n'appelle aucun service.
* **L'image n'est jamais réencodée** par l'enregistrement : seul le bloc XMP est remplacé.
* **faceDetector** n'a plus de pages à lui (envoi d'une photo, photo numérotée, depuis le 01/12/2026) : il sert l'outil et détecte les visages ; c'est l'outil qui numérote.

## Fonctionnement

* **Photo** : titre, date du cliché (jour, mois ou année ; la date de l'appareil est reprise si aucune n'est saisie ; une approximation « vers 1950 » va dans le titre), lieu en trois champs (lieu précis, ville, pays).
* **Visage** : zone, numéro, rang, nom, lien facultatif (fiche GeneWeb par exemple).
* **Numéros gardés dans la photo** : un visage ajouté prend le numéro libre suivant ; « Renuméroter » remet l'ordre par rangs (de haut en bas, de gauche à droite), à la demande, après un aperçu des rangs (un fil coloré par rang, un rang mis en avant à la fois, correction d'un visage mal classé vers le rang voisin, avertissement sur les numéros déjà communiqués). Si un autre logiciel a effacé les numéros, l'outil renumérote par rangs à la réouverture.
* **Saisie** : un clic sur un endroit libre (en général le nez) pose aussitôt un cadre centré sur le clic, à la taille des visages voisins du même rang (médiane des 4 plus proches ; sans voisin du même rang, des 3 visages les plus proches ; 8 % du petit côté s'il n'y a aucun visage), puis le cadre est ajusté au visage reconnu autour du clic (voir « Cadre ajusté au visage ») ; sans visage reconnu, il garde la taille des voisins ; Maj + glisser trace un cadre ; glisser déplace la photo (même en partant d'un visage, sauf le visage choisi, qui se déplace ; ses coins le redimensionnent). Entrée valide le nom et passe au visage suivant sans nom (vue recentrée) ; Tab dans un nom vide passe au suivant, sinon va au champ du lien ; Échap ferme en gardant ce qui est tapé. Les noms et liens déjà saisis sont proposés (retenus dans le navigateur dès qu'un nom est validé ; ↑ ↓ pour choisir).
* **Date de l'appareil** : sans date saisie, le champ est prérempli avec celle de l'appareil, sans marquer la photo comme modifiée ; elle n'est écrite que si l'on enregistre pour une autre raison.
* **Zoom** : molette ou pincement centré sur le pointeur, double-clic, −/+/Ajuster, aperçu de la photo entière cliquable ; clic dans la liste = centrer sur le visage.
* **Affichage** (bouton près du zoom, choix retenu d'une photo à l'autre) : « Aucun » (photo nue), « Cadres » (par défaut ; orange pour un visage sans nom), « Numéros », « Noms » (les noms seulement quand les visages sont assez grands pour être lus, les numéros sinon). Au survol d'un visage sur la photo, ou de son nom dans la liste, son cadre, son numéro et son nom apparaissent, quelle que soit la position ; de même pour le visage choisi.
* **Liste** filtrable (tous, sans nom) et recherche par nom ou numéro.
* **Ajouter les visages d'une autre photo** (la même photo, nommée ailleurs, mêmes dimensions) : les visages existants restent ; un visage de l'autre photo qui recouvre un cadre existant à 30 % ou plus est déjà là, les autres sont ajoutés avec les numéros libres suivants (dans l'ordre de leurs numéros).
* **Enregistrer** remplace le fichier ouvert (Chrome, Edge) ; **Enregistrer une copie** partout.
* **Exports** (menu « Exporter », JPEG qualité 0,92, pleine résolution, avec les métadonnées ; ils reprennent les modifications non enregistrées) : photo numérotée ; photo légendée (titre, lieu, date en toutes lettres, puis les noms rang par rang de gauche à droite, « ? » pour un visage sans nom ; zones recalculées pour la bande de légende). Noms : `<original>-numerotee.jpg`, `<original>-legendee.jpg`. Numéro dans le style de faceDetector (chiffres rouges cerclés de noir, d'un tiers de la hauteur du visage, avec un minimum de 10 px et de 0,6 % du petit côté de la photo pour rester lisibles, sur un ovale blanc à 30 % d'opacité), centré juste sous le menton, assez haut pour ne pas masquer le visage du rang du dessous (au-dessus du visage s'il touche le bas de la photo). Légende : texte proportionnel à la largeur de la photo (1/64), coupé entre deux personnes ; rangs nommés « Rang du haut », « 2e rang »…, « Rang du bas » (aucun intitulé pour un seul rang). L'image est redessinée droite : l'orientation EXIF disparaît, et les autres données EXIF (appareil, date de l'appareil) ne sont pas reprises ; la date saisie, elle, l'est dans le XMP.
* **Téléphone** (écran de moins de 700 px de large, ou de moins de 500 px de haut : téléphone tenu à l'horizontale) : consultation et corrections ponctuelles ; le travail en série se fait sur ordinateur.
  * En-tête compact : titre (ou nom du fichier), lieu, date, nombre de visages, « non enregistrée » ; menu ⋮ : « La photo et les visages » (titre, date, lieu et liste avec recherche, en plein écran ; toucher un visage de la liste l'agrandit et le centre), Détecter les visages, Ajouter les visages d'une autre photo, Exporter (numérotée, légendée), Ouvrir, Enregistrer, Enregistrer une copie. Pas de Renuméroter, travail d'ordinateur.
  * Photo en plein écran, affichage « Aucun » par défaut (cent cadres cacheraient les visages ; choix retenu s'il est changé) ; la barre de zoom propose une liste « Afficher ».
  * Toucher un visage : panneau du bas avec numéro, nom, rang, « Ouvrir la fiche » (s'il y a un lien) et « Corriger le nom ou le lien » (« Nommer ce visage » s'il n'a pas de nom), saisie dans le même panneau, « Valider » ferme ; la photo se décale pour que le visage ne soit pas caché par le panneau. Toucher un endroit libre ferme le panneau sans rien ajouter.
  * Appui long (0,55 s) sur un endroit libre : ajoute un visage, ajusté au visage reconnu comme au clic de l'ordinateur ; l'appui long ajoute aussi au toucher sur un ordinateur à écran tactile.
  * Le visage choisi se déplace au doigt ; ses poignées, agrandies pour le doigt, ne s'affichent que s'il fait au moins 48 px à l'écran (on zoome d'abord pour redimensionner).

## Calcul des rangs

Chaque visage est relié à son voisin de droite le plus proche à peu près à la même hauteur (écart vertical d'au plus une demi-hauteur de visage, horizontal d'au plus trois largeurs) ; une chaîne forme un rang, et deux morceaux d'un rang coupé par un trou se rejoignent (jusqu'à huit largeurs). Les rangs sont rangés de haut en bas, chacun de gauche à droite. Mesuré le 30/11/2026 sur des groupes simulés (`tests/rows.test.ts`) : juste pour des rangs serrés (espacés d'une hauteur de visage), penchés ou en arc, là où le calcul d'origine de faceDetector (`sort_lines`, retiré depuis) coupait les rangs et classait mal jusqu'à 40 visages ; seuls des rangs qui se chevauchent (plus serrés qu'un visage) restent hors de portée.

**Rangs connus** : le rang de chaque visage est gardé dans la photo ; l'aperçu de la renumérotation part des rangs connus (y compris ceux corrigés à la main) et seuls les visages sans rang sont placés par le calcul : un visage sans rang prend le rang le plus fréquent parmi les visages de sa chaîne qui en ont un, une chaîne sans aucun rang connu devient un rang placé d'après sa hauteur. Un visage ajouté (clic, tracé, autre photo) reçoit aussitôt son rang de la même façon. « Recalculer les rangs », dans l'aperçu, repart du seul calcul.

**Aperçu de la renumérotation** : un fil par rang (couleur du rang, étiquette R1, R2… à la hauteur médiane du rang), récapitulatif des rangs à droite (clic : mettre un rang en avant), clic sur un visage puis ↑ / ↓ (boutons ou clavier) pour le passer au rang voisin, Maj + clic pour en choisir plusieurs ; la fenêtre du rang est ancrée en bas à droite pour ne pas cacher les voisins.

## Cadre ajusté au visage

Un cadre posé d'un clic est ajusté au visage reconnu, dans le navigateur, sans connexion : la photo ne quitte pas l'ordinateur.

* **Modèle** : BlazeFace (Google, licence Apache 2.0) par TensorFlow.js ; le modèle est inclus dans l'outil (`src/detection/blazeface/`, origine et empreintes dans son README). Environ 1,3 Mo, chargé à l'ouverture d'une photo, en tâche de fond.
* **Carré autour du clic** : le modèle est fait pour des visages qui occupent une bonne part de l'image ; on lui donne un carré de trois tailles de visage (celle des voisins) centré sur le clic, et l'on retient le visage qui contient le point cliqué (à 15 % près), le plus proche s'il y en a plusieurs. Faute de visage, on recommence avec des visages de la moitié, du quart et du huitième de cette taille (16 px au moins), puis du double : la taille des voisins peut être bien trop grande (premier clic d'une photo aux petits visages, où le cadre par défaut fait 8 % du petit côté, ou voisins mal cadrés), et le visage ne ferait alors que quelques pixels pour le modèle.
* **Calage sur les voisins** : les cadres déjà posés peuvent avoir été tracés autrement (faceDetector, digiKam, à la main) ; le modèle cherche aussi le visage de 3 voisins, et le cadre trouvé prend le même rapport de taille et le même décalage vertical que les leurs (médianes ; un voisin dont l'écart sort de ×0,6 à ×1,8 ou de ±40 % de hauteur est écarté).
* **Sans visage reconnu** (profil, visage caché), le cadre garde la taille des voisins ; si l'on a touché au cadre avant la fin du calcul, il n'est pas modifié.
* Essai du 30/11/2026 sur une photo de groupe du domaine public (congrès Solvay 1927, 29 personnes sur 3 rangs) : 29 visages sur 29 reconnus et recentrés, y compris d'un clic sur les yeux ou le front ; calage sur des cadres tracés 1,4 fois plus grands : 1,25 à 1,42. Même photo au centre d'une image deux fois plus grande (visages de 1,6 % du petit côté, comme sur une photo de mariage) : 0 visage sur 29 sans les essais à d'autres tailles, 29 sur 29 avec.

## Détecter les visages

Bouton « Détecter les visages » (barre d'actions, et dans la liste quand la photo n'a aucun visage) : dans le fichier local, le même modèle parcourt toute la photo, en tâche de fond, avec une barre d'avancement et « Arrêter » (rien n'est alors ajouté) ; en ligne, c'est le serveur (voir « Version en ligne »).

* **Ajout comme « Ajouter les visages d'une autre photo »** : seuls les visages qui ne recouvrent aucun cadre (30 %) sont ajoutés, avec les numéros libres suivants ; les cadres trouvés sont calés sur les cadres déjà posés qu'ils recouvrent (voir « Cadre ajusté au visage »).
* **Parcours par carrés** de 6 tailles de visage, qui se chevauchent de moitié ; tailles cherchées : autour de celle des visages présents (×0,7, ×1, ×1,4), sinon 1,2 %, 2,4 %, 4,8 % et 9,6 % du petit côté.
* **Tailles cohérentes** : les détections de moins de 0,6 fois ou de plus de 1,7 fois la taille médiane des détections sûres (confiance d'au moins 0,9) sont écartées (taches, mains, chapeaux) ; l'indice de confiance seul ne sépare pas les vrais visages des faux.
* Essai du 30/11/2026 (congrès Solvay, 29 personnes ; Chrome sans carte graphique, plus lent qu'un poste ordinaire) : photo d'origine (3000 × 2171), 28 visages sur 29 et 4 faux (mains, chapeaux), 60 s ; même photo au centre d'une image deux fois plus grande, 29 sur 29 et 5 faux. Sans le filtre des tailles : 24 et 6 faux. Une deuxième détection n'ajoute aucun doublon (3 cadres de plus, 14 s).
* Sur un poste ordinaire (essai du 30/11/2026, photo de mariage de 130 personnes) : moins de 30 s.
* Les faux visages se retirent à la main (« Retirer ce visage ») : le message de fin le rappelle.

## Version en ligne

* **Déclaration** : faceDetector ajoute avant `</head>` la balise `<script type="application/json" id="photos-de-groupe-en-ligne">{"detection": "/detection", "signOut": "/oauth2/sign_out"}</script>` (`src/online.ts`). L'outil n'accepte que des adresses du site lui-même (`/…`) ; sans balise, ou mal formée, c'est la version locale.
* **Textes** : accueil « La photo reste sur votre appareil. Seule la détection des visages l'envoie au serveur, qui la traite aussitôt et ne la garde pas. » ; « La photo est envoyée au serveur pour la détection, puis effacée. » dans la barre de la détection, sous le bouton de la liste vide et au survol du bouton de la barre d'actions. Pas de demande d'accord à chaque détection.
* **Se déconnecter** : en haut à droite de l'accueil, lien discret au bout de la barre d'actions, dernière ligne du menu ⋮ du téléphone.
* **Détecter les visages** (`src/detection/server.ts`) : le fichier d'origine est envoyé tel quel (non réencodé) à `POST /detection?orientation=N`, avec l'orientation lue par l'outil, seul à en décider ; le serveur redresse l'image (YuNet ne voit pas les visages couchés) et rend les cadres dans le repère de l'image affichée. Réponse refusée si ses dimensions ne sont pas celles de l'image affichée. Barre sans pourcentage (le serveur répond en une fois), « Arrêter » interrompt l'envoi. Ajout et calage comme dans le fichier local, **sans le filtre des tailles** : YuNet ne trouve pas les faux visages qu'il écarte, et il écarterait un enfant au premier rang. En cas d'échec (serveur injoignable, session expirée, photo refusée), un message le dit, **sans repli** sur la détection du navigateur, moins bonne.
* **Cadre posé d'un clic** : BlazeFace dans le navigateur, comme dans le fichier local (instantané, sans envoi).
* Essai du 01/12/2026 (Chrome, congrès Solvay) : 29 visages sur 29 en moins d'une seconde, aucun doublon à une deuxième détection ; photo enregistrée couchée (orientation 6), 29 sur 29 ; téléphone ; arrêt en cours d'envoi (rien d'ajouté) ; serveur injoignable (message).

## Consultation par un lien

Montrer les photos de groupe d'un partage Immich, numéros et noms compris, à quelqu'un qui n'a pas de compte, sans qu'il puisse rien modifier. Conçu et validé le 14/12/2026 ; maquettes : https://claude.ai/artifact/Ddds9vMaifmPQusZAwjnk1.

* **Fabriquer le lien** (outil en ligne, connecté) : encart « Montrer un album à quelqu'un » de l'accueil, fenêtre « Lien de consultation » (`src/consultation/LinkDialog.vue`). On colle le lien de partage d'Immich (`https://<Immich>/share/<clé>` ou `/s/<nom court>`) ; l'outil vérifie : lien reconnu et valable, mot de passe s'il y en a un (demandé pour la vérification, **jamais mis dans le lien**), téléchargement permis (sans lui, Immich refuse les originaux, donc les noms : « Dans Immich, autorisez le téléchargement pour ce partage. »), photos aux visages nommés (aucune : refusé). Il dit l'album, le nombre de photos nommées sur le total, le mot de passe à transmettre à part, l'expiration du partage, et donne `https://<site>/voir#<clé>` (ou `#s/<nom court>`) à copier, avec « Ouvrir comme un visiteur ».
* **Le lien** : la clé suit le `#`, que le navigateur n'envoie jamais à un serveur (ni journaux de nginx, ni d'oauth2-proxy). Partage Immich expiré ou supprimé : consultation coupée aussitôt ; Immich reste seul maître de qui voit quoi et jusqu'à quand.
* **Le visiteur** (page `/voir`, sans connexion, `src/consultation/ConsultationApp.vue`) : mot de passe d'abord s'il y en a un (le jeton rendu reste en mémoire de la page, redemandé au rechargement) ; un partage d'une seule photo nommée l'ouvre directement ; plusieurs : planche des seules photos aux visages nommés (titre, date en toutes lettres, ville, nombre de visages nommés ; vignette d'Immich), « Toutes les photos » pour y revenir. La photo s'affiche dans la visionneuse **en lecture seule** (`readOnly`) : zoom, affichages, liste et recherche, visage touché (numéro, nom, rang, « Ouvrir la fiche » s'il a un lien) et exports (nommés d'après le titre) ; ni ajout, ni déplacement, ni saisie, ni détection, ni ouverture ou enregistrement de fichier. Refus sans détail technique ni mention d'Immich : « Ce lien n'est plus valable. Demandez un nouveau lien à la personne qui vous l'a envoyé. » ; « Ces photos ne sont plus disponibles. Prévenez la personne qui vous a envoyé le lien. » (téléchargement retiré, plus de 2 000 photos, plus aucune photo nommée : réessayer n'y changerait rien, c'est à la personne qui partage d'agir) ; « Les photos ne sont pas disponibles pour le moment. Réessayez plus tard. » (Immich injoignable) ; « Trop d'essais. Réessayez dans une minute. » (mots de passe).
* **Relais** : le navigateur ne parle qu'au site ; faceDetector interroge Immich (réseau interne) et ne garde rien (`consultation.py` de faceDetector). Il lit chaque original jusqu'au début de l'image et renvoie les seuls blocs XMP, que l'outil lit avec ses propres règles (`readMetadataBlocks()`) : la lecture des noms n'existe qu'à un endroit. Lots de 50 photos par demande, barre d'avancement ; 2 000 photos au plus par partage.
* **Déclarations** : sur `/`, la balise de la version en ligne porte en plus `"consultation": "/consultation"` (adresse du relais), qui fait paraître l'encart ; sur `/voir`, une seconde balise, `<script type="application/json" id="photos-de-groupe-consultation">{"relais": "/consultation"}</script>` (`src/consultation/declaration.ts`), démarre l'outil en consultation. Adresses du site seulement ; le fichier local, sans balise, n'en sait rien.
* **Immich** (essai du 14/12/2026 sur la version 3.4.2) : la clé seule ouvre les photos et l'album d'un partage protégé par mot de passe ; le relais exige donc le jeton de la vérification du mot de passe pour toute demande.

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

* **Fichier livré** : `dist/photos-de-groupe.html`, un seul fichier (1,6 Mo) qui contient tout, code, styles et modèle de détection (`vite-plugin-singlefile`) ; il s'ouvre d'un double-clic, sans serveur ni connexion, et ne fait aucune requête hors de lui-même. Il est suivi par git, pour être téléchargé depuis le dépôt : `bin/npm run build` (contrôle des types, puis construction) le refait, à relancer et à commiter avec toute modification livrée. Essayé le 30/11/2026 ouvert depuis le disque (`file://`) dans Chrome et Firefox : ouverture, reconnaissance, noms retenus, exports, copie. Firefox n'a pas de sélecteur de fichiers remplaçables : « Enregistrer une copie » seulement.
* Vite + TypeScript + Vue 3 ; ni Bootstrap, ni panzoom, ni file-saver (zoom écrit pour l'outil, téléchargement natif). TypeScript 5 (vue-tsc ne fonctionne pas encore avec TypeScript 7).
* `src/domain/` : orientation, date du cliché, taille d'un cadre posé d'un clic et géométrie de son ajustement, numérotation par rangs (chaînage, voir « Calcul des rangs »), renumérotation, fusion, noms déjà saisis ; `src/state/session.ts` : la photo ouverte, dans le repère de l'image affichée ; `src/io/files.ts` : ouverture et enregistrement ; `src/detection/` : reconnaissance des visages (TensorFlow.js, BlazeFace ; `server.ts` : détection par le serveur, en ligne) ; `src/online.ts` : déclaration de la version en ligne ; `src/consultation/` : consultation par un lien (relais, planche, écrans du visiteur, fabrication du lien) ; `src/state/autoFrame.ts` : ajustement du cadre et détection de tous les visages ; `src/io/exports.ts` : dessin des exports (canevas du navigateur), `src/domain/caption.ts` : contenu et découpage de la légende ; `src/ui/` : écrans.
* `src/metadata/` : lecture et écriture (JPEG, PNG, XMP, EXIF en lecture seule) ; `readPhoto()`, `writePhoto()`, `readMetadataBlocks()` (les seuls blocs XMP, consultation).
* Tests (Vitest) sur des photos synthétiques (`tests/fixtures/make-fixtures.sh` ; aucune photo réelle dans le dépôt) ; chaque fichier écrit est relu par **exiftool**, contrôle indépendant de notre propre lecture.
* Développement dans Docker (`bin/npm`, image `docker/Dockerfile` : Node et exiftool) : `bin/npm install`, `bin/npm test`, `bin/npm run type-check`, `bin/npm run dev` (http://localhost:5174, le port 5173 étant celui de ninapsy).

## Réalisation

1. Lecture et écriture des métadonnées — **fait**.
2. Visionneuse : zoom, aperçu, saisie en série, liste, ajout et tracé, fusion avec une autre photo — **fait** (branche `feat/lot2-visionneuse`) ; essayé dans Chrome sur une photo de 200 visages, sauf « Enregistrer » (remplacement du fichier), à essayer à la main.
3. Renuméroter et aperçu des rangs — **fait** (branche `feat/lot3-renumerotation`) ; reste l'essai sur de vraies photos (en réserve : tracer soi-même la ligne d'un rang).
4. Exports — **fait** (branche `feat/lot4-exports`).
5. Téléphone — **fait** (branche `feat/lot5-telephone`, partie de `feat/taille-voisins`) ; essayé sur un vrai téléphone le 30/11
6. Fichier unique — **fait** (branche `feat/lot6-fichier-unique` ; l'ancienne version de `dist/` est remplacée).
7. Version en ligne, servie par faceDetector — **fait** (branche `outil-en-ligne`, 01/12/2026) ; la sortie XMP et la numérotation de faceDetector, prévues d'abord, sont abandonnées : il ne fait plus que détecter.
8. Consultation par un lien — **fait** (branche `feat/consultation`, 14/12/2026), avec le relais de faceDetector.

## Évolutions envisagées

* **Noms déjà saisis** : ils sont gardés dans le stockage local du navigateur (`localStorage`, clé `photos-de-groupe.noms`, 2 000 noms au plus), propres à chaque navigateur et à chaque profil, et la version en ligne a sa propre liste. Prévoir de les vider, d'oublier une proposition (faute de frappe) et de les transférer (export et import d'un fichier). Seuil de 30 % pour « Ajouter les visages d'une autre photo » et affichage par défaut (« Cadres » sur ordinateur, « Aucun » sur téléphone) : à revoir à l'usage.

## Comportement des autres logiciels

Constaté avec **digiKam 7.9** (30/11/2026) :
* renommer un visage réécrit toutes les régions depuis sa base (ordre alphabétique, plus de décimales) : ce qu'il ne connaît pas dans une région est perdu, mais une propriété inconnue au niveau de la photo est conservée (d'où la liste de l'outil à ce niveau) ;
* il écrit aussi les visages au format Microsoft, ne met pas à jour la liste des personnes représentées, et inscrit comme date du cliché la date à laquelle il a découvert la photo quand elle n'en a pas ;
* il ne lit pas le XMP étendu ;
* il exprime les zones dans le repère de l'image enregistrée, avant orientation.

À vérifier : Lightroom et Immich ; si digiKam conserve le XMP étendu quand il réécrit une photo.
