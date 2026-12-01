import { test } from "node:test";
import assert from "node:assert/strict";
import { competitorTagsFor, categoryOf } from "../services/competitorTypes.js";

const firstTag = (type) => competitorTagsFor(type)?.tags[0].join("=");

test("typed business types map to the right map categories", () => {
  assert.equal(firstTag("Superstore"), "shop=supermarket");
  assert.equal(firstTag("Kirana / general store"), "shop=supermarket");
  assert.equal(firstTag("Coffee shop"), "amenity=cafe");
  assert.equal(firstTag("Cafe"), "amenity=cafe");
  assert.equal(firstTag("Restaurant"), "amenity=restaurant");
  assert.equal(firstTag("Mobile phone store"), "shop=electronics");
  assert.equal(firstTag("Medical store"), "amenity=pharmacy");
  assert.equal(firstTag("Beauty parlour"), "shop=hairdresser");
  assert.equal(firstTag("Bakery"), "shop=bakery");
  assert.equal(firstTag("Gift shop"), "shop=supermarket"); // generic retail fallback
});

test("missing type keeps the old restaurant/cafe behaviour; unknown types return null", () => {
  assert.deepEqual(competitorTagsFor("").tags, [["amenity", "restaurant"], ["amenity", "cafe"]]);
  assert.deepEqual(competitorTagsFor(null).tags, [["amenity", "restaurant"], ["amenity", "cafe"]]);
  assert.equal(competitorTagsFor("Software consultancy"), null);
});

test("OSM tags become readable categories", () => {
  assert.equal(categoryOf({ shop: "supermarket" }), "Supermarket");
  assert.equal(categoryOf({ amenity: "cafe" }), "Cafe");
  assert.equal(categoryOf({ amenity: "fast_food" }), "Fast food");
  assert.equal(categoryOf({ shop: "mobile_phone" }), "Mobile phone");
});
