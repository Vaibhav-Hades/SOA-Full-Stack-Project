#!/bin/sh
# Runs ONCE, when the PostgreSQL data volume is first created (official postgres image: /docker-entrypoint-initdb.d).
# Creates one database per microservice, applies each service's schema, and optionally loads sample restaurants.
#
# Why the schema is applied here: Auth and Restaurant services run with spring.jpa.hibernate.ddl-auto=none,
# so their tables must already exist. (Order and Payment use ddl-auto=update but are created here too.)
#
# Environment (all optional): DB_AUTH, DB_RESTAURANT, DB_ORDER, DB_PAYMENT, SEED_SAMPLE_DATA,
# SCHEMA_DIR, SEED_DIR  (the last two default to the paths mounted by docker-compose.yml).

DB_AUTH="${DB_AUTH:-fooddelivery_auth_db}"
DB_RESTAURANT="${DB_RESTAURANT:-fooddelivery_restaurant_db}"
DB_ORDER="${DB_ORDER:-food_delivery_order}"
DB_PAYMENT="${DB_PAYMENT:-food_delivery_payment}"
SCHEMA_DIR="${SCHEMA_DIR:-/schema}"
SEED_DIR="${SEED_DIR:-/seed}"

create_database() {
  name="$1"; schema="$2"
  echo "[init] database $name  <-  $schema"
  if ! psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres -Atc \
        "SELECT 1 FROM pg_database WHERE datname = '$name'" | grep -q 1; then
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres -c "CREATE DATABASE \"$name\""
  fi
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$name" -q -f "$schema"
}

create_database "$DB_AUTH"       "$SCHEMA_DIR/auth.sql"
create_database "$DB_RESTAURANT" "$SCHEMA_DIR/restaurant.sql"
create_database "$DB_ORDER"      "$SCHEMA_DIR/order.sql"
create_database "$DB_PAYMENT"    "$SCHEMA_DIR/payment.sql"

if [ "${SEED_SAMPLE_DATA:-true}" = "true" ]; then
  echo "[init] loading sample restaurants and menu into $DB_RESTAURANT"
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$DB_RESTAURANT" -q -f "$SEED_DIR/restaurants-sample.sql"
fi
echo "[init] done"
