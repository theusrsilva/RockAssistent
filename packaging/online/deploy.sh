#!/usr/bin/env bash
# Atualiza o RockAssistent online nesta VPS. Quem chama é o job deploy-online da tag; à mão, também dá:
#   ./deploy.sh <versão> <pasta com image.tar.gz e docker-compose.yml>
#
# Guarda uma cópia dos dados antes de trocar. Se a versão nova não responder, volta a anterior com os dados de antes.
set -euo pipefail

VERSION=${1:?versão}
INCOMING=$(cd "${2:?pasta com a versão nova}" && pwd)
ROOT=${ROCK_ROOT:-/opt/rockassistent}
KEEP_BACKUPS=10
WAIT=${ROCK_WAIT:-120}
VOLUME=rockassistent-data
IMAGE=rockassistent-online

[[ $VERSION =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ ]] || { echo "versão inválida: $VERSION" >&2; exit 2; }
cd "$ROOT"
[[ -f .env ]] && grep -qE '^GATE_SECRET=.{32,}' .env || {
  echo "Falta $ROOT/.env com GATE_SECRET (32 caracteres ou mais). Veja docs/vps.md." >&2; exit 2; }

exec 9> .deploy.lock
flock -n 9 || { echo "já há uma atualização em andamento" >&2; exit 3; }

set_version() {
  if grep -q '^ROCK_VERSION=' .env; then sed -i "s/^ROCK_VERSION=.*/ROCK_VERSION=$1/" .env; else printf '\nROCK_VERSION=%s\n' "$1" >> .env; fi
}
up() { docker compose up -d --wait --wait-timeout "$WAIT"; }
# Mexe no volume com a própria imagem: a VPS não precisa ter mais nada instalado.
in_volume() { docker run --rm --user 0 --network none --entrypoint sh -v "$VOLUME:/data" -v "$ROOT/backups:/backups" "$IMAGE:$1" -c "$2"; }

echo "==> imagem $VERSION"
docker load -i "$INCOMING/image.tar.gz"
docker image inspect "$IMAGE:$VERSION" > /dev/null

previous=$(sed -n 's/^ROCK_VERSION=//p' .env)
mkdir -p backups && chmod 700 backups
backup=""
if [[ -n $previous ]]; then
  echo "==> parando a $previous e copiando os dados"
  cp docker-compose.yml docker-compose.previous.yml
  docker compose stop
  backup="$(date -u +%Y%m%d-%H%M%S)-$previous.tar.gz"
  if ! in_volume "$VERSION" "tar -C /data --exclude=./logs -czf /backups/$backup ."; then
    echo "a cópia dos dados falhou: nada foi trocado" >&2
    up
    exit 1
  fi
fi

echo "==> subindo a $VERSION"
cp "$INCOMING/docker-compose.yml" docker-compose.yml
set_version "$VERSION"
if up; then
  # Fica com a imagem de agora e a anterior.
  docker image ls "$IMAGE" --format '{{.Tag}}' | grep -vxF -e "$VERSION" -e "${previous:-$VERSION}" | sed "s/^/$IMAGE:/" | xargs -r docker rmi || true
  in_volume "$VERSION" "cd /backups && ls -1 | sort -r | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm --"
  echo "==> RockAssistent $VERSION no ar"
  exit 0
fi

echo "==> a $VERSION não respondeu" >&2
docker compose logs --tail 60 >&2 || true
docker compose down || true
if [[ -n $previous ]]; then
  echo "==> voltando para a $previous com os dados de antes" >&2
  mv docker-compose.previous.yml docker-compose.yml
  set_version "$previous"
  in_volume "$previous" "find /data -mindepth 1 -maxdepth 1 ! -name logs -exec rm -rf {} + && tar -C /data -xzf /backups/$backup"
  up && echo "==> a $previous voltou" >&2
fi
exit 1
