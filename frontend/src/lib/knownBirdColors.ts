// Main and second page color of birds many people know by sight. Their data names the colors
// of several plumages at once, so the rule in colors.ts would pick one that looks wrong.
// "white" means a white bird: its page stays neutral.

import type { ColorName } from './colors'

export const KNOWN_BIRD_COLORS: Record<string, [ColorName, ColorName?]> = {
  turdus_migratorius: ['rufous', 'brown'], // American Robin
  sialia_sialis: ['blue', 'rufous'], // Eastern Bluebird
  sialia_mexicana: ['blue', 'rufous'], // Western Bluebird
  sialia_currucoides: ['blue'], // Mountain Bluebird
  bubo_scandiacus: ['white'], // Snowy Owl
  ardea_alba: ['white'], // Great Egret
  egretta_thula: ['white'], // Snowy Egret
  cygnus_columbianus: ['white'], // Tundra Swan
  cygnus_buccinator: ['white'], // Trumpeter Swan
  cygnus_olor: ['white'], // Mute Swan
  eudocimus_albus: ['white'], // White Ibis
  anser_caerulescens: ['white'], // Snow Goose
  grus_americana: ['white'], // Whooping Crane
  pelecanus_erythrorhynchos: ['white'], // American White Pelican
  cyanocorax_yncas: ['green', 'yellow'], // Green Jay
  cyanocitta_cristata: ['blue'], // Blue Jay
  cyanocitta_stelleri: ['blue', 'black'], // Steller's Jay
  cardinalis_cardinalis: ['red', 'brown'], // Northern Cardinal
  icterus_galbula: ['orange', 'black'], // Baltimore Oriole
  icterus_bullockii: ['orange', 'black'], // Bullock's Oriole
  spinus_tristis: ['yellow', 'black'], // American Goldfinch
  passerina_ciris: ['blue', 'red'], // Painted Bunting
  passerina_cyanea: ['blue'], // Indigo Bunting
  passerina_amoena: ['blue', 'rufous'], // Lazuli Bunting
  piranga_olivacea: ['red', 'black'], // Scarlet Tanager
  piranga_ludoviciana: ['yellow', 'orange'], // Western Tanager
  piranga_rubra: ['red'], // Summer Tanager
  anas_platyrhynchos: ['green', 'brown'], // Mallard
  aix_sponsa: ['green', 'rufous'], // Wood Duck
  haliaeetus_leucocephalus: ['brown', 'yellow'], // Bald Eagle
  archilochus_colubris: ['green', 'red'], // Ruby-throated Hummingbird
  calypte_anna: ['pink', 'green'], // Anna's Hummingbird
  selasphorus_rufus: ['rufous', 'green'], // Rufous Hummingbird
  agelaius_phoeniceus: ['black', 'red'], // Red-winged Blackbird
  xanthocephalus_xanthocephalus: ['yellow', 'black'], // Yellow-headed Blackbird
  progne_subis: ['purple'], // Purple Martin
  hirundo_rustica: ['blue', 'rufous'], // Barn Swallow
  tachycineta_bicolor: ['blue'], // Tree Swallow
  bombycilla_cedrorum: ['brown', 'yellow'], // Cedar Waxwing
  haemorhous_mexicanus: ['red', 'brown'], // House Finch
  haemorhous_purpureus: ['pink', 'brown'], // Purple Finch
  melanerpes_erythrocephalus: ['red', 'black'], // Red-headed Woodpecker
  melanerpes_carolinus: ['red', 'gray'], // Red-bellied Woodpecker
  dryocopus_pileatus: ['black', 'red'], // Pileated Woodpecker
  colaptes_auratus: ['brown', 'yellow'], // Northern Flicker
  megaceryle_alcyon: ['blue', 'rufous'], // Belted Kingfisher
  ardea_herodias: ['gray', 'blue'], // Great Blue Heron
  butorides_virescens: ['green', 'rufous'], // Green Heron
  egretta_caerulea: ['blue', 'purple'], // Little Blue Heron
  platalea_ajaja: ['pink'], // Roseate Spoonbill
  phoenicopterus_ruber: ['pink', 'orange'], // American Flamingo
  branta_canadensis: ['brown', 'black'], // Canada Goose
  zenaida_macroura: ['buff', 'brown'], // Mourning Dove
  columba_livia: ['gray', 'purple'], // Rock Pigeon
  corvus_corax: ['black'], // Common Raven
  sturnus_vulgaris: ['black', 'purple'], // European Starling
  passer_domesticus: ['brown', 'gray'], // House Sparrow
  buteo_jamaicensis: ['rufous', 'brown'], // Red-tailed Hawk
  pandion_haliaetus: ['brown'], // Osprey
  fratercula_arctica: ['black', 'orange'], // Atlantic Puffin
  pelecanus_occidentalis: ['brown', 'yellow'], // Brown Pelican
  meleagris_gallopavo: ['brown', 'red'], // Wild Turkey
  phasianus_colchicus: ['rufous', 'green'], // Ring-necked Pheasant
  protonotaria_citrea: ['yellow', 'gray'], // Prothonotary Warbler
  setophaga_fusca: ['orange', 'black'], // Blackburnian Warbler
  setophaga_ruticilla: ['orange', 'black'], // American Redstart
  pyrocephalus_rubinus: ['red', 'brown'], // Vermilion Flycatcher
  hesperiphona_vespertina: ['yellow', 'black'], // Evening Grosbeak
  pheucticus_ludovicianus: ['pink', 'black'], // Rose-breasted Grosbeak
  passerina_caerulea: ['blue', 'rufous'], // Blue Grosbeak
  sturnella_magna: ['yellow', 'brown'], // Eastern Meadowlark
  charadrius_vociferus: ['brown', 'rufous'], // Killdeer
  porphyrio_martinica: ['purple', 'green'], // Purple Gallinule
  myiopsitta_monachus: ['green', 'gray'], // Monk Parakeet
  setophaga_caerulescens: ['blue', 'black'], // Black-throated Blue Warbler
  ixoreus_naevius: ['orange', 'blue'], // Varied Thrush
  pipilo_erythrophthalmus: ['rufous', 'black'], // Eastern Towhee
  antigone_canadensis: ['gray', 'red'], // Sandhill Crane
  falco_peregrinus: ['gray', 'buff'], // Peregrine Falcon
  falco_sparverius: ['rufous', 'blue'], // American Kestrel
  cathartes_aura: ['brown', 'red'], // Turkey Vulture
}
