#!/usr/bin/env bash
# Build + testes do TradeRock. Roda no CI dentro da imagem do .devcontainer e localmente.
#
# Por padrão é o modo rápido: cada parte guarda uma "impressão digital" dos arquivos de que depende
# (~/.cache/traderock/ci-stamps) e é pulada quando nada dela mudou desde a última vez que passou; worker,
# pokeldn e .NET rodam em paralelo. `scripts/ci.sh --full` roda tudo, sempre (o CI do GitHub usa o --full).
set -euo pipefail
cd "$(dirname "$0")/.."

FULL=0
for arg in "$@"; do
  case $arg in
    --full) FULL=1 ;;
    *) echo "uso: scripts/ci.sh [--full]" >&2; exit 2 ;;
  esac
done

STAMPS="${XDG_CACHE_HOME:-$HOME/.cache}/traderock/ci-stamps"
mkdir -p "$STAMPS"
# Impressões de worktrees diferentes não se misturam.
REPO_KEY=$(pwd -P | sha256sum | cut -c1-12)

# Impressão digital dos arquivos (pathspecs do git): o índice, o que mudou fora dele e os arquivos novos, mais o
# estado dos submódulos. Arquivos fora do git (gerados) entram pelo nome com "file:" (conteúdo) ou "exists:" (só se
# existem: o que a própria parte gera, para não rodar de novo só porque ela o regravou).
fingerprint() {
  local specs=() files=()
  for p in "$@"; do
    if [[ $p == file:* ]]; then files+=("${p#file:}")
    elif [[ $p == exists:* ]]; then files+=("?${p#exists:}")
    else specs+=("$p"); fi
  done
  {
    if ((${#specs[@]})); then
      git ls-files -s -- "${specs[@]}"
      git diff --no-ext-diff --submodule=diff -- "${specs[@]}"
      git ls-files -o --exclude-standard -z -- "${specs[@]}" | xargs -0 -r sha256sum
    fi
    for f in "${files[@]}"; do
      if [[ $f == \?* ]]; then f=${f#\?}; [[ -e $f ]] && echo "exists $f" || echo "missing $f"; continue; fi
      if [[ -d $f ]]; then find "$f" -type f -print0 | sort -z | xargs -0 -r sha256sum
      elif [[ -e $f ]]; then sha256sum "$f"
      else echo "missing $f"; fi
    done
  } | sha256sum | cut -c1-64
}

# fresh NOME IMPRESSÃO: 0 se a parte já passou com essa impressão (e não é --full).
fresh() { [[ $FULL == 0 && -f $STAMPS/$REPO_KEY-$1 && $(cat "$STAMPS/$REPO_KEY-$1") == "$2" ]]; }
mark() { echo "$2" > "$STAMPS/$REPO_KEY-$1"; }

# step NOME "TÍTULO" IMPRESSÃO comando...: roda (ou pula) e grava a impressão se passou.
step() {
  local name=$1 title=$2 fp=$3; shift 3
  echo "::group::$title"
  if fresh "$name" "$fp"; then
    echo "sem mudanças desde a última vez que passou: pulado (--full roda)"
  else
    "$@"
    mark "$name" "$fp"
  fi
  echo "::endgroup::"
}

dex() {
  python3 -m unittest discover -s scripts/tests -t scripts
  python3 -I scripts/build-dex.py
  python3 -I scripts/fetch-item-sprites.py --check
}
step dex "Pokédex offline (scripts/build-dex.py)" \
  "$(fingerprint scripts/build-dex.py scripts/build-competitive.py scripts/build-items.py scripts/fetch-item-sprites.py scripts/itemdata scripts/tests assets/sprites/items exists:assets/data/dex.sqlite)" dex

step guides "Guias (scripts/check-guides.py --strict)" \
  "$(fingerprint scripts/check-guides.py content assets/data)" python3 -I scripts/check-guides.py --strict

echo "::group::Nomes que só mudam em maiúsculas (o macOS e o Windows não diferenciam)"
# Ex.: RegionMap.tsx e regionMap.ts: no Mac, "./regionMap" e "./RegionMap" viram o mesmo arquivo.
dups=$(git ls-files | sed -E 's/\.(tsx?|jsx?)$//' | sort -u | awk '{ k = tolower($0); if (k in seen) print seen[k] " / " $0; else seen[k] = $0 }')
if [[ -n $dups ]]; then echo "$dups" >&2; exit 1; fi
echo "::endgroup::"

# O node_modules só é refeito quando o package-lock.json muda.
npm_install() { (cd frontend && npm ci); }
step npm "Frontend: dependências (npm ci)" "$(fingerprint frontend/package-lock.json file:frontend/node_modules/.package-lock.json)" npm_install
# A impressão do npm muda com o próprio npm ci (o .package-lock.json): grava a de depois.
mark npm "$(fingerprint frontend/package-lock.json file:frontend/node_modules/.package-lock.json)"

frontend() { (cd frontend && npm run typecheck && npm test && npm run build); }
WWW=app/TradeRock.App/wwwroot
step frontend "Frontend: typecheck, testes e build" \
  "$(fingerprint frontend ':!frontend/node_modules' content assets/data/items "exists:$WWW/index.html")" frontend

# Daqui em diante, partes independentes em paralelo; a saída de cada uma aparece inteira quando ela termina.
LOGS=$(mktemp -d)
trap 'rm -rf "$LOGS"' EXIT
pids=() names=()
start() {
  local name=$1; shift
  ( step "$@" ) > "$LOGS/$name.log" 2>&1 &
  pids+=($!) names+=("$name")
}

start worker worker "Worker (Python)" "$(fingerprint worker)" \
  python3 -m unittest discover -s worker/tests -t worker
start pokeldn pokeldn "pokeldn (testes offline com os patches, D21)" \
  "$(fingerprint engines/pokeldn engines/patches scripts/pokeldn scripts/stage-pokeldn.sh scripts/test-pokeldn.sh \
      catalog/gifts.json catalog/raids.json assets/raid-events)" scripts/test-pokeldn.sh
dotnet_all() {
  dotnet build TradeRock.slnx -c Release
  dotnet test --solution TradeRock.slnx -c Release --no-build
}
# O .NET lê quase o repositório todo (dados, guias, catálogos, sprites); fora ficam só os docs, os .md da raiz, o código do frontend
# (entra pelo wwwroot gerado) e o worker.
start dotnet dotnet ".NET build e testes" \
  "$(fingerprint . ':!docs' ':!/*.md' ':!frontend' ':!worker' file:$WWW file:assets/data/dex.sqlite)" dotnet_all

failed=0
for i in "${!pids[@]}"; do
  if wait "${pids[$i]}"; then cat "$LOGS/${names[$i]}.log"
  else
    cat "$LOGS/${names[$i]}.log"
    echo "::error::${names[$i]} falhou" >&2
    failed=1
  fi
done
exit $failed
