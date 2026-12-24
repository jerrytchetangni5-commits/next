#!/bin/bash
set -e

php artisan config:clear

if [ -z "${DB_URL:-}" ]; then
    until pg_isready \
        -h "${DB_HOST:-db}" \
        -p "${DB_PORT:-5432}" \
        -U "${DB_USERNAME:-next_user}" \
        -d "${DB_DATABASE:-next_prod}"
    do
        echo "Waiting for PostgreSQL..."
        sleep 2
    done

    echo "PostgreSQL is ready."
fi

php artisan migrate --force

php artisan db:seed --class=AdminSeeder --force || true
php artisan db:seed --class=CvTemplateSeeder --force || true

php artisan config:cache
php artisan route:cache
php artisan view:cache

# Préchauffe le cache des bourses pour que la 1re visite soit instantanée.
php artisan scholarships:warm-cache || true


exec supervisord -c /etc/supervisord.conf