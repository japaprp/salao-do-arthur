#!/usr/bin/env bash
set -euo pipefail

component="${1:?Usage: production-release.sh <backend|web> <release-id> <artifact-path>}"
release_id="${2:?Usage: production-release.sh <backend|web> <release-id> <artifact-path>}"
artifact_path="${3:?Usage: production-release.sh <backend|web> <release-id> <artifact-path>}"
app_root="${APP_ROOT:-/var/www/salao}"
shared_root="${app_root}/shared"

case "${component}" in
  backend)
    service_name="salao-backend"
    healthcheck_url="http://127.0.0.1:3100/api/health/ready"
    env_file="${shared_root}/backend.env"
    ;;
  web)
    service_name="salao-web"
    healthcheck_url="http://127.0.0.1:3001/"
    env_file="${shared_root}/web.env"
    ;;
  *)
    echo "Componente invalido: ${component}" >&2
    exit 1
    ;;
esac

component_root="${app_root}/${component}"
releases_dir="${component_root}/releases"
current_link="${component_root}/current"
release_dir="${releases_dir}/${release_id}"
previous_target=""

validate_backend_migration_approval() {
  if [ "${DATABASE_MIGRATION_APPROVED:-false}" != "true" ]; then
    echo "Migração bloqueada: database_migration_approved precisa ser true." >&2
    exit 1
  fi
  if [ "${BACKUP_RESTORE_VERIFIED:-false}" != "true" ]; then
    echo "Migração bloqueada: confirme que o backup foi restaurado e verificado." >&2
    exit 1
  fi
  if [[ ! "${DATABASE_TARGET:-}" =~ ^[A-Za-z0-9.-]+(:[0-9]+)?/[A-Za-z0-9_-]+$ ]]; then
    echo "Migração bloqueada: DATABASE_TARGET deve ser host[:porta]/database, sem credenciais." >&2
    exit 1
  fi
  if [[ ! "${BACKUP_REFERENCE:-}" =~ ^[A-Za-z0-9._-]+$ ]]; then
    echo "Migração bloqueada: BACKUP_REFERENCE deve ser apenas o nome do arquivo." >&2
    exit 1
  fi

  backup_dir="${shared_root}/backups"
  backup_file="${backup_dir}/${BACKUP_REFERENCE}"
  if [ ! -s "${backup_file}" ] || [ ! -s "${backup_file}.sha256" ]; then
    echo "Migração bloqueada: backup e checksum devem existir em ${backup_dir}." >&2
    exit 1
  fi
  (
    cd "${backup_dir}"
    sha256sum -c "${BACKUP_REFERENCE}.sha256"
  )

  actual_db_target="$(node - "${env_file}" <<'NODE'
const fs = require('node:fs');
const envPath = process.argv[2];
const line = fs.readFileSync(envPath, 'utf8')
  .split(/\r?\n/)
  .find(entry => entry.trim().startsWith('DATABASE_URL='));
if (!line) process.exit(2);
let value = line.slice(line.indexOf('=') + 1).trim();
if (
  (value.startsWith('"') && value.endsWith('"'))
  || (value.startsWith("'") && value.endsWith("'"))
) value = value.slice(1, -1);
const parsed = new URL(value);
const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
if (!parsed.hostname || !database) process.exit(3);
process.stdout.write(parsed.hostname.toLowerCase() + (parsed.port ? ':' + parsed.port : '') + '/' + database);
NODE
)"
  if [ "${actual_db_target}" != "${DATABASE_TARGET}" ]; then
    echo "Migração bloqueada: o destino informado nao corresponde ao DATABASE_URL do arquivo de ambiente." >&2
    echo "Destino configurado: ${actual_db_target}" >&2
    echo "Destino confirmado: ${DATABASE_TARGET}" >&2
    exit 1
  fi
}

node_major="$(node -p "Number(process.versions.node.split('.')[0])")"
if [ "${node_major}" -lt 22 ]; then
  echo "Node.js 22 ou superior e obrigatorio para esta release." >&2
  exit 1
fi

if [ ! -f "${artifact_path}" ]; then
  echo "Artefato nao encontrado: ${artifact_path}" >&2
  exit 1
fi

if [ ! -f "${env_file}" ]; then
  echo "Arquivo de ambiente nao encontrado: ${env_file}" >&2
  exit 1
fi

if [ "${component}" = "backend" ]; then
  validate_backend_migration_approval
fi

if [ -L "${current_link}" ]; then
  previous_target="$(readlink -f "${current_link}")"
fi

mkdir -p "${releases_dir}" "${shared_root}"
if [ -e "${release_dir}" ]; then
  echo "Release ja existe; recusando sobrescrever: ${release_dir}" >&2
  exit 1
fi
mkdir -p "${release_dir}"

tar -xzf "${artifact_path}" -C "${release_dir}"
cp "${env_file}" "${release_dir}/.env"

cd "${release_dir}"

if [ "${component}" = "backend" ]; then
  npm ci
  npm run prisma:generate

  # Build before touching the database; a failed build must not leave schema changes behind.
  npm run build
  npm run preflight:financial-appointment-duplicates
  npm run prisma:migrate:deploy
  npm prune --omit=dev
else
  npm ci
  NEXT_STANDALONE=true APP_BUILD_ID="${release_id}" npm run build
fi

ln -sfn "${release_dir}" "${current_link}"
sudo systemctl restart "${service_name}"

for attempt in $(seq 1 30); do
  if curl --fail --silent "${healthcheck_url}" > /dev/null; then
    ls -1dt "${releases_dir}"/* 2>/dev/null | tail -n +6 | xargs -r rm -rf
    rm -f "${artifact_path}"
    echo "Deploy concluido: ${component} ${release_id}"
    exit 0
  fi

  sleep 2
done

echo "Healthcheck falhou para ${component}. Iniciando rollback." >&2

if [ -n "${previous_target}" ] && [ -d "${previous_target}" ]; then
  ln -sfn "${previous_target}" "${current_link}"
  sudo systemctl restart "${service_name}"
fi

exit 1
