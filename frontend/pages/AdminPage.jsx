import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpRight,
  Boxes,
  Check,
  ChevronRight,
  CircleAlert,
  Images,
  ImagePlus,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MessageSquare,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Shirt,
  Star,
  Store,
  Ticket,
  RotateCcw,
  Users,
  X,
} from "lucide-react";
import { COLORS, inr, isStorefrontProduct } from "../data.js";
import CarouselManager from "./CarouselManager.jsx";
import AdminLogin from "./AdminLogin.jsx";
import {
  CategoriesManager,
  CustomersManager,
  CouponsManager,
  CustomerRequestsManager,
  CustomerReviewsManager,
  OrdersManager,
  SupportTicketsManager,
} from "./AdminDataPages.jsx";
import {
  bootstrapAdmin,
  getAdminCustomers,
  getAdminSummary,
  getCurrentOwner,
  getCsrfToken,
  loginOwner,
  logoutOwner,
  saveAdminCategories,
  deleteAdminCoupon,
  getAdminCoupons,
  getAdminCustomerRequests,
  getAdminCustomerReviews,
  getAdminSupportTickets,
  uploadAdminProductImage,
  uploadAdminProductMedia,
  saveAdminOrders,
  saveAdminCoupon,
  saveAdminCustomerRequest,
  saveAdminCustomerReview,
  saveAdminSupportTicket,
} from "../adminApi.js";
import "./AdminPage.css";

const departments = ["Men", "Women", "Kids", "New Born", "Accessories"];
const MAX_PRODUCT_IMAGES = 7;
const PRODUCT_IMAGE_SLOTS = ["front", "left", "right", "back", "detail1", "detail2", "detail3"];
const EXTRA_PRODUCT_COLORS = [
  { name: "Black", hex: "#171717" },
  { name: "Charcoal", hex: "#424242" },
  { name: "Silver", hex: "#a7a9ac" },
  { name: "Cream", hex: "#f5f0df" },
  { name: "Ivory", hex: "#fffff0" },
  { name: "Off White", hex: "#f5f5f0" },
  { name: "Beige", hex: "#d8c3a5" },
  { name: "Tan", hex: "#bd8b5b" },
  { name: "Khaki", hex: "#c3b091" },
  { name: "Brown", hex: "#704b35" },
  { name: "Chocolate", hex: "#4b2e24" },
  { name: "Rust", hex: "#b7410e" },
  { name: "Red", hex: "#c62828" },
  { name: "Burgundy", hex: "#6d1f3a" },
  { name: "Wine", hex: "#722f37" },
  { name: "Pink", hex: "#e88ca5" },
  { name: "Rose", hex: "#c46a7b" },
  { name: "Magenta", hex: "#c2185b" },
  { name: "Fuchsia", hex: "#d000a8" },
  { name: "Peach", hex: "#f2ad91" },
  { name: "Orange", hex: "#e97824" },
  { name: "Mustard", hex: "#c59b22" },
  { name: "Yellow", hex: "#f2d13d" },
  { name: "Lavender", hex: "#b7a0d8" },
  { name: "Purple", hex: "#7044a0" },
  { name: "Violet", hex: "#8f00ff" },
  { name: "Indigo", hex: "#3f51b5" },
  { name: "Sky Blue", hex: "#77bde0" },
  { name: "Cyan", hex: "#00bcd4" },
  { name: "Aqua", hex: "#42d4c2" },
  { name: "Teal", hex: "#258f8b" },
  { name: "Turquoise", hex: "#40e0d0" },
  { name: "Green", hex: "#388e3c" },
  { name: "Emerald", hex: "#2e8b57" },
  { name: "Sage", hex: "#9caf88" },
  { name: "Mint", hex: "#8bc9aa" },
  { name: "Lime", hex: "#a5c83b" },
  { name: "Forest Green", hex: "#285b3c" },
  { name: "Coral", hex: "#f27669" },
  { name: "Silver", hex: "#c0c0c0" },
  { name: "Pink", hex: "#b76e79" },
];

function getProductImages(product) {
  const images = Object.entries(product?.images || {})
    .filter(([, src]) => typeof src === "string" && src);
  if (product?.image && !images.some(([, src]) => src === product.image)) {
    images.unshift(["front", product.image]);
  }
  return images.slice(0, MAX_PRODUCT_IMAGES).map(([slot, src], index) => ({
    id: `${slot}-${index}`,
    src,
    srcSet: product?.imageSrcSets?.[slot],
    file: null,
  }));
}

function isGifFile(file) {
  return file.type === "image/gif" || /\.gif$/i.test(file.name);
}

