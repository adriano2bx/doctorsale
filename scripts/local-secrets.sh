#!/usr/bin/env sh
# Gera os segredos locais em secrets/ (fora do Git). Não sobrescreve arquivos existentes.
# Imprime apenas nomes e situação, nunca valores.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/secrets"
umask 077
mkdir -p "$DIR"
chmod 700 "$DIR"
for name in postgres_password db_migrator_password db_app_password seed_password login_throttle_key; do
  f="$DIR/$name.txt"
  if [ -s "$f" ]; then
    echo "mantido: secrets/$name.txt"
  else
    if [ "$name" = login_throttle_key ]; then
      openssl rand -hex 32 > "$f"
    else
      openssl rand -hex 24 > "$f"
    fi
    echo "criado: secrets/$name.txt"
  fi
  chmod 600 "$f"
done
