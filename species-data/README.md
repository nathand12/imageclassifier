# species-data

Builds **`output/species_info.json`**: one structured record per species the bird classifier
knows (854 US and Canada species). Each record covers size, appearance and colours, habitat,
range, diet, life history, population and trend, conservation status and a photo. The data
comes from open datasets and APIs, and every record says where each part came from.

The backend imports this file into its `species` table at start-up; the field-guide pages are
built from it.

## Run it

```bash
cd species-data
python -m venv .venv
# Linux/macOS: source .venv/bin/activate    Windows: .venv\Scripts\activate
pip install -r requirements.txt

python -m species_info                                   # all species (~25 min first run)
python -m species_info --only Turdus_migratorius         # one or a few labels
python -m species_info --limit 20 --out output/sample    # quick trial
```

The first run downloads about 30 MB of datasets and makes about 900 API calls. iNaturalist is
held to 1 request per second. Everything is cached in `.cache/` (git-ignored), so later runs
finish in seconds and work offline. `--refresh` re-fetches the API responses.

Tests: `pip install pytest && python -m pytest`.

## Output

`output/species_info.json`:

```jsonc
{
  "schema_version": "1.0",
  "generated_at": "2026-11-10",
  "species_count": 854,
  "sources": { "avonet": { "name": "...", "url": "...", "license": "CC BY 4.0" }, ... },
  "derived_fields": ["size.length_cm", "appearance.colors", ...],
  "species": [ { ...one record per classifier label... } ]
}
```

A record (abridged; see `output/species_info.json` for real ones):

```jsonc
{
  "id": "turdus_migratorius",            // lower-cased classifier label
  "label": "Turdus_migratorius",         // exactly what the classifier predicts
  "common_name": "American Robin",
  "scientific_name": "Turdus migratorius",
  "taxonomy":     { "order", "family", "family_common", "genus" },
  "external_ids": { "inaturalist_taxon", "ebird_code", "banding_code", "wikidata", "avibase" },
  "size":         { "length_cm": {"min","max"}, "wingspan_cm": {"min","max"}, "mass_g",
                    "wing_length_mm", "tail_length_mm", "beak_length_mm", "tarsus_length_mm",
                    "hand_wing_index", "size_class", "measurements_inferred_from_relative" },
  "appearance":   { "summary", "colors": {"primary": [], "accent": []},
                    "plumage": {"adult", "adult_male", "adult_female", "juvenile"},
                    "sexually_dimorphic", "field_marks": [] },
  "habitat":      { "primary", "density", "description" },
  "range":        { "summary", "range_size_km2", "centroid": {"lat","lon"},
                    "latitude": {"min","max"}, "migration",
                    "range_map": {"url","page","license","credit"} },
  "ecology":      { "diet", "trophic_level", "diet_notes", "lifestyle", "clutch_size",
                    "clutches_per_year", "egg_mass_g", "incubation_days", "fledging_days",
                    "max_lifespan_years" },
  "population":   { "estimate", "estimate_ci95": {"low","high"}, "estimate_scope",
                    "trend": {"label", "pct_per_year", "ci95", "period", "region", "n_routes",
                              "reliability_flags"} },
  "conservation": { "iucn_status", "iucn_status_label" },
  "media":        { "image_url", "image_page", "image_license", "image_credit", "image_source" },
  "sources":      [ { "name", "url", "license", "used_for": [], "record_url" } ],
  "meta":         { "schema_version", "notes": [], "matched_names": { "ebird", "avonet", ... } }
}
```

Conventions:
- Units are in the key names: `_cm`, `_mm`, `_g`, `_km2`, `_days`, `_years`.
- Missing values are `null`, never left out, so every record has the same shape (easy to map
  onto a Java DTO).
- `label` and `id` match the classifier output, so a prediction looks up its record directly.

Code meanings:
- `habitat.primary` is AVONET's single main habitat: Forest, Woodland, Shrubland, Grassland,
  Wetland, Riverine, Coastal, Marine, Desert, Rock or Human Modified.
