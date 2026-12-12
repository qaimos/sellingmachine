// Permanent redirects from the product URLs used while these stores ran on Shopify
// to the current SellingMachine slugs. Generated from the Shopify catalog exports
// (sm-deploy/data/catalog.json keeps each product's original Shopify handle).
// Each rule is scoped to its store's hosts because both stores share this app.

type LegacyRedirect = {
  source: string;
  destination: string;
  statusCode: 301;
  has: { type: "host"; value: string }[];
};

type StoreLegacy = {
  hosts: string[];
  products: Record<string, string>;
};

const weeklyHomeSupply: StoreLegacy = {
  hosts: ["weeklyhomesupply.com", "www.weeklyhomesupply.com"],
  products: {
    "fashion-pet-silicone-sand-proof-cat-litter-box-foot-mat": "/products/silicone-cat-litter-mat",
    "kitchen-gadgets-spiral-knife-vegetable-cutter-kitchen-fixture-cucumber-slicer": "/products/spiral-vegetable-cutter",
    "handheld-steam-cleaner-steamer-for-cleaning-2500w-pressurized-steam-cleaner-with-1-2l-water-tank-and-12-attachments-portable-steamer-cleaner-for-home-car-kitchen-bathroom-furniture-tile-grout":
      "/products/2500w-handheld-steam-cleaner-with-attachments",
    "uv-light-sterilizer-toothbrush-holder-cleaner-automatic-toothpaste-dispenser":
      "/products/uv-toothbrush-sterilizer-holder-with-toothpaste-dispenser",
    "household-milk-bottle-teapot-cup-cleaning-brush": "/products/4-piece-bottle-and-teapot-cleaning-brush-set",
    "multifunctional-cleaning-milk-bottle-cap-brush": "/products/bottle-cap-and-lid-cleaning-brush",
    "deburring-bottle-brush-nylon-cleaning": "/products/long-nylon-bottle-brush-10-2-in",
    "multifunctional-stove-gap-cleaning-brush": "/products/stove-and-gap-cleaning-brush",
    "straw-brush-baby-bottle-and-cup-cleaning-brush": "/products/straw-and-bottle-cleaning-brush",
    "6-pack-bathroom-mesh-sink-drain-strainer": "/products/6-pack-stainless-steel-mesh-drain-strainers",
    "microfiber-piano-cloth-lens-cleaning": "/products/100-pack-microfiber-lens-cleaning-cloths-5-9-7-1-in",
    "coral-sponge-honeycomb-car-wash-sponge-foam-sponge-scrub-car-cleaning-car-beauty": "/products/honeycomb-car-wash-sponge",
    "food-storage-bag-zero-waste-reusable-ziplock-bags-cup-shape-silicone-bag-stand-up-for-kitchen-cookie-candy-snack-baked-food":
      "/products/4-pack-reusable-stand-up-food-storage-bags",
    "1pcs-cactus-shaped-poop-bag-dispenser-pet-dog-waste-bag-holder-plastic-garbage-bag-dispenser-carrier-case-disposal-bag-dispenser":
      "/products/cactus-poop-bag-dispenser",
    "rear-door-hanger-stare-free-hook-coat-hook-door-back-rack-hanger": "/products/over-the-door-double-hook-black",
    "convenient-dusting-brush-clothing-lint-remover": "/products/clothing-lint-and-hair-remover-brush",
    "pet-anti-static-deshedding-glove-cat-hair-remover-and-shedding-brush": "/products/pet-deshedding-grooming-glove",
    "new-arrival-silicone-hexagon-food-divider-dog-slow-eating-mat-pet-eat-feeding-lick-pad-with-suction-for-animal-bathing-grooming":
      "/products/silicone-pinwheel-slow-feeder-bowl-insert-with-suction-cups",
    "massage-bath-cat-dog-pet-silicone-brush": "/products/silicone-pet-bath-and-massage-brush",
    "creative-kitchen-sink-crevice-cleaning-brush": "/products/kitchen-sink-crevice-cleaning-brush",
    "drawstring-trash-bags-30-gallon-50-count-tall-kitchen-trash-bags-extra-thick-tough-and-durable-garbage-bag-recyclable-bin-bag-with-drawstrings-for-home-kitchen-office-rv-camping":
      "/products/50-count-30-gallon-drawstring-trash-bags",
    "bathroom-sink-drain-stopper-hair-catcher-with-removable-stainless-steel-filter-basket":
      "/products/bathroom-sink-drain-stopper-and-hair-catcher",
    "mini-pet-hair-remover-reusable-advanced-pet-hair-removal-tool-for-couch-rugs":
      "/products/reusable-pet-hair-remover-for-couches-and-rugs",
    "1pc-wall-mounted-bathroom-shelf-shower-caddy-rack-no-punching-triangle-storage-rack-for-bathroom-kitchen-bathroom-accessories":
      "/products/no-drill-corner-shower-caddy-shelf-black",
    "50-pack-white-microfiber-cleaning-cloth-12-x-12-in-premium-microfiber-towels-lint-free-and-scratch-free-absorbent-cleaning-rags-for-car-household-kitchen-window-spa-hotel-bathroom":
      "/products/50-pack-white-microfiber-cleaning-cloths-12-12-in",
    // Discontinued: dog poop bags (out of stock and archived) -> pet collection.
    "270-count-leak-proof-dog-poop-bag-refill-rolls": "/collections/pet",
    "dog-poop-bags-270-counts-13-x-9-in-sturdy-thick-pet-waste-bags-biodegradable-hdpe-waste-bag-refill-rolls-leak-proof-unscented-trash-bag-for-doggie-cat-pet-dispenser-not-included":
      "/collections/pet",
    "dog-poop-bags-9x13": "/collections/pet",
    // Early Shopify handle for the microfiber cloths, already 404 on Shopify by 25 Nov.
    "microfiber-cleaning-cloth-soft-microfiber-towels-for-cars-absorbent-cleaning-rags-lint-free-streak-free-wash-cloths-for-house-kitchen-window":
      "/products/50-pack-white-microfiber-cleaning-cloths-12-12-in",
  },
};

