<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Support\Facades\Cache;

class Scholarship extends Model
{
    use HasFactory;

    private const PUBLIC_CACHE_VERSION_KEY = 'scholarships:public:version';

    /**
     * Version courante du cache public des bourses.
     * Elle est incluse dans les clés de cache : dès qu'une bourse est créée,
     * modifiée ou supprimée, la version change et les anciennes entrées sont
     * ignorées (elles expirent ensuite d'elles-mêmes).
     */
    public static function publicCacheVersion(): int
    {
        try {
            return (int) Cache::get(self::PUBLIC_CACHE_VERSION_KEY, 1);
        } catch (\Throwable $e) {
            return 1;
        }
    }

    public static function bumpPublicCacheVersion(): void
    {
        try {
            $next = self::publicCacheVersion() + 1;
            Cache::forever(self::PUBLIC_CACHE_VERSION_KEY, $next);
        } catch (\Throwable $e) {
            // Le cache n'est pas indispensable : on ignore silencieusement.
        }
    }

    protected static function booted(): void
    {
        static::saved(function () {
            if (! self::$withoutCacheBumping) {
                self::bumpPublicCacheVersion();
            }
        });

        static::deleted(function () {
            if (! self::$withoutCacheBumping) {
                self::bumpPublicCacheVersion();
            }
        });
    }
    protected $table = 'scholarships';
    protected $fillable = [
        'title',
        'country',
        'university',
        'domain',
        'level',
        'deadline',
        'description',
        'funding_type',
        'benefits',
        'requirements',
        'required_documents',
        'image',
        'link',
        'apply_link',
        'official_website',
        'details',
        'source'
    ];

    protected $casts = [
        'deadline' => 'date',
        'created_at' => 'datetime',
        'updated_at' => 'datetime',
    ];

    /**
     * Le scraper importe parfois les bourses en masse : on évite de bumper
     * une version de cache par ligne, on désactive le hook pendant le bulk.
     */
    public static bool $withoutCacheBumping = false;

    public function favorites()
    {
        return $this->hasMany(Favorite::class);
    }
};
