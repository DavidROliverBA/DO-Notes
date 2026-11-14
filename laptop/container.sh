#!/usr/bin/env bash
# DO Notes on a Mac with Apple's `container` (github.com/apple/container) instead of Docker.
# The same two parts as compose.yaml: Postgres 18 with pgvector, and the app on http://localhost:8070.
#
#   ./container.sh build             build the app image from this repository
#   ./container.sh restore <tgz>     load a database volume archive (a tar of /var/lib/postgresql)
#   ./container.sh db | app          run one part in the foreground (what launchd runs)
#   ./container.sh install-launchd   start both at login and keep them running
#   ./container.sh uninstall-launchd stop them and remove the launchd jobs (data is kept)
#   ./container.sh status
#
# Apple container has no Compose and no service names between containers, so `app` looks up the
# database container's address each time it starts. Ollama on the Mac is reached through the
# bridge address 192.168.64.1 (the AI gateway's forwarder listens there).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
[ -f "$HERE/.env" ] && set -a && . "$HERE/.env" && set +a

IMAGE="${COMMONPLACE_IMAGE:-commonplace:laptop}"
DB_IMAGE="pgvector/pgvector:pg18"
VOLUME="commonplace-laptop-data"
PORT="${COMMONPLACE_PORT:-8070}"
FOLDERS="${COMMONPLACE_FOLDERS:-$HOME/Commonplace}"
LABEL_DB="app.donotes.laptop.db"
LABEL_APP="app.donotes.laptop.app"
LOGS="$HOME/Library/Logs/donotes-laptop"

db_ip() { container inspect commonplace-db 2>/dev/null | bun -e 'const j=JSON.parse(await Bun.stdin.text()); const n=(j[0]?.networks??j[0]?.status?.networks??[])[0]; console.log(String(n?.address??n?.ipv4Address??"").split("/")[0])'; }

case "${1:-}" in
  build)
    container build -t "$IMAGE" "$HERE/.." ;;
  restore)
    [ -f "${2:-}" ] || { echo "Usage: ./container.sh restore <volume.tgz>" >&2; exit 1; }
    container volume inspect "$VOLUME" >/dev/null 2>&1 && { echo "Volume $VOLUME already exists; delete it first (container volume delete $VOLUME)." >&2; exit 1; }
    container volume create "$VOLUME" >/dev/null
    # --numeric-owner keeps the files owned by the image's postgres user (uid 999).
    container run --rm -v "$VOLUME":/v -v "$(cd "$(dirname "$2")" && pwd)":/in:ro "$DB_IMAGE" \
      sh -c "tar --numeric-owner -xzpf /in/$(basename "$2") -C /v && ls /v"
    echo "Restored into $VOLUME" ;;
  db)
    container rm commonplace-db >/dev/null 2>&1 || true
    exec container run --rm --name commonplace-db -v "$VOLUME":/var/lib/postgresql \
      -e POSTGRES_USER=commonplace -e POSTGRES_PASSWORD=commonplace -e POSTGRES_DB=commonplace "$DB_IMAGE" ;;
  app)
    # Wait for the database container and its address.
    ip=""; for _ in $(seq 1 60); do ip="$(db_ip || true)"; [ -n "$ip" ] && container exec commonplace-db pg_isready -U commonplace -d commonplace >/dev/null 2>&1 && break; ip=""; sleep 2; done
    [ -n "$ip" ] || { echo "Database container not ready" >&2; exit 1; }
    container rm commonplace-app >/dev/null 2>&1 || true
    mkdir -p "$FOLDERS"
    exec container run --rm --name commonplace-app -p "127.0.0.1:$PORT:3000" -v "$FOLDERS":/folders \
      -e DATABASE_URL="postgres://commonplace:commonplace@$ip:5432/commonplace" -e PORT=3000 \
      -e SECRETS_KEY="${SECRETS_KEY:-}" -e ALLOW_SIGNUP="${ALLOW_SIGNUP:-false}" -e TIME_ZONE="${TIME_ZONE:-Europe/London}" \
      -e DB_DISK_GB="${DB_DISK_GB:-20}" -e EMBEDDING_PROVIDER="${EMBEDDING_PROVIDER:-hash}" \
      -e RELAX_API_KEY="${RELAX_API_KEY:-}" -e VOYAGE_API_KEY="${VOYAGE_API_KEY:-}" \
      -e OLLAMA_URL="${OLLAMA_URL:-http://192.168.64.1:11434}" -e FOLDERS_ROOT=/folders -e CLOUD_LINK=true \
      -e FOLDERS_LABEL="${COMMONPLACE_FOLDERS_LABEL:-~/Commonplace}" -e CONNECTIONS_ALLOW_LOCAL=true "$IMAGE" ;;
  install-launchd)
    mkdir -p "$LOGS" "$HOME/Library/LaunchAgents"
    # launchd jobs may not read ~/Documents, ~/Desktop or iCloud Drive (macOS privacy rules), where a
    # clone often lives, so they run a copy of this script and .env from Application Support.
    # Run install-launchd again after changing either.
    RUN="$HOME/Library/Application Support/donotes-laptop"
    mkdir -p "$RUN" && chmod 700 "$RUN"
    cp "$HERE/container.sh" "$RUN/container.sh" && chmod 755 "$RUN/container.sh"
    if [ -f "$HERE/.env" ]; then cp "$HERE/.env" "$RUN/.env" && chmod 600 "$RUN/.env"; fi
    for part in db app; do
      label="$LABEL_DB"; [ "$part" = app ] && label="$LABEL_APP"
      plist="$HOME/Library/LaunchAgents/$label.plist"
      cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$label</string>
  <key>ProgramArguments</key><array><string>$RUN/container.sh</string><string>$part</string></array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$HOME/.bun/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>StandardOutPath</key><string>$LOGS/$part.log</string>
  <key>StandardErrorPath</key><string>$LOGS/$part.log</string>
</dict></plist>
EOF
      launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
      for _ in $(seq 1 20); do launchctl print "gui/$(id -u)/$label" >/dev/null 2>&1 || break; sleep 0.5; done
      launchctl bootstrap "gui/$(id -u)" "$plist"
      echo "Loaded $label"
    done ;;
  uninstall-launchd)
    for label in "$LABEL_APP" "$LABEL_DB"; do
      launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
      rm -f "$HOME/Library/LaunchAgents/$label.plist"
    done
    container stop commonplace-app commonplace-db >/dev/null 2>&1 || true
    echo "Stopped; the volume $VOLUME is kept." ;;
  status)
    container ls --all 2>/dev/null | grep -E 'NAME|commonplace' || true
    curl -fsS "http://localhost:$PORT/health" >/dev/null 2>&1 && echo "Healthy at http://localhost:$PORT" || echo "Not answering on http://localhost:$PORT" ;;
  *)
    sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//' ;;
esac
