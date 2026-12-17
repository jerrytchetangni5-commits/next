<?php

namespace Tests\Feature;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class ScholarshipControllerTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('scholarships', function (Blueprint $table): void {
            $table->id();
            $table->string('title');
            $table->string('country');
            $table->date('deadline');
            $table->timestamps();
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('scholarships');

        parent::tearDown();
    }

    public function test_public_lists_return_the_most_recent_scholarships_first(): void
    {
        DB::table('scholarships')->insert([
            [
                'title' => 'Older scholarship',
                'country' => 'France',
                'deadline' => '2099-01-01',
                'created_at' => '2026-01-01 00:00:00',
                'updated_at' => '2026-01-01 00:00:00',
            ],
            [
                'title' => 'Recent scholarship',
                'country' => 'France',
                'deadline' => '2099-01-02',
                'created_at' => '2026-02-01 00:00:00',
                'updated_at' => '2026-02-01 00:00:00',
            ],
        ]);

        $this->getJson('/api/scholarships')
            ->assertOk()
            ->assertJsonPath('data.0.title', 'Recent scholarship')
            ->assertJsonPath('data.1.title', 'Older scholarship');

        $this->getJson('/api/scholarships/search?country=France')
            ->assertOk()
            ->assertJsonPath('data.0.title', 'Recent scholarship')
            ->assertJsonPath('data.1.title', 'Older scholarship');

        $this->getJson('/api/scholarships/countries/France/scholarships')
            ->assertOk()
            ->assertJsonPath('data.0.title', 'Recent scholarship')
            ->assertJsonPath('data.1.title', 'Older scholarship');
    }
}
