const HANGER_IMAGE_FOLDERS = [
  { category: "Men", folder: "Men%20Cloth", count: 6 },
  { category: "Women", folder: "Women%20Cloth", count: 10 },
  { category: "Kids", folder: "Kids%20Cloth", count: 8 },
  { category: "New Born", folder: "New%20Born%20Cloth", count: 10 },
];

export const HANGER_BOOTSTRAP_PRODUCTS = HANGER_IMAGE_FOLDERS.flatMap(
  ({ category, folder, count }) => Array.from({ length: count }, (_, index) => {
    const image = `/${folder}/${index + 1}.webp`;
    return {
      name: `${category} hanger garment ${String(index + 1).padStart(2, "0")}`,
      type: category,
      category,
      price: 1,
      mrp: 1,
      stock: null,
      image,
      images: { front: image },
      isDraft: true,
      hangerAsset: true,
      needsProductDetails: true,
      seedName: `${category} hanger garment ${String(index + 1).padStart(2, "0")}`,
      seedPrice: 1,
    };
  }),
);
