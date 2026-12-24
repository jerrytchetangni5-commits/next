<?php

namespace App\Console\Commands;

use App\Services\PublicScholarshipCatalog;
use Illuminate\Console\Command;

class WarmPublicCache extends Command
{
    protected $signature = 'scholarships:warm-cache';

    protected $description = 'Préchauffe le cache des endpoints publics des bourses';

    public function handle(PublicScholarshipCatalog $catalog): int
    {
        try {
            $catalog->warm();
            $this->info('Cache public des bourses prêt.');
        } catch (\Throwable $e) {
            $this->warn('Préchauffage du cache ignoré : ' . $e->getMessage());

            return self::SUCCESS;
        }

        return self::SUCCESS;
    }
}