const softlyHome: StoreLegacy = {
  hosts: ["shopsoftlyhome.com", "www.shopsoftlyhome.com"],
  products: {
    "stretch-sofa-seat-cover-set": "/products/stretch-sofa-seat-cover-set-seat-and-saddle",
    "satin-pillowcase": "/products/satin-pillowcases-pack-of-2",
    "cable-knit-throw-blanket": "/products/cable-knit-throw-blanket-127-x-152-cm",
    "velvet-stretch-sofa-seat-cushion-cover": "/products/velvet-stretch-cover-for-a-sofa-seat-cushion",
    "reversible-abstract-quilt-set-queen": "/products/reversible-abstract-quilt-set-queen-3-piece",
    "womens-plus-size-fleece-robe": "/products/women-s-plus-size-fleece-robe",
    "womens-fleece-robe-navy": "/products/women-s-fleece-robe-navy",
    "mens-plush-long-robe": "/products/men-s-plush-long-robe",
    "brushed-microfiber-sheet-set-king": "/products/brushed-microfiber-sheet-set-king-4-piece",
    "big-flower-duvet-cover": "/products/big-flower-duvet-cover-twin",
    // Hidden / unpublished products -> their collection.
    "mulberry-silk-pillowcase-standard": "/collections/bedding",
    "silk-pillowcase-standard": "/collections/bedding",
    "reversible-sherpa-throw-blanket": "/collections/throws-blankets",
  },
};

function rulesFor(store: StoreLegacy): LegacyRedirect[] {
  return store.hosts.flatMap((host) =>
    Object.entries(store.products).flatMap(([handle, destination]) =>
      // Plain product URL and Shopify's collection-scoped form both land on the new page.
      [`/products/${handle}`, `/collections/:collection/products/${handle}`].map((source) => ({
        source,
        destination,
        statusCode: 301 as const,
        has: [{ type: "host" as const, value: host }],
      })),
    ),
  );
}

export const legacyShopifyRedirects: LegacyRedirect[] = [
  ...rulesFor(weeklyHomeSupply),
  ...rulesFor(softlyHome),
];
