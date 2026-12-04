#!/usr/bin/env bash
set -euo pipefail
umask 077
export LC_ALL=C
unset DATABASE_URL

# This script creates its own database and never accepts a host, URL or user dump.
if [[ "$#" -ne 0 ]]; then
  echo 'O ensaio não aceita argumentos nem um banco existente.' >&2
  exit 2
fi

backend="$(cd "$(dirname "$0")/.." && pwd)"
cd "$backend"
for executable in docker openssl sha256sum cmp; do
  command -v "$executable" >/dev/null || { echo "Comando obrigatório: $executable" >&2; exit 2; }
done
test -x node_modules/.bin/prisma || { echo 'Execute npm ci no backend primeiro.' >&2; exit 2; }

tmp="$(mktemp -d)"
container=''
cleanup() {
  if [[ -n "$container" ]]; then docker rm -fv "$container" >/dev/null 2>&1 || true; fi
  rm -rf -- "$tmp"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

MYSQL_ROOT_PASSWORD="$(openssl rand -hex 24)"
export MYSQL_ROOT_PASSWORD
export MYSQL_ROOT_HOST='%'
export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"
container="$(docker run --rm --detach --publish 127.0.0.1::3306 \
  --env MYSQL_ROOT_PASSWORD --env MYSQL_ROOT_HOST mysql:8.4)"
unset MYSQL_ROOT_PASSWORD MYSQL_ROOT_HOST

mysql_exec() {
  docker exec -i --env MYSQL_PWD "$container" mysql \
    --protocol=tcp --host=127.0.0.1 --user=root --batch --skip-column-names "$@"
}

for attempt in $(seq 1 90); do
  if mysql_exec --execute='SELECT 1' >/dev/null 2>&1; then break; fi
  if [[ "$attempt" == 90 ]]; then echo 'MySQL descartável não ficou disponível.' >&2; exit 1; fi
  sleep 2
done

port="$(docker port "$container" 3306/tcp | sed -n 's/^127\.0\.0\.1:\([0-9][0-9]*\)$/\1/p')"
[[ "$port" =~ ^[0-9]+$ ]] || { echo 'A porta do ensaio precisa estar restrita a 127.0.0.1.' >&2; exit 1; }
mysql_exec --execute='CREATE DATABASE rehearsal_source; CREATE DATABASE rehearsal_candidate; CREATE DATABASE rehearsal_rollback;'

baseline='202612040002_editable_mobile_offers'
required='202612040003_appointment_deposit_hold'
test -f "prisma/migrations/$baseline/migration.sql"
test -f "prisma/migrations/$required/migration.sql"
mkdir -p "$tmp/baseline/migrations"
cp prisma/schema.prisma "$tmp/baseline/schema.prisma"
cp prisma/migrations/migration_lock.toml "$tmp/baseline/migrations/"
for path in prisma/migrations/*/; do
  name="$(basename "$path")"
  if [[ "$name" > "$baseline" ]]; then continue; fi
  cp -a "$path" "$tmp/baseline/migrations/$name"
done

migrate() {
  case "$1" in rehearsal_source|rehearsal_candidate) ;; *) return 2;; esac
  DATABASE_URL="mysql://root:$MYSQL_PWD@127.0.0.1:$port/$1" \
    node_modules/.bin/prisma migrate deploy --schema "$2"
}
migrate rehearsal_source "$tmp/baseline/schema.prisma"
test "$(mysql_exec --execute="SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='rehearsal_source' AND table_name='AppointmentBookingHold';")" = 0

mysql_exec rehearsal_source <<'SQL'
SET @stamp = '2026-12-04 12:00:00.000';
INSERT INTO Tenant (id,name,subdomain,updatedAt) VALUES ('tenant-qa','Barbearia sintética','rehearsal-qa',@stamp);
INSERT INTO User (id,email,passwordHash,name,role,tenantId,updatedAt) VALUES
  ('user-client-qa','cliente@example.invalid','qa-not-a-password-hash','Cliente sintético','CLIENT','tenant-qa',@stamp),
  ('user-professional-qa','profissional@example.invalid','qa-not-a-password-hash','Profissional sintético','PROFESSIONAL','tenant-qa',@stamp);
INSERT INTO Client (id,userId,tenantId,updatedAt) VALUES ('client-qa','user-client-qa','tenant-qa',@stamp);
INSERT INTO Professional (id,userId,tenantId,updatedAt) VALUES ('professional-qa','user-professional-qa','tenant-qa',@stamp);
INSERT INTO Service (id,tenantId,name,durationMinutes,price,updatedAt)
  VALUES ('service-qa','tenant-qa','Corte sintético',30,40,@stamp);
INSERT INTO SalonSettings (id,tenantId,salonName,appointmentBookingDepositPercent,appointmentLateCancellationMinutes,individualCoursePriceCents,updatedAt)
  VALUES ('settings-qa','tenant-qa','Barbearia sintética',55,95,190000,@stamp);
INSERT INTO Appointment (id,tenantId,clientId,professionalId,serviceId,status,scheduledAt,durationMinutes,price,totalAmount,updatedAt)
  VALUES ('appointment-qa','tenant-qa','client-qa','professional-qa','service-qa','SCHEDULED','2030-04-20 18:00:00.000',30,40,40,@stamp);
INSERT INTO Payment (id,tenantId,appointmentId,provider,providerReference,method,status,amount,currency,updatedAt)
  VALUES ('payment-qa','tenant-qa','appointment-qa','rehearsal_only','fixture-payment-qa','PIX','PAID',22,'BRL',@stamp);
SQL

fingerprint() {
  mysql_exec "$1" <<'SQL'
SELECT 'tenant', COUNT(*), COALESCE(SHA2(GROUP_CONCAT(CONCAT_WS('|',id,name,subdomain) ORDER BY id),256),'') FROM Tenant;
SELECT 'user', COUNT(*), COALESCE(SHA2(GROUP_CONCAT(CONCAT_WS('|',id,tenantId,email,name,role) ORDER BY id),256),'') FROM User;
SELECT 'appointment', COUNT(*), COALESCE(SHA2(GROUP_CONCAT(CONCAT_WS('|',id,tenantId,clientId,professionalId,serviceId,status,scheduledAt,durationMinutes,totalAmount) ORDER BY id),256),'') FROM Appointment;
SELECT 'payment', COUNT(*), COALESCE(SHA2(GROUP_CONCAT(CONCAT_WS('|',id,tenantId,appointmentId,provider,providerReference,method,status,amount,currency) ORDER BY id),256),'') FROM Payment;
SELECT 'settings', COUNT(*), COALESCE(SHA2(GROUP_CONCAT(CONCAT_WS('|',id,tenantId,appointmentBookingDepositPercent,appointmentLateCancellationMinutes,individualCoursePriceCents) ORDER BY id),256),'') FROM SalonSettings;
SQL
}
fingerprint rehearsal_source > "$tmp/expected"

docker exec -i --env MYSQL_PWD "$container" mysqldump \
  --protocol=tcp --host=127.0.0.1 --user=root \
  --single-transaction --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF \
  rehearsal_source > "$tmp/source.sql"
test -s "$tmp/source.sql"
(
  cd "$tmp"
  sha256sum source.sql > source.sql.sha256
  sha256sum --check source.sql.sha256
  mkdir tampered
  cp source.sql source.sql.sha256 tampered/
  printf '\n-- alterado no ensaio\n' >> tampered/source.sql
  if (cd tampered && sha256sum --check --status source.sql.sha256); then
    echo 'O checksum aceitou uma cópia alterada.' >&2
    exit 1
  fi
)

mysql_exec rehearsal_candidate < "$tmp/source.sql"
fingerprint rehearsal_candidate > "$tmp/restored"
cmp "$tmp/expected" "$tmp/restored"
migrate rehearsal_candidate prisma/schema.prisma
fingerprint rehearsal_candidate > "$tmp/migrated"
cmp "$tmp/expected" "$tmp/migrated"
applied="$(mysql_exec rehearsal_candidate --execute="SELECT COUNT(*) FROM _prisma_migrations WHERE migration_name='$required' AND finished_at IS NOT NULL AND rolled_back_at IS NULL;")"
test "$applied" = 1
test "$(mysql_exec --execute="SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='rehearsal_candidate' AND table_name='AppointmentBookingHold';")" = 1
test "$(mysql_exec rehearsal_candidate --execute='SELECT COUNT(*) FROM AppointmentBookingHold;')" = 0

# Rollback is a restore to a separate database, never reversing migrations in place.
mysql_exec rehearsal_rollback < "$tmp/source.sql"
fingerprint rehearsal_rollback > "$tmp/rollback"
cmp "$tmp/expected" "$tmp/rollback"
test "$(mysql_exec --execute="SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='rehearsal_rollback' AND table_name='AppointmentBookingHold';")" = 0
echo 'Ensaio passou: checksum, cópia alterada recusada, restauração, migração e retorno em bases independentes.'
