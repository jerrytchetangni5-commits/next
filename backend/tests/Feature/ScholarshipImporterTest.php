<?php

namespace Tests\Feature;

use App\Models\Scholarship;
use App\Services\ScholarshipImporter;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class ScholarshipImporterTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('scholarships', function (Blueprint $table): void {
            $table->id();
            $table->string('title');
            $table->string('country')->nullable();
            $table->string('university')->nullable();
            $table->string('domain')->nullable();
            $table->string('level')->nullable();
            $table->date('deadline')->nullable();
            $table->text('description')->nullable();
            $table->text('details')->nullable();
            $table->string('funding_type')->nullable();
            $table->text('benefits')->nullable();
            $table->text('requirements')->nullable();
            $table->text('required_documents')->nullable();
            $table->string('image')->nullable();
            $table->string('link')->unique();
            $table->string('apply_link')->nullable();
            $table->string('official_website')->nullable();
            $table->string('source')->nullable();
            $table->timestamps();
        });
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('scholarships');

        parent::tearDown();
    }

    public function test_it_updates_a_scholarship_when_its_link_is_already_known(): void
    {
        $importer = app(ScholarshipImporter::class);
        $firstImport = $this->import($importer, [$this->scholarship()]);
        $updated = $this->scholarship(['description' => 'Updated description']);
        $secondImport = $this->import($importer, [$updated]);

        $this->assertSame(1, $firstImport['created']);
        $this->assertSame(1, $secondImport['updated']);
        $this->assertSame(0, $secondImport['duplicates']);
        $this->assertSame('Updated description', Scholarship::firstOrFail()->description);
    }

    public function test_it_skips_a_different_link_with_a_duplicate_title(): void
    {
        $importer = app(ScholarshipImporter::class);
        $this->import($importer, [$this->scholarship()]);
        $duplicate = $this->scholarship(['link' => 'https://example.com/other']);

        $stats = $this->import($importer, [$duplicate]);

        $this->assertSame(1, $stats['duplicates']);
        $this->assertSame(1, Scholarship::count());
    }

    private function import(ScholarshipImporter $importer, array $scholarships): array
    {
        $path = tempnam(sys_get_temp_dir(), 'scholarships-');
        file_put_contents($path, json_encode($scholarships, JSON_THROW_ON_ERROR));

        try {
            return $importer->import($path);
        } finally {
            unlink($path);
        }
    }

    private function scholarship(array $overrides = []): array
    {
        return array_merge([
            'title' => 'Test scholarship',
            'deadline' => 'December 31, 2099',
            'description' => 'Original description',
            'link' => 'https://example.com/scholarship',
        ], $overrides);
    }
}
