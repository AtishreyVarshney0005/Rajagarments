export const REVIEWS = [
  { name: "Priya M.", text: "Amazing quality & perfect fit!", stars: 5 },
  { name: "Rahul S.", text: "Highly recommended!", stars: 5 },
  {
    name: "Rohan S.",
    text: "Perfect fit and really premium fabric.",
    stars: 5,
  },
  { name: "Anish M.", text: "Good quality, exactly as shown.", stars: 4 },
];

export const COLORS = [
  { name: "Olive", hex: "#6b7a45" },
  { name: "Navy", hex: "#16224a" },
  { name: "Maroon", hex: "#6a1b2a" },
  { name: "Grey", hex: "#555a5f" },
  { name: "Blue", hex: "#3f6fb5" },
  { name: "White", hex: "#f2f2ee" },
];

export function isStorefrontProduct(product) {
  return !product.isDraft || (product.hangerAsset && product.needsProductDetails);
}

const productImages = import.meta.glob("./assets/products/**/*.webp", {
  eager: true,
  import: "default",
});

function getProductImageSrcSet(path) {
  const prefix = path.replace(/\.webp$/i, "-");
  return Object.entries(productImages)
    .flatMap(([candidate, source]) => {
      if (!candidate.startsWith(prefix)) return [];
      const width = candidate.slice(prefix.length).match(/^(\d+)\.webp$/i)?.[1];
      return width ? [{ source, width: Number(width) }] : [];
    })
    .sort((a, b) => a.width - b.width)
    .map(({ source, width }) => `${source} ${width}w`)
    .join(", ");
}

const productAngleImages = Object.entries(productImages).reduce(
  (images, [path, image]) => {
    const match = path.match(
      /\/products\/([^/]+)\/(\d+)-(left|right|back)\.webp$/i,
    );
    if (!match) return images;

    const productKey = `${match[1]}/${match[2]}`;
    images[productKey] = {
      ...images[productKey],
      [match[3].toLowerCase()]: image,
    };
    return images;
  },
  {},
);

const productAngleImageSrcSets = Object.keys(productImages).reduce((sets, path) => {
  const match = path.match(/\/products\/([^/]+)\/(\d+)-(left|right|back)\.webp$/i);
  if (!match) return sets;

  const productKey = `${match[1]}/${match[2]}`;
  sets[productKey] = {
    ...sets[productKey],
    [match[3].toLowerCase()]: getProductImageSrcSet(path),
  };
  return sets;
}, {});

const productGroups = [
  { name: "Men", folder: "men", sizes: ["S", "M", "L", "XL", "XXL"] },
  { name: "Women", folder: "women", sizes: ["S", "M", "L", "XL", "XXL"] },
  { name: "Kids", folder: "kids", sizes: ["2Y", "3Y", "4Y", "5Y", "6Y"] },
  {
    name: "New Born",
    folder: "new-born",
    sizes: ["0-3M", "3-6M", "6-9M", "9-12M"],
  },
];

const collectionDescriptions = {
  Men: "An easy-to-style piece from our men's collection, made to fit naturally into everyday wardrobes. Pair it with your favourite essentials for a relaxed, put-together look.",
  Women: "A versatile style from our women's collection, ready for everyday outings or special plans. Pair it with your wardrobe favourites to make the look your own.",
  Kids: "A cheerful addition to our kids' collection, ready to pair with their favourite pieces for playtime, outings and family days.",
  "New Born": "A sweet everyday addition to our newborn collection, easy to coordinate with your little one's wardrobe.",
};

