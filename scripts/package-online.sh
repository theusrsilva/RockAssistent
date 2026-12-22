#!/usr/bin/env bash
# RockAssistent online (D47): compila o app e monta a imagem Docker da VPS.
#   scripts/package-online.sh app <versão>     compila em build/online/app (precisa do .NET e do Node)
#   scripts/package-online.sh image <versão>   monta, testa e salva build/online/deploy/ (precisa do Docker)
# No CI, a primeira parte roda na imagem de build e a segunda no runner.
set -euo pipefail
cd "$(dirname "$0")/.."

PART=${1:-}
VERSION=${2:-}
VERSION=${VERSION#v}
OUT=build/online
IMAGE=rockassistent-online:$VERSION
[[ $PART =~ ^(app|image)$ && $VERSION =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$ ]] || { sed -n '3,4p' "$0" >&2; exit 2; }

if [[ $PART == app ]]; then
  rm -rf "$OUT"
  mkdir -p "$OUT"
  python3 -I scripts/build-dex.py
  dotnet publish app/TradeRock.App -c Release -r linux-x64 --no-self-contained \
    -p:BuildFrontend=true -p:Version="$VERSION" -p:DebugType=none -p:DebugSymbols=false -o "$OUT/app" --nologo -v quiet
  exit
fi

cp packaging/online/Dockerfile "$OUT/Dockerfile"
docker build -t "$IMAGE" "$OUT"

echo "==> fumaça"
# Sem o segredo, não pode abrir.
if docker run --rm "$IMAGE" > /dev/null 2>&1; then echo "abriu sem o segredo" >&2; exit 1; fi
secret=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')
container=$(docker run -d --read-only --tmpfs /tmp --cap-drop ALL -v /data -e Server__GateSecret="$secret" "$IMAGE")
trap 'docker rm -fv "$container" > /dev/null' EXIT
for _ in $(seq 60); do
  state=$(docker inspect -f '{{.State.Health.Status}}' "$container")
  [[ $state == healthy ]] && break
  sleep 1
done
[[ $state == healthy ]] || { docker logs "$container" >&2; echo "a imagem não respondeu" >&2; exit 1; }
[[ "$(docker exec "$container" dotnet /app/traderock.dll --version)" == "RockAssistent $VERSION" ]] || { echo "versão não confere" >&2; exit 1; }

echo "==> pacote"
rm -rf "$OUT/deploy"
mkdir -p "$OUT/deploy"
cp packaging/online/docker-compose.yml packaging/online/deploy.sh "$OUT/deploy/"
docker save "$IMAGE" | gzip > "$OUT/deploy/image.tar.gz"
ls -lh "$OUT/deploy"
