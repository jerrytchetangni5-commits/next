<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Les endpoints publics filtrent sur `deadline` et trient sur `created_at`,
     * et la page /pays groupe par `country`. Sans index, chaque appel fait un
     * scan complet de la table (lent sur l'instance Render gratuite).
     */
    public function up(): void
    {
        Schema::table('scholarships', function (Blueprint $table) {
            $table->index(['deadline', 'created_at'], 'scholarships_deadline_created_idx');
            $table->index('country', 'scholarships_country_idx');
        });
    }

    public function down(): void
    {
        Schema::table('scholarships', function (Blueprint $table) {
            $table->dropIndex('scholarships_deadline_created_idx');
            $table->dropIndex('scholarships_country_idx');
        });
    }
};
