/**
 * Maps a free-text business type ("Superstore", "Coffee shop", "Mobile store"…)
 * to the OpenStreetMap tags used to find nearby competitors.
 * Order matters: the first matching rule wins (so "coffee shop" is a cafe,
 * not a generic shop).
 */
const RULES = [
  { re: /caf[eé]|coffee|tea\s*(house|stall|shop)|juice|dessert/i, label: "cafes", tags: [["amenity", "cafe"]] },
  { re: /bake|sweet|confection|pastry|cake/i, label: "bakeries & sweet shops", tags: [["shop", "bakery"], ["shop", "confectionery"], ["shop", "pastry"]] },
  { re: /restaurant|food|kitchen|dhaba|diner|eatery|biryani|pizza|burger|canteen|mess|bar\b|pub/i, label: "restaurants", tags: [["amenity", "restaurant"], ["amenity", "fast_food"]] },
  { re: /super|hyper|grocer|kirana|provision|convenience|\bmart\b|general\s*store|departmental/i, label: "supermarkets & grocery stores", tags: [["shop", "supermarket"], ["shop", "convenience"], ["shop", "grocery"]] },
  { re: /pharma|chemist|medical|drug/i, label: "pharmacies", tags: [["amenity", "pharmacy"], ["shop", "chemist"]] },
  { re: /cloth|fashion|apparel|boutique|garment|textile|saree/i, label: "clothing stores", tags: [["shop", "clothes"], ["shop", "boutique"], ["shop", "fabric"]] },
  { re: /shoe|footwear/i, label: "shoe stores", tags: [["shop", "shoes"]] },
  { re: /electronic|mobile|phone|computer|laptop|gadget|appliance/i, label: "electronics stores", tags: [["shop", "electronics"], ["shop", "mobile_phone"], ["shop", "computer"]] },
  { re: /jewel|gold/i, label: "jewellery stores", tags: [["shop", "jewelry"]] },
  { re: /furniture|furnish/i, label: "furniture stores", tags: [["shop", "furniture"]] },
  { re: /hardware|paint|sanitary|building\s*material/i, label: "hardware stores", tags: [["shop", "hardware"], ["shop", "doityourself"], ["shop", "paint"]] },
  { re: /book|stationer/i, label: "book & stationery stores", tags: [["shop", "books"], ["shop", "stationery"]] },
  { re: /salon|beauty|spa|barber|hair|parlou?r/i, label: "salons & beauty services", tags: [["shop", "hairdresser"], ["shop", "beauty"]] },
  { re: /gym|fitness|yoga|crossfit/i, label: "gyms & fitness centres", tags: [["leisure", "fitness_centre"]] },
  { re: /hotel|lodge|guest\s*house|hostel|resort/i, label: "hotels & guest houses", tags: [["tourism", "hotel"], ["tourism", "guest_house"], ["tourism", "hostel"]] },
  { re: /pet/i, label: "pet stores", tags: [["shop", "pet"]] },
  { re: /optic|eyewear|spectacle/i, label: "opticians", tags: [["shop", "optician"]] },
  { re: /store|shop|retail|outlet|bazaar/i, label: "retail stores", tags: [["shop", "supermarket"], ["shop", "department_store"], ["shop", "variety_store"], ["shop", "convenience"]] },
];

/** Restaurants are the historical default when no type was recorded. */
const DEFAULT = { label: "restaurants & cafes", tags: [["amenity", "restaurant"], ["amenity", "cafe"]] };

/**
 * @param {string|null|undefined} businessType
 * @returns {{label: string, tags: [string, string][], key: string} | null}
 *   null when the type is set but no map category fits it.
 */
export function competitorTagsFor(businessType) {
  const type = String(businessType || "").trim();
  if (!type) return { ...DEFAULT, key: "default" };
  const rule = RULES.find((r) => r.re.test(type));
  if (!rule) return null;
  return { label: rule.label, tags: rule.tags, key: rule.tags.map((t) => t.join("=")).join("|") };
}

/** Human category for an OSM element, e.g. shop=supermarket → "Supermarket". */
export function categoryOf(tags = {}) {
  const raw = tags.amenity || tags.shop || tags.leisure || tags.tourism || "business";
  if (raw === "fast_food") return "Fast food";
  return raw.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}
