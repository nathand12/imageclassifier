# Data sources and licenses

Every record in `output/species_info.json` has a `sources` list naming the sources it used,
what each one supplied, and a link to the source's own page for that species where one exists.

| Source | Supplies | License | Citation / link |
|---|---|---|---|
| **AVONET** | Body mass, wing, tail, beak and tarsus lengths, hand-wing index, habitat, habitat density, migration, trophic level and niche, lifestyle, range size and latitudes | CC BY 4.0 | Tobias, J.A. et al. (2022). AVONET: morphological, ecological and geographical data for all birds. *Ecology Letters* 25: 581–597. [doi:10.6084/m9.figshare.16586228](https://doi.org/10.6084/m9.figshare.16586228) |
| **Callaghan et al. 2021** | Global population estimate with 95% interval | CC BY 4.0 | Callaghan, C.T., Nakagawa, S. & Cornwell, W.K. (2021). Global abundance estimates for 9,700 bird species. *PNAS* 118(21): e2023170118. Data: [doi:10.5281/zenodo.4723365](https://doi.org/10.5281/zenodo.4723365) |
| **USGS Breeding Bird Survey** | Population trend for 1966–2023 (survey-wide, core area) | CC0 1.0 (US public domain) | Hostetler, J.A. et al. (2025). The North American Breeding Bird Survey, Analysis Results 1966–2023. U.S. Geological Survey data release. [doi:10.5066/P1F2X4WH](https://doi.org/10.5066/P1F2X4WH) |
| **Amniote life-history database** | Clutch size, clutches per year, egg mass, incubation and fledging days, maximum lifespan | CC0 1.0 | Myhrvold, N.P. et al. (2015). An amniote life-history database to perform comparative analyses with birds, mammals, and reptiles. *Ecology* 96: 3109. [doi:10.6084/m9.figshare.3563457](https://doi.org/10.6084/m9.figshare.3563457) |
| **eBird/Clements taxonomy** | English name, order, family, eBird species code, banding code | Free with attribution ([eBird API terms](https://www.birds.cornell.edu/home/ebird-api-terms-of-use/)) | Cornell Lab of Ornithology, [eBird API 2.0](https://api.ebird.org/v2/ref/taxonomy/ebird) |
| **iNaturalist** | Taxon id, photo | Taxon data free to use. **Each photo keeps its own license** (`media.image_license`); only CC0, CC BY and CC BY-SA photos are picked | [iNaturalist API](https://api.inaturalist.org/v1/docs/). Show `media.image_credit` with the photo |
| **Wikidata** | IUCN Red List category, Wikipedia article link, range-map file, fallback photo file | CC0 1.0 | [wikidata.org](https://www.wikidata.org/) |
| **Wikipedia (English)** | Summary, plumage text, colours, field marks, length, wingspan, habitat, range and diet text | CC BY-SA 4.0 | Each record links the exact article revision used (`sources[].record_url` and `revision`) |
| **Wikimedia Commons** | Range-map images; photo when iNaturalist has no openly licensed one | Per file (`range.range_map.license`, `media.image_license`, usually CC BY-SA) | Credit `range.range_map.credit` and `media.image_credit` |

The app itself uses a few more, outside `species_info.json`:

| Source | Supplies | License | Citation / link |
|---|---|---|---|
| **iNaturalist** | How many observations of each species there are per 5° square, used to rule out birds that do not live where a photo was taken | Counts only, no photos or observer data | [iNaturalist API](https://api.inaturalist.org/v1/docs/) |
| **iNaturalist** | How many research-grade reports of each species there are per US state and Canadian province (`state_counts.json`), used for where a bird lives | Counts only, no photos or observer data | [iNaturalist API](https://api.inaturalist.org/v1/docs/) |
| **GeoNames** | US and Canadian towns with their position, for choosing where a photo was taken | CC BY 4.0 | [geonames.org](https://www.geonames.org/) |

## Using the data

- **Datasets (AVONET, Callaghan, BBS, Amniote, Wikidata):** free to reuse, including in a
  public repo. Credit the CC BY ones (AVONET, Callaghan) somewhere visible, such as an
  "About the data" page.
- **Wikipedia text:** CC BY-SA 4.0 lets you show and redistribute it if you credit the article
  and share changes under the same license. Linking the article next to the text covers it.
- **Photos and range maps:** keep the credit line next to the image. Every photo allows
  commercial use: public domain, CC0, CC BY or CC BY-SA. Candidates are iNaturalist's most-faved
  research-grade observations (adults first; dead, juvenile and feather/track observations
  skipped), the taxon's curated and default photos, and the species' Wikidata/Commons image.
  With `--model-url` the bird model ranks them by how sure it is, how sharp, large and well lit the
  bird is, and up to four are kept. `photo_first` in `overrides.json` names a better lead photo.
  Then a female and a juvenile are added where one is clear, from research-grade observations
  annotated as such by the iNaturalist community. Observations with several ages or sexes and
  photos with several birds are left out, since the label may be about another bird. All added
  photos were looked at once; `photo_skip` in `overrides.json` lists the ones not to use.

## Considered but not used

- **IUCN Red List API:** the best source for status, habitats and threats, but its terms forbid
  redistributing the data. The IUCN category comes from Wikidata instead.
- **Partners in Flight population estimates:** the tables are rendered by JavaScript, there's no
  bulk download, and no license is stated. Callaghan 2021 covers population instead.
- **Birds of the World, All About Birds, Animal Diversity Web:** copyrighted or paywalled, and
  their terms forbid scraping.