function isAnimatedMedia(media) {
  return (media.file && isGifFile(media.file)) || /\.(gif|webp)(?:[?#]|$)/i.test(media.src);
}

function ProductDialog({ product, categories, onClose, onSave }) {
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingStep, setSavingStep] = useState("");
  const [productImages, setProductImages] = useState(() => getProductImages(product));
  const [productVideo, setProductVideo] = useState(() => product?.video
    ? { id: "video-existing", src: product.video, file: null }
    : null);
  const colorOptions = [
    ...COLORS,
    ...EXTRA_PRODUCT_COLORS,
    ...(product?.availableColors || []),
    ...(product?.color ? [product.color] : []),
  ].filter((color, index, colors) => (
    color?.name && color?.hex
    && colors.findIndex((option) => option?.name?.toLowerCase() === color.name.toLowerCase()) === index
  ));
  const legacyColorOptions = [
    ...COLORS,
    ...(product?.color?.name && !COLORS.some((color) => color.name === product.color.name) ? [product.color] : []),
  ];
  const [customColors, setCustomColors] = useState([]);
  const [customColorName, setCustomColorName] = useState("");
  const [customColorHex, setCustomColorHex] = useState("#333333");
  const [customColorError, setCustomColorError] = useState("");
  const [availableColors, setAvailableColors] = useState(() => (
    product?.availableColors?.length
      ? product.availableColors
      : product
        ? product.needsProductDetails ? [] : legacyColorOptions
        : [COLORS[0]]
  ));
  const selectableColors = [...colorOptions, ...customColors];
  const imageObjectUrls = useRef(new Set());

  const addCustomColor = () => {
    const name = customColorName.trim();
    if (!name) {
      setCustomColorError("Enter a colour name.");
      return;
    }

    const existing = selectableColors.find((color) => color.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setAvailableColors((current) => current.some((color) => color.name.toLowerCase() === existing.name.toLowerCase())
        ? current
        : [...current, existing]);
      setCustomColorName("");
      setCustomColorError("");
      return;
    }

    const color = { name, hex: customColorHex };
    setCustomColors((current) => [...current, color]);
    setAvailableColors((current) => [...current, color]);
    setCustomColorName("");
    setCustomColorError("");
  };

  useEffect(() => {
    return () => {
      imageObjectUrls.current.forEach((url) => URL.revokeObjectURL(url));
      imageObjectUrls.current.clear();
    };
  }, []);

  const selectImages = (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;

    const remaining = Math.max(0, MAX_PRODUCT_IMAGES - productImages.length);
    const errors = [];
    const validFiles = files.filter((file) => {
      if (file.size > 8 * 1024 * 1024) {
        errors.push(`${file.name} is larger than 8 MB.`);
        return false;
      }
      if (!isGifFile(file) && !["image/avif", "image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        errors.push(`${file.name} is not a supported image format.`);
        return false;
      }
      return true;
    });
    if (validFiles.length > remaining) {
      errors.push(`You can add up to ${MAX_PRODUCT_IMAGES} product images.`);
    }

    const additions = validFiles.slice(0, remaining).map((file) => {
      const src = URL.createObjectURL(file);
      imageObjectUrls.current.add(src);
      return { id: src, src, file };
    });
    if (additions.length) {
      setProductImages((current) => [...current, ...additions]);
    }
    setFormError(errors.join(" "));
    event.target.value = "";
  };

  const removeProductImage = (imageId) => {
    const removed = productImages.find(({ id }) => id === imageId);
    if (removed?.file) {
      URL.revokeObjectURL(removed.src);
      imageObjectUrls.current.delete(removed.src);
    }
    setProductImages((current) => current.filter(({ id }) => id !== imageId));
    setFormError("");
  };

  const selectVideo = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const gif = isGifFile(file);
    const maxBytes = gif ? 8 * 1024 * 1024 : 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFormError(`${file.name} is larger than ${maxBytes / 1024 / 1024} MB.`);
    } else if (!gif && !["video/mp4", "video/webm"].includes(file.type) && !/\.(mp4|webm)$/i.test(file.name)) {
      setFormError(`${file.name} is not a supported GIF, MP4, or WebM animation.`);
    } else {
      const src = URL.createObjectURL(file);
      imageObjectUrls.current.add(src);
      setProductVideo({ id: src, src, file });
      setFormError("");
    }
    event.target.value = "";
  };

  const removeVideo = () => {
    if (productVideo?.file) {
      URL.revokeObjectURL(productVideo.src);
      imageObjectUrls.current.delete(productVideo.src);
    }
    setProductVideo(null);
  };

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    const category = String(form.get("category") || "").trim();
    const price = Number(form.get("price"));
    const mrp = Number(form.get("mrp")) || price;
    const stockValue = String(form.get("stock") || "").trim();
    const publish = form.get("publish") === "on";
    const sizes = [...new Set(String(form.get("sizes") || "")
      .split(",")
      .map((size) => size.trim())
      .filter(Boolean))];

    if (!name || !category || !Number.isFinite(price) || price <= 0) {
      setFormError("Add a product name, category, and valid price to continue.");
      return;
    }
    if (publish && (!availableColors.length || !sizes.length)) {
      setFormError("Choose at least one colour and enter at least one available size.");
      return;
    }
    if (product?.needsProductDetails && publish &&
        (name === product.seedName || price === product.seedPrice)) {
      setFormError("Enter the garment's real product name and selling price before publishing it.");
      return;
    }
    if (mrp < price) {
      setFormError("The original price must be the same as or higher than the selling price.");
      return;
    }
    if (stockValue && (!Number.isInteger(Number(stockValue)) || Number(stockValue) < 0)) {
      setFormError("Stock must be a whole number greater than or equal to zero.");
      return;
    }

    setSaving(true);
    setSavingStep("Uploading product media...");
    try {
      const images = {};
      const imageSrcSets = {};
      const uploadTasks = productImages.map((selectedImage, index) => async () => {
        const uploaded = selectedImage.file
          ? await uploadAdminProductImage(selectedImage.file)
          : null;
        const imageSrcSet = uploaded?.imageSrcSet ||
          (selectedImage.srcSet && !product?.imagePath ? selectedImage.srcSet : undefined);
        return {
          slot: PRODUCT_IMAGE_SLOTS[index],
          image: uploaded?.image || selectedImage.src,
          imageSrcSet,
        };
      });
      if (productVideo?.file) {
        uploadTasks.push(async () => ({
          video: (await uploadAdminProductMedia(productVideo.file)).media,
        }));
      }

      const uploadResults = [];
      for (let start = 0; start < uploadTasks.length; start += 3) {
        const batch = uploadTasks.slice(start, start + 3);
        const results = await Promise.allSettled(batch.map((uploadTask) => uploadTask()));
        const failed = results.find((result) => result.status === "rejected");
        if (failed) throw failed.reason;
        uploadResults.push(...results.map((result) => result.value));
      }
      let video = productVideo?.src || undefined;
      uploadResults.forEach((result) => {
        if (result.video) {
          video = result.video;
          return;
        }
        images[result.slot] = result.image;
        if (result.imageSrcSet) imageSrcSets[result.slot] = result.imageSrcSet;
      });
      const image = Object.values(images)[0] || "";
      const primaryColor = availableColors.find((color) => color.name === product?.color?.name) || availableColors[0];
      const nextProduct = {
        ...product,
        name,
        type: category,
        category,
        price,
        mrp,
        stock: stockValue ? Number(stockValue) : undefined,
        image: image || undefined,
        imageSrcSet: imageSrcSets.front,
        imageSrcSets: Object.keys(imageSrcSets).length ? imageSrcSets : undefined,
        images: Object.keys(images).length ? images : undefined,
        video,
        color: primaryColor,
        availableColors,
        sizes,
        isDraft: !publish,
        needsProductDetails: Boolean(product?.needsProductDetails &&
          (name === product.seedName || price === product.seedPrice)),
        seedName: product?.needsProductDetails && !publish ? product.seedName : undefined,
        seedPrice: product?.needsProductDetails && !publish ? product.seedPrice : undefined,
        rating: product?.rating || 0,
        reviews: product?.reviews || 0,
        popularity: product?.popularity || 0,
        description: product?.description || "",
        stockStatus: product?.stockStatus || ["In Stock", "Ready to Ship"],
      };
      setSavingStep("Saving to catalogue...");
      await onSave(nextProduct);
      onClose();
    } catch (error) {
      setFormError(error.message || "The product could not be saved.");
    } finally {
      setSaving(false);
      setSavingStep("");
    }
  };

  return (
    <div
      className="admin-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className="admin-product-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-product-title"
      >
        <div className="admin-modal-heading">
          <div>
            <span className="admin-overline">{product ? "CATALOGUE" : "NEW ARRIVAL"}</span>
            <h2 id="admin-product-title">{product ? "Edit product" : "Add a product"}</h2>
          </div>
          <button type="button" className="admin-icon-button" aria-label="Close dialog" onClick={onClose} disabled={saving}>
            <X size={19} />
          </button>
        </div>
        <form className="admin-product-form" onSubmit={submit}>
          {product?.isDraft && (
            <p className="admin-draft-guidance">
              {product.hangerAsset && product.needsProductDetails
                ? "This sample listing is visible on the storefront. Add accurate product details before publishing it as final."
                : "This garment is a draft. Add accurate product details before publishing it."}
            </p>
          )}
          <label>
            Product name
            <input name="name" defaultValue={product?.name || ""} maxLength="100" required autoFocus />
          </label>
          <div className="admin-form-row">
            <label>
              Department
              <select name="category" defaultValue={product?.category || departments[0]}>
                {[...new Set([...departments, ...categories])].map((category) => (
                  <option value={category} key={category}>{category}</option>
                ))}
              </select>
            </label>
            <label>
              Units in stock
              <input name="stock" type="number" min="0" step="1" defaultValue={product?.stock ?? ""} placeholder="Not tracked" />
            </label>
          </div>
          <div className="admin-form-row">
            <label>
              Selling price (₹)
              <input name="price" type="number" min="1" step="1" defaultValue={product?.price || ""} required />
            </label>
            <label>
              Original price (₹)
              <input
                name="mrp"
                type="number"
                min="1"
                step="1"
                defaultValue={product?.needsProductDetails ? "" : product?.mrp || ""}
              />
            </label>
          </div>
          <label className="admin-publish-toggle">
            <input name="publish" type="checkbox" defaultChecked={!product?.isDraft} disabled={saving} />
            <span>{product?.needsProductDetails ? "Publish as a final listing" : "Publish on the storefront"}</span>
          </label>
          <div className="admin-variant-field">
            <span>Available colours</span>
            <div className="admin-color-options" role="group" aria-label="Available product colours">
              {selectableColors.map((color) => {
                const selected = availableColors.some((availableColor) => availableColor.name === color.name);
                return (
                  <label className={`admin-color-option${selected ? " is-selected" : ""}`} key={color.name}>
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => setAvailableColors((current) => selected
                        ? current.filter((availableColor) => availableColor.name !== color.name)
                        : [...current, color])}
                      disabled={saving}
                    />
                    <span className="admin-color-swatch" style={{ backgroundColor: color.hex }} aria-hidden="true" />
                    <span>{color.name}</span>
                  </label>
                );
              })}
            </div>
            <div className="admin-custom-color">
              <span>Add another colour</span>
              <div className="admin-custom-color-controls">
                <input
                  value={customColorName}
                  onChange={(event) => { setCustomColorName(event.target.value); setCustomColorError(""); }}
                  maxLength="40"
                  placeholder="Colour name"
                  aria-label="Custom colour name"
                  disabled={saving}
                />
                <input
                  type="color"
                  value={customColorHex}
                  onChange={(event) => setCustomColorHex(event.target.value)}
                  aria-label="Choose custom colour"
                  disabled={saving}
                />
                <button type="button" className="admin-row-action-button" onClick={addCustomColor} disabled={saving}>Add colour</button>
              </div>
              {customColorError && <small role="alert">{customColorError}</small>}
            </div>
          </div>
          <label>
            Available sizes <span className="admin-label-optional">Separate sizes with commas</span>
            <input
              name="sizes"
              defaultValue={(product?.sizes || (product?.needsProductDetails ? [] : ["S", "M", "L", "XL"])).join(", ")}
              maxLength="200"
              placeholder="S, M, L, XL"
            />
          </label>
          <div className="admin-product-image-field">
            <span>Product images <span className="admin-label-optional">Optional · up to 7</span></span>
            <div className="admin-product-image-grid" role="list" aria-label="Selected product images">
              {productImages.map((image, index) => (
                <div className="admin-product-image-card" key={image.id} role="listitem">
                  <img src={image.src} alt={`Product image ${index + 1}`} />
                  <span className="admin-product-image-number">{index + 1}</span>
                  <button
                    type="button"
                    className="admin-product-image-remove"
                    aria-label={`Remove product image ${index + 1}`}
                    onClick={() => removeProductImage(image.id)}
                    disabled={saving}
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
              {productImages.length < MAX_PRODUCT_IMAGES && (
                <label className="admin-product-image-add">
                  <ImagePlus size={22} aria-hidden="true" />
                  <span>Add images</span>
                  <input
                    className="admin-product-image-input"
                    type="file"
                    accept=".avif,.gif,.jpg,.jpeg,.png,.webp,image/avif,image/gif,image/jpeg,image/png,image/webp"
                    onChange={selectImages}
                    aria-label="Upload up to seven product images from device"
                    multiple
                    disabled={saving}
                  />
                </label>
              )}
            </div>
            <span className="admin-product-image-help">
              {productImages.length} of {MAX_PRODUCT_IMAGES} images · JPEG, PNG, WebP, AVIF, or GIF · Up to 8 MB each
            </span>
          </div>
          <div className="admin-product-media-field">
            <span>Optional animation or video</span>
            <div className="admin-product-media-grid">
              <div className="admin-product-media-card">
                {productVideo ? (
                  <>
                    {isAnimatedMedia(productVideo) ? (
                      <img src={productVideo.src} alt="Product animation preview" />
                    ) : (
                      <video src={productVideo.src} muted preload="metadata" />
                    )}
                    <span className="admin-product-media-type">{isAnimatedMedia(productVideo) ? "ANIMATION" : "VIDEO"}</span>
                    <button type="button" onClick={removeVideo} disabled={saving} aria-label="Remove product media">
                      <X size={14} />
                    </button>
                  </>
                ) : (
                  <label>
                    <ImagePlus size={20} />
                    <span>Add animation</span>
                    <input type="file" accept=".gif,.mp4,.webm,image/gif,video/mp4,video/webm" onChange={selectVideo} disabled={saving} />
                  </label>
                )}
              </div>
            </div>
            <span className="admin-product-image-help">GIF up to 8 MB or MP4/WebM up to 25 MB · uploaded media is stored without AI background removal</span>
          </div>
          {formError && <p className="admin-form-error" role="alert">{formError}</p>}
          <div className="admin-modal-actions">
            <button type="button" className="admin-secondary-button" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="admin-primary-button" disabled={saving}>
              <Check size={16} /> {saving ? savingStep : product ? "Save changes" : "Add to catalogue"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function exportProducts(products) {
  const rows = [
    ["Product", "Department", "Price (INR)", "Original price (INR)", "Stock", "Status"],
    ...products.map((product) => [
      product.name,
      product.category,
      product.isDraft ? "" : product.price,
      product.isDraft ? "" : product.mrp,
      product.stock ?? "",
      product.isDraft ? "Draft" : "Published",
    ]),
  ];
  const csv = rows
    .map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\r\n");
  const downloadUrl = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = "raja-garments-catalogue.csv";
  link.click();
  URL.revokeObjectURL(downloadUrl);
}

export default function AdminPage({
  products,
  bootstrapProducts = [],
  bootstrapHangerProducts = [],
  onProductsChange,
  onProductSave,
  carouselSlides,
  onCarouselSlidesChange,
  onProductsLoaded,
  onCarouselLoaded,
  go,
}) {
  const [activeView, setActiveView] = useState("overview");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All departments");
  const [editingProduct, setEditingProduct] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [authenticated, setAuthenticated] = useState(false);
  const [ownerId, setOwnerId] = useState("");
  const [authError, setAuthError] = useState("");
  const [managedCategories, setManagedCategories] = useState(() =>
    [...new Set(["Men", "Women", "Kids", "New Born", "Accessories", ...products.map((product) => product.category).filter(Boolean)])].sort(),
  );
  const [orders, setOrders] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [summary, setSummary] = useState(null);
  const [customerRequests, setCustomerRequests] = useState([]);
  const [customerReviews, setCustomerReviews] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const initializationStarted = useRef(false);

  const applyAdminData = (data) => {
    setManagedCategories(data.categories);
    setOrders(data.orders);
    setCustomers(data.customers || []);
    setSummary(data.summary);
    onProductsLoaded(data.products);
    onCarouselLoaded(data.carousel);
  };

  const getBootstrapData = () => ({
    products: products.length ? products : bootstrapProducts,
    categories: managedCategories,
    hangerProducts: bootstrapHangerProducts,
    carousel: carouselSlides.map(({ imageBlob, ...slide }) => slide),
  });

  const initializeAdmin = async () => {
    await getCsrfToken();
    const owner = await getCurrentOwner();
    if (!owner.authenticated) return;
    setAuthenticated(true);
    setOwnerId(owner.userId);
    const data = await bootstrapAdmin(getBootstrapData());
    applyAdminData(data);
  };

  useEffect(() => {
    if (initializationStarted.current) return;
    initializationStarted.current = true;
    initializeAdmin().catch((error) => {
      console.error("Could not initialize the admin session.", error);
      setAuthError(error.message || "Could not connect to the admin backend.");
      setNotice(`Admin data could not be loaded: ${error.message}`);
    });
  }, []);

  const signIn = async (credentials) => {
    await getCsrfToken();
    const owner = await loginOwner(credentials);
    setAuthenticated(true);
    setOwnerId(owner.userId);
    setAuthError("");
    try {
      const data = await bootstrapAdmin(getBootstrapData());
      applyAdminData(data);
    } catch (error) {
      setNotice(`Signed in, but admin data could not be loaded: ${error.message}`);
    }
  };

  const categories = useMemo(
    () => [...new Set([...managedCategories, ...products.map((product) => product.category).filter(Boolean)])].sort(),
    [managedCategories, products],
  );
  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();
    return products.filter((product) => (
      (categoryFilter === "All departments" || product.category === categoryFilter) &&
      (!term || `${product.name} ${product.category}`.toLowerCase().includes(term))
    )).sort((a, b) => b.id - a.id);
  }, [categoryFilter, products, query]);
  const departmentCounts = useMemo(() => {
    const counts = new Map(categories.map((name) => [name, 0]));
    products.filter(isStorefrontProduct).forEach((product) => {
      counts.set(product.category, (counts.get(product.category) || 0) + 1);
    });
    return categories.map((name) => ({ name, count: counts.get(name) || 0 }));
  }, [categories, products]);
  const maxDepartmentCount = Math.max(1, ...departmentCounts.map((department) => department.count));
  const trackedUnits = summary?.inventoryUnits ?? products.reduce(
    (total, product) => total + (Number.isInteger(product.stock) ? product.stock : 0),
    0,
  );
  const lowStockCount = summary?.lowStockCount ?? products.filter(
    (product) => isStorefrontProduct(product) && Number.isInteger(product.stock) && product.stock <= 5,
  ).length;
  const draftCount = products.filter((product) => product.isDraft).length;
  const sampleDraftCount = products.filter((product) =>
    product.isDraft && product.hangerAsset && product.needsProductDetails,
  ).length;
  const hiddenDraftCount = draftCount - sampleDraftCount;
  const storefrontProductCount = products.filter(isStorefrontProduct).length;
  const paidSales = summary?.paidSales ?? 0;
  const customerCount = summary?.customerCount ?? customers.length;

  const saveProduct = async (nextProduct) => {
    const saved = await onProductSave(nextProduct, editingProduct?.id);
    setNotice(nextProduct.isDraft
      ? nextProduct.hangerAsset && nextProduct.needsProductDetails
        ? "Sample listing saved. Complete its details before publishing it as final."
        : "Draft saved. Publish it after completing its product details."
      : editingProduct ? "Product details saved." : "Product added to the catalogue.");
    setEditingProduct(null);
    getAdminSummary()
      .then(setSummary)
      .catch((error) => setNotice(`Product saved, but dashboard totals could not refresh: ${error.message}`));
    return saved;
  };
  const saveOrders = async (nextOrders) => {
    const saved = await saveAdminOrders(nextOrders);
    setOrders(saved);
    try {
      const [nextSummary, nextCustomers] = await Promise.all([getAdminSummary(), getAdminCustomers()]);
      setSummary(nextSummary);
      setCustomers(nextCustomers);
    } catch (error) {
      setNotice(`Order saved, but dashboard data could not refresh: ${error.message}`);
    }
    return saved;
  };
  const saveCategories = async (nextCategories) => {
    const saved = await saveAdminCategories(nextCategories);
    setManagedCategories(saved);
    try {
      setSummary(await getAdminSummary());
    } catch (error) {
      setNotice(`Category saved, but dashboard totals could not refresh: ${error.message}`);
    }
    return saved;
  };
  const openAdminView = (view) => {
    setActiveView(view);
    setNotice("");
    if (view === "customers") {
      getAdminCustomers()
        .then(setCustomers)
        .catch((error) => setNotice(`Customer data could not be refreshed: ${error.message}`));
    }
    if (view === "returns") {
      getAdminCustomerRequests()
        .then(setCustomerRequests)
        .catch((error) => setNotice(`Return requests could not be refreshed: ${error.message}`));
    }
    if (view === "support") {
      getAdminSupportTickets()
        .then(setSupportTickets)
        .catch((error) => setNotice(`Support tickets could not be refreshed: ${error.message}`));
    }
    if (view === "reviews") {
      getAdminCustomerReviews()
        .then(setCustomerReviews)
        .catch((error) => setNotice(`Reviews could not be refreshed: ${error.message}`));
    }
    if (view === "coupons") {
      getAdminCoupons()
        .then(setCoupons)
        .catch((error) => setNotice(`Coupons could not be refreshed: ${error.message}`));
    }
  };

  const updateCustomerRequest = async (id, details) => {
    const saved = await saveAdminCustomerRequest(id, details);
    setCustomerRequests((items) => items.map((item) => item.id === id ? saved : item));
    return saved;
  };
  const updateSupportTicket = async (id, details) => {
    const saved = await saveAdminSupportTicket(id, details);
    setSupportTickets((items) => items.map((item) => item.id === id ? saved : item));
    return saved;
  };
  const updateCustomerReview = async (id, status) => {
    const saved = await saveAdminCustomerReview(id, status);
    setCustomerReviews((items) => items.map((item) => item.id === id ? saved : item));
    return saved;
  };
  const saveCouponRecord = async (coupon, id) => {
    const saved = await saveAdminCoupon(coupon, id);
    setCoupons((items) => id ? items.map((item) => item.id === id ? saved : item) : [saved, ...items]);
    return saved;
  };
  const removeCouponRecord = async (id) => {
    await deleteAdminCoupon(id);
    setCoupons((items) => items.filter((item) => item.id !== id));
  };

  const removeProduct = async (product) => {
    if (!window.confirm(`Remove "${product.name}" from the catalogue?`)) return;
    try {
      await onProductsChange(products.filter((item) => item.id !== product.id));
      setNotice("Product removed from the catalogue.");
    } catch (error) {
      setNotice(`Product could not be removed: ${error.message}`);
      return;
    }
    try {
      setSummary(await getAdminSummary());
    } catch (error) {
      setNotice(`Product removed, but dashboard totals could not refresh: ${error.message}`);
    }
  };

  const openNewProduct = () => {
    setEditingProduct(null);
    setDialogOpen(true);
  };
  const openEditProduct = (product) => {
    setEditingProduct(product);
    setDialogOpen(true);
  };

  const sidebarItems = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "products", label: "Products", icon: Shirt, count: products.length },
    { id: "categories", label: "Categories", icon: Boxes, count: categories.length },
    { id: "carousel", label: "Homepage carousel", icon: Images, count: `${carouselSlides.length}/8` },
    { id: "orders", label: "Order management", icon: ShoppingBag, count: orders.length },
    { id: "customers", label: "Customers", icon: Users, count: customerCount },
    { id: "returns", label: "Returns & exchanges", icon: RotateCcw, count: customerRequests.length },
    { id: "reviews", label: "Product reviews", icon: Star, count: customerReviews.length },
    { id: "support", label: "Support tickets", icon: MessageSquare, count: supportTickets.length },
    { id: "coupons", label: "Coupons & offers", icon: Ticket, count: coupons.length },
  ];

  if (!authenticated) {
    return <AdminLogin onLogin={signIn} initialError={authError} />;
  }

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <button className="admin-brand" type="button" onClick={() => go("/")}>
          <img src="/logo.webp" alt="" />
          <span><strong>RAJA GARMENTS</strong><small>STORE ADMIN</small></span>
        </button>
        <span className="admin-nav-caption">WORKSPACE</span>
        <nav className="admin-nav" aria-label="Admin navigation">
          {sidebarItems.map(({ id, label, icon: Icon, count }) => (
            <button
              className={`admin-nav-item${activeView === id ? " is-active" : ""}`}
              type="button"
              onClick={() => openAdminView(id)}
              aria-current={activeView === id ? "page" : undefined}
              key={id}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
              {count !== undefined && <small>{count}</small>}
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-help-card">
            <span className="admin-help-icon"><LifeBuoy size={17} /></span>
            <strong>Need a hand?</strong>
          </div>
          <button className="admin-back-link" type="button" onClick={() => go("/")}>
            <ArrowLeft size={16} /> Back to storefront
          </button>
          <span className="admin-sidebar-version">RAJA GARMENTS · {new Date().getFullYear()}</span>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-breadcrumb"><Store size={15} /><span>Store</span><ChevronRight size={14} /><strong>Admin</strong></div>
          <div className="admin-topbar-actions">
            <span className="admin-local-badge"><span /> Backend connected</span>
            <button className="admin-store-button" type="button" onClick={() => go("/")}>
              View store <ArrowUpRight size={15} />
            </button>
            <button className="admin-logout-button" type="button" onClick={async () => {
              try {
                await logoutOwner();
                setAuthenticated(false);
                setOwnerId("");
              } catch (error) {
                setNotice(`Could not sign out: ${error.message}`);
              }
            }}>
              <LogOut size={17} /> Sign out {ownerId && <span className="admin-owner-id">({ownerId})</span>}
            </button>
          </div>
        </header>

        <div className="admin-content">
          {notice && (
            <div className="admin-notice" role="status">
              <Check size={16} /> {notice}
              <button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={15} /></button>
            </div>
          )}

          {activeView === "overview" && (
            <>
              <div className="admin-page-heading">
                <div>
                  <span className="admin-overline">YOUR STORE AT A GLANCE</span>
                  <h1>Good day, Admin<span>.</span></h1>
                  <p>Here’s what’s happening with your Raja Garments store.</p>
                </div>
                <button className="admin-primary-button" type="button" onClick={openNewProduct}>
                  <Plus size={17} /> Add product
                </button>
              </div>
              <section className="admin-stat-grid" aria-label="Store summary">
                <article className="admin-stat-card">
                  <div className="admin-stat-top"><span>CATALOGUE</span><i><Package size={17} /></i></div>
                  <strong>{storefrontProductCount}</strong><small>Storefront products</small>
                  <div className="admin-stat-foot"><span>Across {categories.length} departments</span></div>
                </article>
                <article className="admin-stat-card">
                  <div className="admin-stat-top"><span>ORDERS</span><i><ShoppingBag size={17} /></i></div>
                  <strong>{orders.length}</strong><small>Manual order records</small>
                  <div className="admin-stat-foot"><span>Owner-managed on this device</span></div>
                </article>
                <article className="admin-stat-card">
                  <div className="admin-stat-top"><span>INVENTORY</span><i><Shirt size={17} /></i></div>
                  <strong>{trackedUnits.toLocaleString("en-IN")}</strong><small>Units tracked</small>
                  <div className="admin-stat-foot"><span>{lowStockCount} products low or out of stock</span></div>
                </article>
                <article className="admin-stat-card">
                  <div className="admin-stat-top"><span>CUSTOMERS</span><i><Users size={17} /></i></div>
                  <strong>{customerCount}</strong><small>Registered and order contacts</small>
                  <div className="admin-stat-foot"><span>Customer contact records</span></div>
                </article>
                <article className="admin-stat-card">
                  <div className="admin-stat-top"><span>SALES</span><i><ShoppingBag size={17} /></i></div>
                  <strong>{inr(paidSales)}</strong><small>Marked paid</small>
                  <div className="admin-stat-foot"><span>Calculated from recorded payments</span></div>
                </article>
              </section>

              <section className="admin-overview-grid">
                <article className="admin-panel admin-department-panel">
                  <div className="admin-panel-heading">
                    <div><h2>Collection mix</h2><p>Products by department</p></div>
                    <button className="admin-text-button" type="button" onClick={() => setActiveView("categories")}>Manage categories <ChevronRight size={15} /></button>
                  </div>
                  <div className="admin-department-list">
                    {departmentCounts.map(({ name, count }) => (
                      <div className="admin-department-row" key={name}>
                        <div className="admin-department-label"><span>{name}</span><b>{count}</b></div>
                        <div className="admin-progress-track"><span style={{ width: `${(count / maxDepartmentCount) * 100}%` }} /></div>
                      </div>
                    ))}
                  </div>
                </article>

                <article className="admin-panel admin-stock-panel">
                  <div className="admin-panel-heading">
                    <div><h2>Stock attention</h2><p>Products with 5 units or fewer</p></div>
                    <span className="admin-alert-count">{lowStockCount}</span>
                  </div>
                  {lowStockCount ? (
                    <ul className="admin-low-stock-list">
                      {products.filter((product) => isStorefrontProduct(product) && Number.isInteger(product.stock) && product.stock <= 5).slice(0, 4).map((product) => (
                        <li key={product.id}>
                          <span className="admin-stock-initial">{product.name.slice(0, 1)}</span>
                          <span className="admin-low-stock-name"><b>{product.name}</b><small>{product.category}</small></span>
                          <strong>{product.stock === 0 ? "Out of stock" : `${product.stock} remaining`}</strong>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="admin-stock-empty"><Package size={25} /><p>No low-stock products</p><span>Set stock levels when editing a product.</span></div>
                  )}
                  <button className="admin-panel-link" type="button" onClick={() => setActiveView("products")}>Manage inventory <ArrowUpRight size={15} /></button>
                </article>
              </section>

              <section className="admin-panel admin-recent-panel">
                <div className="admin-panel-heading">
                  <div><h2>Recently added</h2><p>Your latest catalogue additions</p></div>
                  <button className="admin-text-button" type="button" onClick={() => setActiveView("products")}>All products <ChevronRight size={15} /></button>
                </div>
                <div className="admin-recent-products">
                  {[...products].filter(isStorefrontProduct).sort((a, b) => b.id - a.id).slice(0, 4).map((product) => (
                    <button type="button" className="admin-recent-product" key={product.id} onClick={() => { openEditProduct(product); }}>
                      <span className="admin-mini-product-image">{product.image ? <img src={product.image} alt="" /> : <Shirt size={19} />}</span>
                      <span><b>{product.name}</b><small>{product.category}</small></span>
                      <strong>{inr(product.price)}</strong>
                    </button>
                  ))}
                  {!products.some(isStorefrontProduct) && <p className="admin-empty-copy">Your storefront has no visible products yet. Add a product to get started.</p>}
                </div>
              </section>
            </>
          )}

          {activeView === "products" && (
            <>
              <div className="admin-page-heading">
                <div>
                  <span className="admin-overline">YOUR COLLECTION</span>
                  <h1>Products<span>.</span></h1>
                  <p>Manage your styles, pricing, and stock levels.</p>
                </div>
                <div className="admin-heading-actions">
                  <button className="admin-secondary-button" type="button" onClick={() => exportProducts(products)} disabled={!products.length}>
                    <ArrowDownToLine size={16} /> Export CSV
                  </button>
                  <button className="admin-primary-button" type="button" onClick={openNewProduct}>
                    <Plus size={17} /> Add product
                  </button>
                </div>
              </div>
              <section className="admin-panel admin-products-panel">
                <div className="admin-products-toolbar">
                  <label className="admin-search">
                    <Search size={17} />
                    <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products..." aria-label="Search products" />
                  </label>
                  <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} aria-label="Filter by department">
                    <option>All departments</option>
                    {categories.map((category) => <option key={category}>{category}</option>)}
                  </select>
                  <span className="admin-results-count">{filteredProducts.length} of {products.length} products</span>
                </div>
                <div className="admin-table-scroll">
                  <table className="admin-product-table">
                    <thead><tr><th>PRODUCT</th><th>DEPARTMENT</th><th>PRICE</th><th>STOCK</th><th><span className="admin-visually-hidden">Actions</span></th></tr></thead>
                    <tbody>
                      {filteredProducts.map((product) => (
                        <tr key={product.id}>
                          <td>
                            <div className="admin-table-product">
                              <span className="admin-table-image">{product.image ? <img src={product.image} alt="" loading="lazy" decoding="async" /> : <Shirt size={19} />}</span>
                              <span>
                                <b>{product.name}</b>
                                <small>{product.isDraft
                                  ? isStorefrontProduct(product)
                                    ? "Sample listing · add details to publish as final"
                                    : "Draft · hidden from storefront"
                                  : `RG-${String(product.id).padStart(4, "0")}`}</small>
                              </span>
                            </div>
                          </td>
                          <td><span className="admin-category-pill">{product.category}</span></td>
                          <td>{product.isDraft
                            ? isStorefrontProduct(product)
                              ? <><strong>{inr(product.price)}</strong><small className="admin-table-mrp">Sample price</small></>
                              : <span className="admin-stock-untracked">Add price before publishing</span>
                            : <><strong>{inr(product.price)}</strong>{product.mrp > product.price && <small className="admin-table-mrp">{inr(product.mrp)}</small>}</>}</td>
                          <td>
                            {Number.isInteger(product.stock) ? (
                              <span className={`admin-stock-status${product.stock <= 5 ? " is-low" : ""}`}>
                                <i /> {product.stock === 0 ? "Out of stock" : `${product.stock} remaining`}
                              </span>
                            ) : <span className="admin-stock-untracked">Not tracked</span>}
                          </td>
                          <td>
                            <div className="admin-row-actions">
                              <button type="button" onClick={() => openEditProduct(product)}>Edit</button>
                              <button type="button" onClick={() => removeProduct(product)} aria-label={`Remove ${product.name}`}>Remove</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {!filteredProducts.length && (
                        <tr><td colSpan="5"><div className="admin-no-results"><Search size={21} /><b>No products found</b><span>Try another search or department.</span></div></td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              {sampleDraftCount > 0 && (
                <p className="admin-catalogue-footnote">
                  <CircleAlert size={15} /> {sampleDraftCount} imported hanger garment{sampleDraftCount === 1 ? "" : "s"} are visible with sample details. Update their information before publishing them as final listings.
                </p>
              )}
              {hiddenDraftCount > 0 && (
                <p className="admin-catalogue-footnote">
                  <CircleAlert size={15} /> {hiddenDraftCount} draft product{hiddenDraftCount === 1 ? "" : "s"} remain hidden from the storefront.
                </p>
              )}
              <p className="admin-catalogue-footnote"><CircleAlert size={15} /> When stock is tracked, checkout checks availability and deducts stock after a confirmed payment.</p>
            </>
          )}

          {activeView === "orders" && <OrdersManager orders={orders} products={products} onOrdersChange={saveOrders} />}

          {activeView === "customers" && <CustomersManager customers={customers} />}
          {activeView === "returns" && <CustomerRequestsManager requests={customerRequests} onSave={updateCustomerRequest} />}
          {activeView === "reviews" && <CustomerReviewsManager reviews={customerReviews} onSave={updateCustomerReview} />}
          {activeView === "support" && <SupportTicketsManager tickets={supportTickets} onSave={updateSupportTicket} />}
          {activeView === "coupons" && <CouponsManager coupons={coupons} onSave={saveCouponRecord} onDelete={removeCouponRecord} />}

          {activeView === "categories" && (
            <CategoriesManager
              categories={categories}
              products={products}
              onCategoriesChange={saveCategories}
            />
          )}

          {activeView === "carousel" && (
            <CarouselManager
              slides={carouselSlides}
              onSlidesChange={onCarouselSlidesChange}
            />
          )}
        </div>
      </main>

      {dialogOpen && (
        <ProductDialog
          product={editingProduct}
          categories={categories}
          onClose={() => { setDialogOpen(false); setEditingProduct(null); }}
          onSave={saveProduct}
        />
      )}
    </div>
  );
}
