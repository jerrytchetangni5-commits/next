<?php

namespace App\Services;

use App\Models\Scholarship;
use Illuminate\Support\Facades\Cache;

/**
 * Catalogue public des bourses (endpoints ouverts, sans authentification).
 *
 * L'instance Render gratuite a un CPU très limité : chaque appel public coûte
 * ~3 à 5 secondes, ce qui donne l'impression d'un site vide côté visiteur.
 * On met donc les réponses en cache (10 min) sous forme de tableaux PHP
 * (jamais d'objets Eloquent, qui ne se désérialisent pas correctement depuis
 * le store `database`).
 */
class PublicScholarshipCatalog
{
    /** Durée de vie du cache serveur (secondes). */
    public const TTL = 600;

    /**
     * Cache tolérant aux pannes : si le store n'est pas disponible
     * (table absente, driver mal configuré...), on exécute la requête.
     */
    private function remember(string $key, callable $callback)
    {
        try {
            return Cache::remember($key, self::TTL, fn () => $callback());
        } catch (\Throwable $e) {
            report($e);

            return $callback();
        }
    }

    /**
     * Clé de cache versionnée : elle change dès qu'une bourse est écrite,
     * ce qui invalide instantanément tout le catalogue public.
     */
    private function cacheKey(string $suffix, string $params = ''): string
    {
        // Préfixe `catalog` : les entrées `scholarships:public:*` écrites par la
        // version précédente (objets Eloquent non désérialisables) sont ignorées.
        return 'scholarships:catalog:' . Scholarship::publicCacheVersion() . ':' . $suffix
            . ($params !== '' ? ':' . md5($params) : '');
    }

    /** @return array<int, array<string, mixed>> */
    public function listing(): array
    {
        return $this->remember($this->cacheKey('index'), fn () => Scholarship::query()
            ->where('deadline', '>=', now())
            ->orderBy('created_at', 'desc')
            ->get()
            ->toArray());
    }

    /** @return array<string, mixed>|null */
    public function find($id): ?array
    {
        return $this->remember($this->cacheKey('show', (string) $id), function () use ($id) {
            $scholarship = Scholarship::find($id);

            return $scholarship?->toArray();
        });
    }

    /**
     * @param  array<string, mixed>  $filters  country / domain / level
     * @return array<int, array<string, mixed>>
     */
    public function search(array $filters): array
    {
        $params = array_filter([
            'country' => $filters['country'] ?? null,
            'domain' => $filters['domain'] ?? null,
            'level' => $filters['level'] ?? null,
        ], fn ($value) => $value !== null && $value !== '');

        return $this->remember(
            $this->cacheKey('search', json_encode($params) ?: ''),
            function () use ($params) {
                $query = Scholarship::query()->where('deadline', '>=', now());

                if (! empty($params['country'])) {
                    $query->where('country', 'LIKE', '%' . $params['country'] . '%');
                }
                if (! empty($params['domain'])) {
                    $query->where('domain', 'LIKE', '%' . $params['domain'] . '%');
                }
                if (! empty($params['level'])) {
                    $query->where('level', 'LIKE', '%' . $params['level'] . '%');
                }

                return $query->orderBy('created_at', 'desc')->get()->toArray();
            }
        );
    }

    /** @return array<int, array<string, mixed>> */
    public function countries(): array
    {
        return $this->remember($this->cacheKey('countries'), fn () => Scholarship::query()
            ->where('deadline', '>=', now())
            ->select('country', \DB::raw('count(*) as total'))
            ->groupBy('country')
            ->orderBy('total', 'desc')
            ->get()
            ->toArray());
    }

    /** @return array<int, array<string, mixed>> */
    public function byCountry(string $country): array
    {
        return $this->remember($this->cacheKey('byCountry', $country), fn () => Scholarship::query()
            ->where('country', $country)
            ->where('deadline', '>=', now())
            ->orderBy('created_at', 'desc')
            ->get()
            ->toArray());
    }

    /** @return array{scholarships: int, countries: int, universities: int} */
    public function statistics(): array
    {
        return $this->remember($this->cacheKey('statistics'), function () {
            $today = now();

            return [
                'scholarships' => Scholarship::where('deadline', '>=', $today)->count(),
                'countries' => Scholarship::where('deadline', '>=', $today)->distinct('country')->count('country'),
                'universities' => Scholarship::where('deadline', '>=', $today)
                    ->whereNotNull('university')
                    ->distinct('university')
                    ->count('university'),
            ];
        });
    }

    /**
     * Préchauffe le cache (appelé au démarrage du conteneur) pour que la
     * première visite d'un utilisateur soit déjà servie depuis le cache.
     */
    public function warm(): void
    {
        $this->listing();
        $this->countries();
        $this->statistics();
    }
}