const imageProducts = productGroups.flatMap((group, groupIndex) =>
  Object.entries(productImages)
    .filter(
      ([path]) =>
        path.includes(`/products/${group.folder}/`) &&
        /\/\d+\.webp$/i.test(path),
    )
    .sort(([pathA], [pathB]) => {
      const numberA = Number(pathA.match(/\/(\d+)\.webp$/i)?.[1]);
      const numberB = Number(pathB.match(/\/(\d+)\.webp$/i)?.[1]);
      return numberA - numberB;
    })
    .map(([path, image]) => {
      const productNumber = Number(path.match(/\/(\d+)\.webp$/i)[1]);
      const id =
        productNumber <= 10
          ? groupIndex * 10 + productNumber
          : 41 + groupIndex * 10 + productNumber - 10;
      const color = COLORS[id % COLORS.length];
      const price = 1299 + (id % 4) * 200;
      return {
        id,
        name: `${group.name} Style ${String(productNumber).padStart(2, "0")}`,
        type: group.name,
        category: group.name,
        image,
        imageSrcSet: getProductImageSrcSet(path),
        imageSrcSets: {
          front: getProductImageSrcSet(path),
          ...(productAngleImageSrcSets[`${group.folder}/${productNumber}`] || {}),
        },
        images: {
          front: image,
          ...(productAngleImages[`${group.folder}/${productNumber}`] || {}),
        },
        imagePath: path,
        description: collectionDescriptions[group.name],
        stockStatus: ["In Stock", "Ready to Ship", "Secure Payment"],
        color,
        sizes: group.sizes,
        price,
        mrp: price + 1200,
        rating: 4.2 + (id % 5) / 10,
        reviews: 60 + id * 11,
        popularity: 100 - id,
      };
    }),
);

export const SHIRTS = [
  ...imageProducts,
  {
    id: 41,
    name: "Olive Shimmer Botanical Printed Crop Top",
    type: "Crop Top",
    category: "Women",
    color: COLORS[0],
    sizes: ["XS", "S", "M", "L", "XL", "2XL"],
    price: 701,
    mrp: 1298,
    rating: 0,
    reviews: 0,
    popularity: 101,
    stockStatus: ["In Stock", "Ready to Ship", "Secure Payment"],
    paymentMethods: ["Pay on Delivery"],
    returnPolicy: "15-Day Returns & Exchange Available",
    description:
      "A muted olive crop top with a botanical print and shimmer finish. Its sleeveless cut, V-neck and regular straight silhouette bring a polished, contemporary feel to fusion dressing.",
    productDetails: [
      ["Style Code", "SMUA6TU3267B"],
      ["Pattern", "Botanical"],
      ["Occasion", "Fusion"],
      ["Fabric", "Shimmer"],
      ["Net Quantity", "1N"],
      ["Colour", "Olive"],
      ["Product Category", "Crop Top"],
      ["Sleeve", "Sleeveless"],
      ["Fit", "Regular"],
      ["Neck", "V-Neck"],
    ],
    sizeFit: 'The model (height 5\'10") is wearing size S.',
    careInstructions: "Hand wash.",
    manufacturer:
      "SOCH APPARELS PRIVATE LIMITED, No 14, Bachammal Road, CoxTown, Bengaluru (Bangalore) Urban, Karnataka, 560005",
    countryOfOrigin: "India",
  },
];

export const inr = (amount) => `₹${amount.toLocaleString("en-IN")}`;
export const stockStatusFor = (product, fallback = "In stock") => {
  const isTracked = Number.isSafeInteger(product?.stock) && product.stock >= 0;
  const isOutOfStock = isTracked && product.stock === 0;
  return {
    isTracked,
    isOutOfStock,
    label: isTracked
      ? isOutOfStock ? "Out of stock" : `${product.stock} remaining`
      : product?.stockStatus?.[0] || fallback,
  };
};
export const discount = (product) =>
  Math.round(((product.mrp - product.price) / product.mrp) * 100);
export const matchesDiscountTier = (product, tier) => {
  const productDiscount = discount(product);
  return productDiscount >= tier && (tier === 60 || productDiscount < tier + 10);
};
export const paymentStatusLabel = (order) => {
  const paymentMethod = String(order.paymentMethod || "").toLowerCase().replace(/[^a-z]/g, "");
  return paymentMethod === "cod" || paymentMethod === "cashondelivery"
    ? "COD"
    : order.paymentStatus || "Pending";
};
export const fabricOf = (product) =>
  product.fabric ||
  product.productDetails?.find(
    ([label]) => label.toLowerCase() === "fabric",
  )?.[1] ||
  "";
