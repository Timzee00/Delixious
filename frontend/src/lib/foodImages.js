// Real Nigerian food photographs (Wikimedia Commons, CC BY-SA 4.0).
// Full attribution: docs/IMAGE_CREDITS.md and /image-credits.txt
const make = (name, widths) => ({
  src: `/images/food/${name}-${widths[widths.length - 1]}.webp`,
  srcSet: widths.map(w => `/images/food/${name}-${w}.webp ${w}w`).join(', '),
});
export const FOOD_IMAGES = {
  jollof: make('jollof', [480, 960, 1440]),
  friedRice: make('fried-rice', [480, 960]),
  suya: make('suya', [480, 960]),
  shawarma: make('shawarma', [480]),
  swallow: make('swallow', [480, 960, 1440]),
  puffPuff: make('puff-puff', [480, 960]),
  soups: make('soups', [480, 960, 1440]),
};
