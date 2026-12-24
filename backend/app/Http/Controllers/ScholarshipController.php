<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use App\Services\PublicScholarshipCatalog;

class ScholarshipController extends Controller
{
    public function __construct(private readonly PublicScholarshipCatalog $catalog)
    {
    }

    /**
     * Réponse publique : autorise un cache HTTP court (CDN / navigateur) pour
     * que le site reste réactif même si l'instance Render se rendort.
     */
    private function publicJson(array $payload, int $status = 200, int $maxAge = 60)
    {
        return response()->json($payload, $status)
            ->header('Cache-Control', 'public, max-age=' . $maxAge . ', stale-while-revalidate=300');
    }

    //Landing page (la liste des bourses)
    public function index()
    {
        return $this->publicJson([
            'success' => true,
            'data' => $this->catalog->listing(),
        ]);
    }

    //Detail d'une bourse
    public function show($id)
    {
        $scholarship = $this->catalog->find($id);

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
        return $this->publicJson([
            'success' => true,
            'data' => $this->catalog->search([
                'country' => $request->query('country'),
                'domain' => $request->query('domain'),
                'level' => $request->query('level'),
            ]),
        ]);
    }

    public function countries()
    {
        return $this->publicJson([
            'success' => true,
            'data' => $this->catalog->countries(),
        ]);
    }

    public function byCountry($country)
    {
        $scholarships = $this->catalog->byCountry((string) $country);

        if (!empty($scholarships)){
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

    public function statistics()
    {
        return $this->publicJson([
            'success' => true,
            'data' => $this->catalog->statistics(),
        ]);
    }
}
