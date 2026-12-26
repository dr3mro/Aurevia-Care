#!/usr/bin/env bash
# Starts PostgreSQL (in memory), applies the migrations, starts the API and nginx.
# With AUREVIA_PERSIST=1 the database is dumped to /dumps/persist.sql on a clean stop and
# restored from it on the next start. The previous dump is kept as persist.sql.prev.
set -euo pipefail

PGDATA=${PGDATA_DIR:-/pgdata}
DB=aurevia
DUMPS=/dumps
MIGRATIONS=/opt/aurevia/migrations
psql_admin() { psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres "$@"; }

pg_pid=; api_pid=; web_pid=

# shellcheck disable=SC2317,SC2329
shutdown() {
    trap - TERM INT
    if [[ "${AUREVIA_PERSIST:-0}" == 1 && -n "$pg_pid" ]] && pg_isready -q -h 127.0.0.1 -U postgres; then
        echo "aurevia: saving the database to $DUMPS/persist.sql"
        [[ -f "$DUMPS/persist.sql" ]] && cp "$DUMPS/persist.sql" "$DUMPS/persist.sql.prev"
        if pg_dump -h 127.0.0.1 -U postgres "$DB" > "$DUMPS/persist.sql.tmp"; then
            mv "$DUMPS/persist.sql.tmp" "$DUMPS/persist.sql"
        else
            echo "aurevia: the dump failed; the previous dump is kept" >&2
            rm -f "$DUMPS/persist.sql.tmp"
        fi
    fi
    for pid in "$web_pid" "$api_pid"; do
        if [[ -n "$pid" ]]; then
            kill -TERM "$pid" 2>/dev/null || true
        fi
    done
    if [[ -n "$pg_pid" ]]; then
        kill -INT "$pg_pid" 2>/dev/null || true
    fi
    wait 2>/dev/null || true
    exit 0
}
trap shutdown TERM INT

