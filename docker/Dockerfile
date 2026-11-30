# Image de développement : Node et exiftool (contrôle indépendant des métadonnées écrites, dans les tests)
FROM node:24-trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends libimage-exiftool-perl \
 && rm -rf /var/lib/apt/lists/*
USER node
