<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * La table `contacts` a été créée sans `user_id` (la migration
     * 2026_07_24_* ne fait rien quand la table existe déjà) alors que
     * ContactController y écrit l'utilisateur connecté : les messages étaient
     * orphelins. Le message était aussi un VARCHAR(255) alors que le
     * formulaire accepte des textes longs.
     */
    public function up(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            if (! Schema::hasColumn('contacts', 'user_id')) {
                $table->foreignId('user_id')->nullable()->after('id')
                    ->constrained()->nullOnDelete();
            }
        });

        Schema::table('contacts', function (Blueprint $table) {
            $table->text('message')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            $table->string('message')->nullable()->change();
        });

        Schema::table('contacts', function (Blueprint $table) {
            if (Schema::hasColumn('contacts', 'user_id')) {
                $table->dropConstrainedForeignId('user_id');
            }
        });
    }
};