- `habitat.density` is `dense`, `semi-open` or `open`.
- `range.migration` is `sedentary`, `partial` or `migratory`.
- `ecology.diet` is AVONET's trophic niche (e.g. Invertivore, Granivore, Aquatic Predator).
- `size.size_class` comes from mass: under 15 g very small, under 50 g small, under 250 g
  medium, under 1.5 kg large, otherwise very large.
- `population.estimate` is a global count of individuals with a 95% interval (Callaghan
  2021). It's a model estimate, so read it as an order of magnitude.
- `population.trend` is the USGS Breeding Bird Survey trend for the whole survey area, 1966–2023,
  in % per year. Its `label` is `increasing` or `decreasing` when the 95% interval excludes 0,
  otherwise `stable`. BBS flags weak trends in `reliability_flags`, where `R` and `Y` mark a
  problem. Only breeding birds the survey covers have a trend, so most seabirds, rare vagrants
  and Arctic breeders don't.

## How reliable is each field?

**Copied from curated datasets:** taxonomy, measurements, habitat, migration, diet, range size,
life history, population and IUCN status. Treat these as reliable.

**Pulled out of Wikipedia prose by rules in `species_info/text.py`:** colours, plumage, field
marks, sexual dimorphism, length, wingspan and the text summaries. They're listed in
`derived_fields`. They're mostly right but can be incomplete, and now and then a sentence lands
in the wrong group. `colors.primary` and `colors.accent` are the most-mentioned colours in the
description, which is close to the bird's main colours but not always the same.

`output/coverage.md` shows how many species have each field, and which species a source
couldn't match.

## Fixing name mismatches

Sources use different taxonomies, for example after splits and renames. The build joins on
scientific name first, then on English name. When a species still doesn't match, add it to
`overrides.json`:

```json
{
  "Astur_cooperii":       { "former_names": ["Accipiter cooperii"] },
  "Tyto_furcata":         { "split_from": "Tyto alba" },
  "Empidonax_difficilis": { "bbs": "Cordilleran & Pacific-slope Flycatcher" }
}
```

- `former_names`: older scientific names for a renamed species. Every source can match on them.
- `split_from`: the parent of a recently split species. Only AVONET uses it, since body
  measurements and habitat carry over but a parent's population count doesn't. The record says
  so in `meta.notes`.
- `scientific_name`, `inaturalist`, `ebird`, `avonet`: scientific names for that source.
- `bbs`: the English name BBS uses.
- `wikipedia`: an article title.

`meta.matched_names` in each record shows which name every source matched on.

## Layout

```
species-data/
├── species_list.txt        # the 854 classifier labels (from bird_model.pt)
├── overrides.json          # manual name fixes per label
├── species_info/
│   ├── __main__.py         # CLI
│   ├── build.py            # joins sources into records; writes output + coverage report
│   ├── text.py             # Wikipedia prose -> colours, plumage, field marks, sizes
│   ├── http.py             # rate-limited, retrying, disk-cached HTTP client
│   ├── names.py            # name normalisation for joins
│   └── sources/
│       ├── bulk.py         # eBird taxonomy, AVONET, Callaghan, BBS, Amniote (downloaded once)
│       └── web.py          # iNaturalist, Wikidata, Wikipedia, Commons (per species)
├── examples/
│   └── american_robin.json # one full record: the shape the backend API serves
├── tests/
└── output/                 # species_info.json, coverage.md
```

To regenerate `species_list.txt` after retraining the classifier (needs torch):

```bash
python -c "import torch; c=torch.load('../image-classifier-model/models/bird_model.pt', map_location='cpu', weights_only=False)['classes']; open('species_list.txt','w').write('\n'.join(sorted(c))+'\n')"
```

## Licensing

See [SOURCES.md](SOURCES.md). In short:
- The datasets are CC0 or CC BY 4.0.
- Wikipedia excerpts are CC BY-SA 4.0. Each record links the exact article revision, which is
  the attribution that license requires.
- Photos keep their own iNaturalist license, often CC BY-NC. Show `image_credit` next to any
  photo you display.
