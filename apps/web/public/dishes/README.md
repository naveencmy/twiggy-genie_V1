# Twiggy Genie — Local Dish Image Manifest

Curated local dish thumbnails live in `apps/web/public/dishes/` and are resolved deterministically by `apps/web/src/lib/dishImages.ts` (`resolveDishImage`).

## Default Fallback Asset
- `/dishes/default-plate.webp` — Neutral warm-ivory ceramic plate fallback used when no specific dish/category image is available or if an upstream image fails to load.

## Manifest Keys & Expected Local Filenames
If adding local `.webp` overrides under `apps/web/public/dishes/`, use the normalized `slug` keys from `DISH_IMAGE_MANIFEST`:

### Exact Dish Slugs
- `masala-dosa.webp`
- `mysore-masala-dosa.webp`
- `ghee-podi-thatte-idli.webp`
- `paneer-tikka.webp`
- `jain-paneer-lababdar.webp`
- `kaju-corn-pulao.webp`
- `kozhikode-chicken-dum-biryani.webp`
- `appam-egg-roast.webp`
- `rasmalai.webp`
- `gulab-jamun.webp`
- `bistro-family-feast-platter.webp`

### Category Fallbacks
- `cat-biryani.webp`
- `cat-south-indian.webp`
- `cat-north-indian.webp`
- `cat-curry.webp`
- `cat-dessert.webp`
- `cat-beverage.webp`
- `cat-starter.webp`
- `cat-bread.webp`