# Empty data directory: in memory when the tool mounts a tmpfs on /pgdata.
rm -rf "${PGDATA:?}"/* 2>/dev/null || true
initdb -D "$PGDATA" --username=postgres --auth=trust >/dev/null
postgres -D "$PGDATA" -h 127.0.0.1 -k /tmp &
pg_pid=$!
for ((i = 0; i < 60; i++)); do
    pg_isready -q -h 127.0.0.1 -U postgres && break
    kill -0 "$pg_pid"
    sleep 1
done

psql_admin -d postgres -qAt <<'SQL' >/dev/null
CREATE ROLE aurevia_migrate LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE ROLE aurevia_app LOGIN NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE DATABASE aurevia OWNER aurevia_migrate;
SQL

applied=/tmp/aurevia-applied
: > "$applied"
if [[ -s "$DUMPS/persist.sql" ]]; then
    echo "aurevia: restoring the saved database"
    psql_admin -d "$DB" -q -f "$DUMPS/persist.sql" >/dev/null
    psql_admin -d "$DB" -Atqc "SELECT filename FROM aurevia_migrations" > "$applied" 2>/dev/null || true
fi

psql_admin -d "$DB" -qc "CREATE TABLE IF NOT EXISTS aurevia_migrations (filename text PRIMARY KEY)" >/dev/null
while IFS= read -r file; do
    name=$(basename "$file")
    grep -qxF "$name" "$applied" && continue
    echo "aurevia: applying $name"
    psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U aurevia_migrate -d "$DB" -q -f "$file" >/dev/null
    psql_admin -d "$DB" -qc "INSERT INTO aurevia_migrations VALUES ('$name')" >/dev/null
done < <(printf '%s\n' "$MIGRATIONS"/V*.sql | sort -V)

# Seed a demo organization, user, membership and admin role for local development (synthetic auth).
psql_admin -d "$DB" -qc "INSERT INTO public.organization (organization_id, display_name) VALUES ('11111111-1111-1111-1111-111111111111', 'Demo Organization') ON CONFLICT DO NOTHING" >/dev/null 2>&1 || true
psql_admin -d "$DB" -qc "INSERT INTO public.user_identity (organization_id, subject, display_name) VALUES ('11111111-1111-1111-1111-111111111111', 'synthetic-user', 'Demo User') ON CONFLICT DO NOTHING" >/dev/null 2>&1 || true
# Create an active membership and tenant_admin role for the synthetic user.
psql_admin -d "$DB" -qc "
INSERT INTO public.membership (organization_id, user_id, status)
SELECT '11111111-1111-1111-1111-111111111111', id, 'active'
FROM public.user_identity
WHERE organization_id = '11111111-1111-1111-1111-111111111111' AND subject = 'synthetic-user'
ON CONFLICT DO NOTHING" >/dev/null 2>&1 || true
psql_admin -d "$DB" -qc "SET app.actor = 'synthetic-user'; INSERT INTO public.role_assignment (organization_id, membership_id, role_key, granted_by) SELECT m.organization_id, m.id, 'tenant_admin', m.user_id FROM public.membership m WHERE m.organization_id = '11111111-1111-1111-1111-111111111111' AND m.status = 'active' AND NOT EXISTS (SELECT 1 FROM public.role_assignment ra WHERE ra.membership_id = m.id AND ra.role_key = 'tenant_admin');" >/dev/null 2>&1 || true
psql_admin -d "$DB" -qc "SET app.actor = 'synthetic-user'; INSERT INTO public.role_assignment (organization_id, membership_id, role_key, granted_by) SELECT m.organization_id, m.id, 'reception', m.user_id FROM public.membership m WHERE m.organization_id = '11111111-1111-1111-1111-111111111111' AND m.status = 'active' AND NOT EXISTS (SELECT 1 FROM public.role_assignment ra WHERE ra.membership_id = m.id AND ra.role_key = 'reception');" >/dev/null 2>&1 || true
psql_admin -d "$DB" -qc "SET app.actor = 'synthetic-user'; INSERT INTO public.role_assignment (organization_id, membership_id, role_key, granted_by) SELECT m.organization_id, m.id, 'clinician', m.user_id FROM public.membership m WHERE m.organization_id = '11111111-1111-1111-1111-111111111111' AND m.status = 'active' AND NOT EXISTS (SELECT 1 FROM public.role_assignment ra WHERE ra.membership_id = m.id AND ra.role_key = 'clinician');" >/dev/null 2>&1 || true

effective_profile="${AUREVIA_PROFILE:-}"
# A caller may still supply synthetic-auth explicitly. Warn on the effective
# profile without duplicating the Java startup guard, which is the only
# authorization boundary for the permit-all header identity chain.
if [[ "$effective_profile" == "synthetic-auth" ]]; then
    echo "aurevia: synthetic-auth permits every request and uses header identity; test-only, never expose it" >&2
fi

# CSRF-COOKIE-BEGIN
# The staff web sends a write only when it can read an XSRF-TOKEN cookie. The API sets
# that cookie at a real sign-in, but the synthetic profile has no sign-in and turns CSRF
# off, so without this every search and save fails in the browser before it is sent.
csrf_conf="${CSRF_CONF:-/tmp/aurevia-synthetic-csrf.conf}"
rm -f "$csrf_conf"
if [[ "$effective_profile" == "synthetic-auth" ]]; then
    csrf_token=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
    printf 'add_header Set-Cookie "XSRF-TOKEN=%s; Path=/; SameSite=Strict";\n' "$csrf_token" > "$csrf_conf"
fi
# CSRF-COOKIE-END
# shellcheck disable=SC2086
AUREVIA_SERVER_PORT=8080 \
AUREVIA_DB_URL="jdbc:postgresql://127.0.0.1:5432/$DB" \
AUREVIA_DB_USER=aurevia_app \
SPRING_PROFILES_ACTIVE="$effective_profile" \
    java ${JAVA_OPTS:-} -jar /opt/aurevia/api.jar &
api_pid=$!

nginx -c /opt/aurevia/nginx.conf -g 'daemon off;' &
web_pid=$!

echo "aurevia: web http://localhost:3000, API http://localhost:8080, persistence ${AUREVIA_PERSIST:-0}"
wait -n "$pg_pid" "$api_pid" "$web_pid" || true
echo "aurevia: a component exited; stopping" >&2
AUREVIA_PERSIST=0 shutdown
