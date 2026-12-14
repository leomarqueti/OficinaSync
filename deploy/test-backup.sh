#!/usr/bin/env bash
# Teste do backup.sh sem servidor: docker e curl falsos no PATH.
# Rodar: bash deploy/test-backup.sh
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_SH="$HERE/backup.sh"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

FAILS=0
pass() { echo "  ok   - $1"; }
fail() { echo "  FAIL - $1"; FAILS=$((FAILS + 1)); }
assert_eq() { if [ "$2" = "$3" ]; then pass "$1"; else fail "$1 (esperado '$3', veio '$2')"; fi; }
assert_contains() { if grep -q -- "$3" <<<"$2"; then pass "$1"; else fail "$1 (não achei '$3')"; fi; }

mkdir -p "$T/bin" "$T/repo"
cat >"$T/bin/docker" <<'EOF'
#!/usr/bin/env bash
echo "docker $*" >> "$FAKE_LOG"
case "$*" in
  *" exec "*) [ "${FAKE_BACKUP:-ok}" = "ok" ] || exit 1 ;;
  "cp "*) for last; do :; done
          if [ "${FAKE_EMPTY:-no}" = "yes" ]; then : >"$last"; else echo "conteudo do banco" >"$last"; fi ;;
esac
exit 0
EOF
cat >"$T/bin/curl" <<'EOF'
#!/usr/bin/env bash
echo "curl $*" >> "$FAKE_LOG"
exit 0
EOF
chmod +x "$T/bin/docker" "$T/bin/curl"
export PATH="$T/bin:$PATH"
export FAKE_LOG="$T/calls.log"
: >"$FAKE_LOG"

D="$T/backups/diario"
run_backup() { REPO_DIR="$T/repo" BACKUP_DIR="$T/backups" LOCK_WAIT=1 bash "$BACKUP_SH" 2>&1; }
count() { find "$D" -name 'oficinasync_*.bak.gz' 2>/dev/null | wc -l | tr -d ' '; }

echo "1) backup ok"
OUT="$(run_backup)"; CODE=$?
assert_eq "sai com 0" "$CODE" "0"
assert_eq "gerou 1 .bak.gz" "$(count)" "1"
assert_eq "não sobrou .bak sem compactar" "$(find "$D" -name '*.bak' | wc -l | tr -d ' ')" "0"
assert_eq "o .gz abre e tem o conteúdo" "$(zcat "$D"/oficinasync_*.bak.gz)" "conteudo do banco"
assert_contains "sqlcmd com -b" "$(grep sqlcmd "$FAKE_LOG" | head -1)" " -b "
assert_eq "sem BACKUP_PING_URL não chama curl" "$(grep -c '^curl' "$FAKE_LOG")" "0"

echo "2) BACKUP DATABASE falha"
rm -rf "$D"
OUT="$(FAKE_BACKUP=fail run_backup)"; CODE=$?
assert_eq "sai com erro" "$([ "$CODE" -ne 0 ] && echo yes || echo no)" "yes"
assert_eq "não deixou arquivo" "$(find "$D" -type f 2>/dev/null | wc -l | tr -d ' ')" "0"
assert_contains "diz o que falhou" "$OUT" "BACKUP DATABASE falhou"

echo "3) arquivo vazio conta como falha"
OUT="$(FAKE_EMPTY=yes run_backup)"; CODE=$?
assert_eq "sai com erro" "$([ "$CODE" -ne 0 ] && echo yes || echo no)" "yes"
assert_eq "não deixou arquivo" "$(find "$D" -type f 2>/dev/null | wc -l | tr -d ' ')" "0"

echo "4) mantém só os 14 mais recentes, sem tocar nos backups do deploy"
mkdir -p "$D"
for i in $(seq -w 1 20); do : >"$D/oficinasync_202001${i}_000000.bak.gz"; done
: >"$T/backups/oficinasync_20200101_000000.bak"
OUT="$(run_backup)"; CODE=$?
assert_eq "sai com 0" "$CODE" "0"
assert_eq "sobraram 14" "$(count)" "14"
assert_eq "o mais antigo saiu" "$([ -e "$D/oficinasync_20200101_000000.bak.gz" ] && echo existe || echo removido)" "removido"
assert_eq "backup do deploy intacto" "$([ -e "$T/backups/oficinasync_20200101_000000.bak" ] && echo existe || echo removido)" "existe"

echo "5) avisa o monitor quando BACKUP_PING_URL está definido"
: >"$FAKE_LOG"
OUT="$(BACKUP_PING_URL=https://ping.exemplo/abc run_backup)"; CODE=$?
assert_eq "sai com 0" "$CODE" "0"
assert_contains "chamou o endereço" "$(cat "$FAKE_LOG")" "curl .*https://ping.exemplo/abc"

echo "5b) lê o BACKUP_PING_URL do .env.production"
: >"$FAKE_LOG"
printf 'SA_PASSWORD=x\nBACKUP_PING_URL="https://ping.exemplo/do-env"\r\n' >"$T/repo/.env.production"
OUT="$(run_backup)"; CODE=$?
assert_eq "sai com 0" "$CODE" "0"
assert_contains "chamou o endereço do arquivo" "$(cat "$FAKE_LOG")" "curl .*https://ping.exemplo/do-env$"
rm -f "$T/repo/.env.production"

echo "6) falha não avisa o monitor"
: >"$FAKE_LOG"
OUT="$(FAKE_BACKUP=fail BACKUP_PING_URL=https://ping.exemplo/abc run_backup)"; CODE=$?
assert_eq "não chamou o endereço" "$(grep -c '^curl' "$FAKE_LOG")" "0"

echo "7) espera o deploy terminar (trava compartilhada)"
if command -v flock >/dev/null 2>&1; then
  exec 8>/tmp/oficinasync-deploy.lock
  flock -n 8
  OUT="$(run_backup)"; CODE=$?
  assert_eq "com deploy rodando, desiste com erro" "$([ "$CODE" -ne 0 ] && echo yes || echo no)" "yes"
  assert_contains "explica" "$OUT" "deploy está rodando"
  flock -u 8
else
  echo "  (sem flock nesta máquina, pulado)"
fi

echo
if [ "$FAILS" -eq 0 ]; then echo "TUDO OK"; else echo "$FAILS falha(s)"; exit 1; fi
