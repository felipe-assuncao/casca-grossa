#!/usr/bin/env bash
# Copia o banco e as fotos da nuvem para fora do projeto. Uso: npm run backup
# Precisa do Docker aberto e do projeto ligado (npx supabase link). A cópia tem dados pessoais: não publique.
set -euo pipefail
cd "$(dirname "$0")/.."
dir="${1:-../backups/$(date +%Y-%m-%d-%H%M)}"
mkdir -p "$dir"; chmod 700 "$(dirname "$dir")" "$dir"
npx supabase db dump --remote -f "$dir/estrutura.sql" </dev/null
npx supabase db dump --remote --data-only --use-copy -s public,auth,storage -f "$dir/dados.sql" </dev/null
npx supabase storage cp -r ss:///photos "$dir/fotos" --remote --experimental --jobs 4 </dev/null >/dev/null
test -s "$dir/estrutura.sql" && test -s "$dir/dados.sql"
echo "Cópia pronta em $dir: $(grep -c '^COPY' "$dir/dados.sql") tabelas, $(find "$dir/fotos" -type f | wc -l | tr -d ' ') fotos."
