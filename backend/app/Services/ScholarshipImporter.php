<?php

namespace App\Services;

use App\Models\Scholarship;
use Carbon\Carbon;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;

class ScholarshipImporter
{
    public function import (string $path): array
    {
        $stats = [
            'total' => 0,
            'created' => 0,
            'updated' => 0,
            'expired' => 0,
            'duplicates' => 0,
            'errors' => 0
        ];

        if (!File::exists($path)) {
            throw new \Exception("Fichier introuvable: $path");
        }

        $json = File::get($path);
        $data = json_decode($json,true);

        if (json_last_error()!== JSON_ERROR_NONE){
            throw new \Exception('JSON invalide: ' . json_last_error_msg());
        }

        if(empty($data)){
            return $stats;
        }

        $stats['total'] = count($data);

        // Import en masse : on n'invalide le cache public qu'une seule fois à la fin.
        Scholarship::$withoutCacheBumping = true;

        try {
        foreach ($data as $item){
            try{
                if (empty($item['link'])){
                    $stats['errors']++;
                    continue;
                }

                //si la bourse est expiré, on l'ignore
                if($this->isExpired($item)){
                    $stats['expired']++;
                    continue;
                }

                $prepared = $this->prepareData($item);

                $existingByLink = Scholarship::where('link', $prepared['link'])->exists();
                $duplicateTitle = Scholarship::where('title', $prepared['title'])
                    ->where('link', '!=', $prepared['link'])
                    ->exists();

                if (!$existingByLink && $duplicateTitle) {
                    $stats['duplicates']++;
                    continue; // On saute cette bourse, elle est déjà en base
                }

                $model = Scholarship::updateOrCreate(
                    ['link' => $prepared['link']],
                    $prepared
                );

                if($model->wasRecentlyCreated){
                    $stats['created']++;
                } else {
                    $stats['updated']++;
                }
            } catch(\Exception $e) {
                $stats['errors']++;
                \Log::error('Erreur import bourse', [
                    'title' => $item['title'] ?? 'Inconnu',
                    'link' => $item['link'] ?? 'Inconnu',
                    'error' => $e->getMessage()
                ]);
            }
        }
        } finally {
            Scholarship::$withoutCacheBumping = false;
            Scholarship::bumpPublicCacheVersion();
        }

        return $stats;
    }

    /**
     * Supprime de la base les bourses dont la date limite est passée.
     * Retourne le nombre de lignes supprimées.
     */
    public function removeExpiredScholarships(): int
    {
        return Scholarship::whereNotNull('deadline')
            ->where('deadline', '<', now()->startOfDay())
            ->delete();
    }

    private function isExpired(array $item): bool
    {
        $deadline = $item['deadline'] ?? null;

        if(empty($deadline)){
            return true;
        }

        //on garde les bourses ouvertes
        $special = ['rolling', 'open', 'ongoing', 'all year', 'varies', 'not specified'];
        if(in_array(strtolower(trim($deadline)), $special)){
            return false;
        }

        $parsed = $this->parseDate($deadline);

        //on rejette les datte invalide
        if (!$parsed){
            return true;
        }

        //si la date est passé, on la rejette
        return $parsed->isPast();
    }

    private function parseDate(?string $date): ?Carbon
    {
        if (empty($date)){
            return null;
        }

        $date = trim($date);

        // 1) Formats propres : une seule date dans la chaîne.
        if ($parsed = $this->parseCleanDate($date)) {
            return $parsed;
        }

        // 2) Date noyée dans une phrase (« Applications open 3 December 2026 and
        //    close 6 January 2027 à 23:59 ») : on repère tous les candidats et on
        //    privilégie celui annoncé par un mot-clé de clôture.
        if ($parsed = $this->extractDateFromText($date)) {
            return $parsed;
        }

        try{
            return Carbon::parse($date);
        } catch (\Throwable $e){
            return null;
        }
    }

    private function parseCleanDate(string $date): ?Carbon
    {
        $patterns = [
            ['month-first', '/^([A-Za-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/',            'mdy'],
            ['day-first',   '/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\.?,?\s+(\d{4})$/',            'dmy'],
            ['compact',     '/^(\d{1,2})([A-Za-z]+)(\d{4})$/',                                          'dmy'],
            ['numeric',     '/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/',                              'num'],
        ];

        foreach ($patterns as [$kind, $regex, $order]) {
            if (! preg_match($regex, $date, $m)) {
                continue;
            }

            if ($order === 'mdy') {
                return $this->buildDate((int) $m[3], $m[1], (int) $m[2]);
            }

            if ($order === 'dmy') {
                return $this->buildDate((int) $m[3], $m[2], (int) $m[1]);
            }

            // jj/mm/aaaa — format français de ScholarshipsAds
            return $this->buildDate((int) $m[3], (int) $m[2], (int) $m[1]);
        }

        if (preg_match('/^([A-Za-z]+)\.?\s+(\d{4})$/', $date, $m)) {
            return $this->buildDate((int) $m[2], $m[1], 1)?->endOfMonth();
        }

        return null;
    }

