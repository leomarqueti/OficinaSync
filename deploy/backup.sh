#!/usr/bin/env bash
# Backup diário do banco do OficinaSync (roda sozinho na VPS pelo cron).
#
# Instalar uma vez só (DEPLOY.md, seção 11):
#   sudo cp /opt/oficinasync/deploy/oficinasync-backup.cron /etc/cron.d/oficinasync-backup
# Rodar à mão a qualquer hora:
#   sudo /opt/oficinasync/deploy/backup.sh
#
# O que faz:
#   1. espera um deploy em andamento terminar (mesma trava do deploy.sh, os dois usam o mesmo arquivo
#      temporário dentro do container do banco);
#   2. BACKUP DATABASE dentro do container, copia pra fora e compacta (.bak.gz);
#   3. confere que o arquivo não está vazio;
#   4. apaga os mais antigos, mantendo os KEEP_DAYS últimos;
#   5. se BACKUP_PING_URL estiver definido (no ambiente ou numa linha BACKUP_PING_URL=... do
#      .env.production da raiz), avisa esse endereço (monitor "deu certo hoje?").
#
# Os backups ficam numa pasta própria (diario/), separada dos backups que o deploy.sh faz,
# pra a limpeza de um nunca apagar os do outro.
#
# ATENÇÃO: isto protege contra erro no banco, não contra perder o disco da VPS inteira.
# Para isso, copie a pasta pra fora da VPS de vez em quando (DEPLOY.md, seção 11.3).
# Só o banco: fotos e vídeos (volume do MinIO) não entram aqui.
#
# Variáveis (todas opcionais): REPO_DIR, BACKUP_DIR, KEEP_DAYS, BACKUP_PING_URL, LOCK_WAIT.

set -euo pipefail

log() { echo "[backup $(date '+%Y-%m-%d %H:%M:%S')] $*"; }

main() {
  local repo_dir="${REPO_DIR:-/opt/oficinasync}"
  local backup_dir="${BACKUP_DIR:-/opt/oficinasync-backups}/diario"
  local keep="${KEEP_DAYS:-14}"
  local lock_wait="${LOCK_WAIT:-1800}"
  local compose=(docker compose -f docker-compose.prod.yml --env-file .env.production)

  cd "$repo_dir"

  if command -v flock >/dev/null 2>&1; then
    exec 9>/tmp/oficinasync-deploy.lock
    flock -w "$lock_wait" 9 || { log "ERRO: um deploy está rodando há muito tempo; backup não feito."; exit 1; }
  fi

  mkdir -p "$backup_dir"
  local stamp file
  stamp="$(date +%Y%m%d_%H%M%S)"
  file="$backup_dir/oficinasync_${stamp}.bak"

  log "Backup do banco em $file.gz"
  # SC2016: o $SA_PASSWORD é do ambiente do CONTAINER, por isso as aspas simples (expande lá dentro).
  # shellcheck disable=SC2016
  "${compose[@]}" exec -T sqlserver bash -c \
    '/opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P "$SA_PASSWORD" -C -b -Q "BACKUP DATABASE [oficinasync] TO DISK = N'\''/var/opt/mssql/oficinasync_backup.bak'\'' WITH INIT, FORMAT"' \
    >/dev/null \
    || { log "ERRO: o BACKUP DATABASE falhou."; exit 1; }

  docker cp oficinasync-db:/var/opt/mssql/oficinasync_backup.bak "$file" \
    || { rm -f "$file"; log "ERRO: não consegui copiar o backup pra fora do container."; exit 1; }

  if [ ! -s "$file" ]; then
    rm -f "$file"
    log "ERRO: o arquivo de backup saiu vazio."
    exit 1
  fi

  gzip -f "$file" || { log "ERRO: não consegui compactar $file."; exit 1; }
  log "OK: $(du -h "$file.gz" | cut -f1) em $file.gz"

  rotate "$backup_dir" "$keep"

  local ping="${BACKUP_PING_URL:-}"
  if [ -z "$ping" ] && [ -f .env.production ]; then
    ping="$(grep -E '^BACKUP_PING_URL=' .env.production | tail -1 | cut -d= -f2- | tr -d '\r"'"'"' ' || true)"
  fi
  if [ -n "$ping" ]; then
    curl -fsS --max-time 10 --retry 3 "$ping" >/dev/null 2>&1 \
      || log "Aviso: backup feito, mas não consegui avisar o monitor."
  fi
}

rotate() { # $1 = diretório, $2 = quantos manter
  local dir="$1" keep="$2" old
  # shellcheck disable=SC2012  # os nomes são só os nossos (oficinasync_AAAAMMDD_HHMMSS.bak.gz)
  old="$(ls -1 "$dir"/oficinasync_*.bak.gz 2>/dev/null | sort | head -n "-$keep" || true)"
  if [ -n "$old" ]; then
    # shellcheck disable=SC2086
    rm -f -- $old
  fi
}

main "$@"
