# Image du moteur NEXUS. Contexte de build : le dossier /engine.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Utilisateur sans privilèges : le moteur ne tourne jamais en root.
RUN useradd --create-home --uid 10001 nexus

COPY pyproject.toml ./
COPY src ./src
RUN pip install .

USER nexus

ENTRYPOINT ["nexus-engine"]
