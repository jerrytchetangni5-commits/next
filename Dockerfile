FROM php:8.3-fpm-alpine AS base

RUN apk add --no-cache \
    bash \
    git \
    unzip \
    libpq-dev \
    libzip-dev \
    oniguruma-dev \
    nginx \
    supervisor \
    postgresql-client

RUN docker-php-ext-install pdo pdo_pgsql zip mbstring

RUN { \
    echo 'post_max_size = 20M'; \
    echo 'upload_max_filesize = 20M'; \
    } > /usr/local/etc/php/conf.d/uploads.ini

# OPcache : l'instance Render a un CPU très limité, sans OPcache chaque requête
# recompile tout le framework (~3 à 5 s de latence sur les endpoints publics).
RUN { \
    echo 'opcache.enable=1'; \
    echo 'opcache.enable_cli=1'; \
    echo 'opcache.memory_consumption=192'; \
    echo 'opcache.interned_strings_buffer=16'; \
    echo 'opcache.max_accelerated_files=20000'; \
    echo 'opcache.validate_timestamps=0'; \
    } > /usr/local/etc/php/conf.d/opcache.ini

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html

COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --optimize-autoloader --no-interaction --no-scripts

COPY backend/ .
COPY scraper/ /var/www/scraper/

RUN mkdir -p bootstrap/cache storage/framework/sessions storage/framework/views storage/framework/cache storage/logs \
    && chmod -R 775 bootstrap/cache storage \
    && composer dump-autoload --optimize

RUN chown -R www-data:www-data /var/www/html/storage /var/www/html/bootstrap/cache \
    && chmod -R 775 /var/www/html/storage /var/www/html/bootstrap/cache

COPY docker/nginx.conf /etc/nginx/http.d/default.conf
COPY docker/supervisord.conf /etc/supervisord.conf
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

EXPOSE 80

# Installation de Node.js, NPM et Chromium pour Spatie Browsershot (Génération PDF)
RUN apk add --no-cache nodejs npm chromium nss freetype harfbuzz ca-certificates ttf-freefont
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser
RUN npm install -g puppeteer

ENTRYPOINT ["/entrypoint.sh"]