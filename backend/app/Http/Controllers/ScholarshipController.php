<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Models\Scholarship;
use Illuminate\Support\Facades\Cache;

class ScholarshipController extends Controller
{
    /** Durée de vie du cache serveur pour les endpoints publics (en secondes). */
    private const CACHE_TTL = 600;

    /**
     * Cache applicatif tolérant aux pannes : si le store de cache n'est pas
     * disponible (table absente, driver mal configuré...), on retombe
     * simplement sur l'exécution directe de la requête.
     */
    private function remember(string $key, int $ttl, callable $callback)
    {
        try {
            return Cache::remember($key, $ttl, fn () => $callback());
        } catch (\Throwable $e) {
            report($e);
            return $callback();
        }
    }

    /** Clé de cache versionnée (invalidée à chaque écriture sur les bourses). */
    private function cacheKey(string $suffix, string $params = ''): string
    {
        $version = Scholarship::publicCacheVersion();
        return 'scholarships:public:' . $version . ':' . $suffix . ($params !== '' ? ':' . md5($params) : '');
    }

    /** Réponse publique : autorise le cache HTTP court (CDN / navigateur). */
    private function publicJson(array $payload, int $status = 200, int $maxAge = 60)
    {
        return response()->json($payload, $status)
            ->header('Cache-Control', 'public, max-age=' . $maxAge . ', stale-while-revalidate=300');
    }

    //Landing page (la liste des bourses)
    public function index()
    {
        $scholarships = $this->remember(
            $this->cacheKey('index'),
            self::CACHE_TTL,
            fn () => Scholarship::where('deadline', '>=', now())
                ->orderBy('created_at', 'desc')
                ->get()
        );

        return $this->publicJson([
            'success' => true,
            'data' => $scholarships
        ]);
    }

    //Detail d'une bourse
    public function show($id)
    {
        $scholarship = $this->remember(
            $this->cacheKey('show', (string) $id),
            self::CACHE_TTL,
            fn () => Scholarship::find($id)
        );

        if(!$scholarship){
            return response()->json([
                'success' => false,
                'message' => 'Scholarship not found'
            ], 404);
        }
        return $this->publicJson([
            'success' => true,
            'data' => $scholarship
        ]);
    }

    // Recherche
    public function search(Request $request)
    {
        $query = Scholarship::query();
        if($request->filled('country')){
            $query->where('country', 'LIKE', '%' . $request->country . '%');
            $query->where('deadline', '>=', now());
        }
        if($request->filled('domain')){
            $query->where('domain', 'LIKE', '%' . $request->domain . '%');
            $query->where('deadline', '>=', now());
        }
        if($request->filled('level')){
            $query->where('level', 'LIKE', '%' . $request->level . '%');
            $query->where('deadline', '>=', now());
        }

        $query->where('deadline', '>=', now());

        $signature = json_encode($request->only(['country', 'domain', 'level'])) ?: '';
        $results = $this->remember(
            $this->cacheKey('search', $signature),
            self::CACHE_TTL,
            fn () => $query->orderBy('created_at', 'desc')->get()
        );

        return $this->publicJson([
            'success' => true,
            'data' => $results
        ]);
    }

    public function countries()
    {
        $counts = $this->remember(
            $this->cacheKey('countries'),
            self::CACHE_TTL,
            fn () => Scholarship::where('deadline', '>=', now())
                ->select('country', \DB::raw('count(*) as total'))
                ->groupBy('country')
                ->orderBy('total', 'desc')
                ->get()
        );

        return $this->publicJson([
            'success' => true,
            'data' => $counts
        ]);
    }

    public function byCountry($country)
    {
        $scholarships = $this->remember(
            $this->cacheKey('byCountry', (string) $country),
            self::CACHE_TTL,
            fn () => Scholarship::where('country', $country)
                ->where('deadline', '>=', now())
                ->orderBy('created_at', 'desc')
                ->get()
        );

        if (!$scholarships->isEmpty()){
            return $this->publicJson([
                'success' => true,
                'data' => $scholarships
            ]);
        }

        return response()->json([
            'success' => false,
            'message' => 'Aucune bourse trouvée pour ce pays'
        ], 404);
    }

    public function statistics(){
        $stats = $this->remember(
            $this->cacheKey('statistics'),
            self::CACHE_TTL,
            function () {
                $today = now();

                return [
                    'scholarships' => Scholarship::where('deadline', '>=', $today)->count(),
                    'countries' => Scholarship::where('deadline', '>=', $today)->distinct('country')->count('country'),
                    'universities' => Scholarship::where('deadline', '>=', $today)
                        ->whereNotNull('university')
                        ->distinct('university')
                        ->count('university'),
                ];
            }
        );

        return $this->publicJson([
            'success' => true,
            'data' => $stats
        ]);
    }
}
