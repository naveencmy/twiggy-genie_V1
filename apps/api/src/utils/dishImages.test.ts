import test from "node:test";
import assert from "node:assert/strict";
import { resolveDishMedia } from "./dishImages.js";

test("resolves the 6 canonical dishes to distinct matching assets with zero swaps", () => {
  const cases = [
    { name: "Idli", expectedKey: "idli", expectedUrl: "/dishes/idli.webp" },
    { name: "Sambar", expectedKey: "sambar", expectedUrl: "/dishes/sambar.webp" },
    { name: "Medu Vada", expectedKey: "medu-vada", expectedUrl: "/dishes/medu-vada.webp" },
    { name: "Lemon Rice", expectedKey: "lemon-rice", expectedUrl: "/dishes/lemon-rice.webp" },
    { name: "Masala Dosa", expectedKey: "masala-dosa", expectedUrl: "/dishes/masala-dosa.webp" },
    {
      name: "Chettinad Chicken",
      expectedKey: "chettinad-chicken",
      expectedUrl: "/dishes/chettinad-chicken.webp",
    },
  ];

  const seenUrls = new Set<string>();
  for (const c of cases) {
    const resolved = resolveDishMedia(c.name);
    assert.equal(resolved.imageKey, c.expectedKey);
    assert.equal(resolved.imageUrl, c.expectedUrl);
    assert.equal(seenUrls.has(resolved.imageUrl), false, `Duplicate URL for ${c.name}`);
    seenUrls.add(resolved.imageUrl);
  }
});

test("strips filler words and handles cross-category guards", () => {
  assert.equal(
    resolveDishMedia("Heritage Medu Vada Combo").imageUrl,
    "/dishes/medu-vada.webp"
  );
  assert.equal(
    resolveDishMedia("Classic Chettinad Chicken Bowl").imageUrl,
    "/dishes/chettinad-chicken.webp"
  );

  // Chicken/meat names must never resolve to veg/tiffin/toast assets
  const meatDish = resolveDishMedia("Spicy Chicken Toast Special");
  assert.equal(meatDish.imageUrl, "/dishes/chettinad-chicken.webp");

  // Rice/vada names must never fall back to unrelated meat/paneer dishes
  const riceDish = resolveDishMedia("Homestyle Tamarind Coconut Rice");
  assert.notEqual(riceDish.imageUrl, "/dishes/chettinad-chicken.webp");
  assert.notEqual(riceDish.imageUrl, "/dishes/paneer-curry.webp");
});
