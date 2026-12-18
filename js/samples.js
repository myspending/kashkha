/* Kashkha · a sample closet to try the app before adding your own clothes */
export const SAMPLES = [
  ['overshirt-olive', 'Olive overshirt', 'outer', 'overshirt', 'olive', 2, 3],
  ['blazer-navy', 'Navy blazer', 'outer', 'blazer', 'navy', 4, 3],
  ['jacket-denim', 'Light denim jacket', 'outer', 'jacket', 'denim', 2, 3],
  ['tee-white', 'White tee', 'top', 'tee', 'white', 1, 1],
  ['tee-black', 'Black tee', 'top', 'tee', 'black', 1, 1],
  ['shirt-lightblue', 'Light blue oxford', 'top', 'shirt', 'lightblue', 3, 2],
  ['shirt-white', 'White shirt', 'top', 'shirt', 'white', 4, 2],
  ['polo-navy', 'Navy polo', 'top', 'polo', 'navy', 2, 1],
  ['knit-cream', 'Cream knit', 'top', 'knit', 'cream', 3, 4],
  ['jeans-dark', 'Dark denim jeans', 'bottom', 'jeans', 'indigo', 2, 3],
  ['chinos-beige', 'Beige chinos', 'bottom', 'chinos', 'beige', 3, 2],
  ['trousers-charcoal', 'Charcoal trousers', 'bottom', 'trousers', 'charcoal', 4, 3],
  ['shorts-black', 'Black shorts', 'bottom', 'shorts', 'black', 1, 1],
  ['sneakers-white', 'White sneakers', 'shoes', 'sneakers', 'white', 2, 2],
  ['loafers-brown', 'Brown loafers', 'shoes', 'loafers', 'brown', 3, 2],
  ['shoes-black', 'Black leather shoes', 'shoes', 'dress shoes', 'black', 4, 2],
  ['watch-brown', 'Brown strap watch', 'accessory', 'watch', 'brown', 3, 0],
].map(([sample, name, type, sub, color, formality, warmth], i) => ({
  id: 'sample-' + sample, sample, name, type, sub, color, pattern: 'solid', formality, warmth, cut: true,
  created: 1700000000000 - i * 1000, wearCount: 0, lastWorn: '', laundry: false, isSample: true,
}));