    /**
     * Cherche une date dans un texte libre.
     * Priorité : la date précédée d'un mot-clé de clôture ; sinon la dernière
     * date encore à venir ; sinon la dernière date citée.
     */
    private function extractDateFromText(string $text): ?Carbon
    {
        $candidates = [];

        $patterns = [
            // December 31, 2026 / January 8, 2027 / Feb. 1, 2027
            ['/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/', 'mdy'],
            // 31 December 2026 / 15th January 2027
            ['/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/', 'dmy'],
            // 15/02/2027
            ['/\b(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})\b/', 'num'],
        ];

        foreach ($patterns as [$regex, $order]) {
            if (! preg_match_all($regex, $text, $matches, PREG_SET_ORDER | PREG_OFFSET_CAPTURE)) {
                continue;
            }

            foreach ($matches as $match) {
                $offset = $match[0][1];

                if ($order === 'mdy') {
                    $parsed = $this->buildDate((int) $match[3][0], $match[1][0], (int) $match[2][0]);
                } else {
                    $parsed = $this->buildDate((int) $match[3][0], $match[2][0], (int) $match[1][0]);
                }

                if ($parsed) {
                    $candidates[] = ['offset' => $offset, 'date' => $parsed];
                }
            }
        }

        if (empty($candidates)) {
            return null;
        }

        usort($candidates, fn ($a, $b) => $a['offset'] <=> $b['offset']);

        // 1) Date annoncée par un mot-clé de clôture
        $closingPattern = '/(close|closes|closing|closed|deadline|due|until|before|by|submit)/';
        $closing = null;
        foreach ($candidates as $candidate) {
            $before = strtolower(substr($text, max(0, $candidate['offset'] - 45), 45));
            if (preg_match($closingPattern, $before)) {
                $closing = $candidate;
            }
        }
        if ($closing) {
            return $closing['date'];
        }

        // 2) Sinon, la dernière date encore à venir
        $upcoming = array_filter($candidates, fn ($c) => ! $c['date']->isPast());
        if (! empty($upcoming)) {
            return end($upcoming)['date'];
        }

        // 3) Sinon, la dernière citée
        return end($candidates)['date'];
    }

    private function buildDate(int $year, string|int $month, int $day): ?Carbon
    {
        try {
            // Attention : Carbon::parse('2027-January-31') ignore le jour et
            // renvoie le 1er du mois. On convertit donc le mois en numéro.
            $monthNumber = is_numeric($month)
                ? (int) $month
                : (int) Carbon::parse('1 ' . trim((string) $month) . ' 2000')->format('n');

            if ($monthNumber < 1 || $monthNumber > 12) {
                return null;
            }

            if ($day < 1 || $day > 31) {
                return null;
            }

            $date = Carbon::createFromDate($year, $monthNumber, 1)->startOfDay();

            // Un 31 février devient le 28/29 : on refuse ces dates invalides.
            if ($date->month !== $monthNumber) {
                return null;
            }

            $date->day($day);

            return $date->month === $monthNumber ? $date : null;
        } catch (\Throwable $e) {
            return null;
        }
    }

    private function prepareData(array $data): array
    {
        return [
            'title' => $data['title'] ?? null,
            'country' => $data['country'] ?? null,
            'university' => $data['university'] ?? null,
            'domain' => $data['domain'] ?? null,
            'level' => $data['level'] ?? null,
            'deadline' => $this->parseDate($data['deadline'] ?? '')?->toDateString(),
            'description' => $data['description'] ?? null,
            'details' => $data['details'] ?? null,
            'funding_type' => $this->normalizeFundingType($data['funding_type'] ?? null),
            'benefits' => $data['benefits'] ?? null,
            'requirements' => $data['requirements'] ?? null,
            'required_documents' => $data['required_documents'] ?? null,
            'image' => $data['image'] ?? null,
            'link' => $data['link'] ?? null,
            'apply_link' => $data['apply_link'] ?? null,
            'official_website' => $data['official_website'] ?? null,
            'source' => $data['source'] ?? 'ScholyHub',
        ];
    }

    private function normalizeFundingType(?string $type): ?string
    {
        if (!$type) {
            return null;
        }

        $type = strtolower(trim($type));

        if(str_contains($type, 'fully funded') || str_contains($type, 'full')){
            return 'full';
        }

        if(str_contains($type, 'partially funded') || str_contains($type, 'partial') || str_contains($type, 'tuition')){
            return 'partial';
        }

        if(str_contains($type, 'unfunded')){
            return 'unfunded';
        }

        return null;
    }
}