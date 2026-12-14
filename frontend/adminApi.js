let csrfToken = "";

async function request(path, {
  method = "GET",
  body,
  formData = false,
  retryCsrf = true,
} = {}) {
  const headers = {};
  const mutating = !["GET", "HEAD"].includes(method);
  if (mutating) {
    if (!csrfToken) await getCsrfToken();
    headers["X-CSRF-Token"] = csrfToken;
  }
  if (body !== undefined && !formData) headers["Content-Type"] = "application/json";

  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers,
    body: body === undefined ? undefined : formData ? body : JSON.stringify(body),
  });
  if (response.status === 204) {
    if (!response.ok) throw new Error(`Request failed (${response.status}).`);
    return null;
  }
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    throw new Error(
      `The API returned a non-JSON response (${response.status}, ${response.headers.get("content-type") || "unknown content type"}). Check the Vercel API rewrite and backend status.`,
    );
  }
  if (
    retryCsrf &&
    mutating &&
    response.status === 403 &&
    payload.error === "Session expired. Refresh the page and try again."
  ) {
    csrfToken = "";
    await getCsrfToken();
    return request(path, { method, body, formData, retryCsrf: false });
  }
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  if (payload.csrfToken) csrfToken = payload.csrfToken;
  return payload;
}

export async function getCsrfToken() {
  const payload = await request("/api/auth/csrf");
  csrfToken = payload.csrfToken;
  return csrfToken;
}

export const getCurrentOwner = () => request("/api/auth/me");
export const loginOwner = (credentials) => request("/api/auth/login", { method: "POST", body: credentials });
export const logoutOwner = () => request("/api/auth/logout", { method: "POST", body: {} });
export const getCurrentCustomer = () => request("/api/auth/customer/me");
export const signupCustomer = (details) => request("/api/auth/customer/signup", { method: "POST", body: details });
export const loginCustomer = (credentials) => request("/api/auth/customer/login", { method: "POST", body: credentials });
export const logoutCustomer = () => request("/api/auth/customer/logout", { method: "POST", body: {} });
export const getCustomerAccountData = () => request("/api/customer/account");
export const updateCustomerProfile = (profile) => request("/api/customer/profile", { method: "PUT", body: profile });
export const uploadCustomerAvatar = (file) => {
  const formData = new FormData();
  formData.append("avatar", file, file.name || "profile-photo");
  return request("/api/customer/avatar", { method: "POST", body: formData, formData: true });
};
export const deleteCustomerAvatar = () => request("/api/customer/avatar", { method: "DELETE" });
export const changeCustomerPassword = (details) => request("/api/customer/password", { method: "PUT", body: details });
export const saveCustomerAddress = (address, id) => request(
  id ? `/api/customer/addresses/${id}` : "/api/customer/addresses",
  { method: id ? "PUT" : "POST", body: address },
);
export const deleteCustomerAddress = (id) => request(`/api/customer/addresses/${id}`, { method: "DELETE" });
export const saveCustomerWishlist = (productIds) => request("/api/customer/wishlist", { method: "PUT", body: { productIds } });
export const addRecentlyViewedProduct = (productId) =>
  request("/api/customer/recently-viewed", { method: "POST", body: { productId } });
export const markCustomerNotificationRead = (id) =>
  request(`/api/customer/notifications/${id}/read`, { method: "POST", body: {} });
export const createCustomerRequest = (details) =>
  request("/api/customer/requests", { method: "POST", body: details });
export const createCustomerTicket = (details) =>
  request("/api/customer/support-tickets", { method: "POST", body: details });
export const submitCustomerReview = (details) =>
  request("/api/customer/reviews", { method: "POST", body: details });
export const createCustomerCheckoutOrder = (details) =>
  request("/api/customer/checkout/orders", { method: "POST", body: details });
export const cancelCustomerOrder = (orderNumber) =>
  request(`/api/customer/orders/${encodeURIComponent(orderNumber)}/cancel`, { method: "POST", body: {} });
export const getAdminCustomerRequests = () => request("/api/admin/customer-requests");
export const saveAdminCustomerRequest = (id, details) =>
  request(`/api/admin/customer-requests/${id}`, { method: "PUT", body: details });
export const getAdminSupportTickets = () => request("/api/admin/support-tickets");
export const saveAdminSupportTicket = (id, details) =>
  request(`/api/admin/support-tickets/${id}`, { method: "PUT", body: details });
export const getAdminCustomerReviews = () => request("/api/admin/customer-reviews");
export const saveAdminCustomerReview = (id, status) =>
  request(`/api/admin/customer-reviews/${id}`, { method: "PUT", body: { status } });
export const getAdminCoupons = () => request("/api/admin/coupons");
export const saveAdminCoupon = (coupon, id) => request(
  id ? `/api/admin/coupons/${id}` : "/api/admin/coupons",
  { method: id ? "PUT" : "POST", body: coupon },
);
export const deleteAdminCoupon = (id) => request(`/api/admin/coupons/${id}`, { method: "DELETE" });
export const getProductReviews = (productId) => request(`/api/storefront/products/${productId}/reviews`);
export const getStorefrontCatalog = () => request("/api/storefront/catalog");
export const getStorefrontCarousel = () => request("/api/storefront/carousel");
export const getStorefrontAiHangerMedia = () => request("/api/storefront/ai-hanger/media");
export const getAdminCustomers = () => request("/api/admin/customers");
export const getAdminSummary = () => request("/api/admin/summary");

export const saveAdminProducts = (products) =>
  request("/api/admin/products", { method: "PUT", body: { products } });

export const createAdminProduct = (product) =>
  request("/api/admin/products", { method: "POST", body: product });

export const updateAdminProduct = (id, product) =>
  request(`/api/admin/products/${id}`, { method: "PUT", body: product });

export const uploadAdminProductImage = (file) => {
  const formData = new FormData();
  formData.append("image", file, file.name || "product-image");
  return request("/api/admin/products/images", { method: "POST", body: formData, formData: true });
};

export const uploadAdminProductMedia = (file) => {
  const formData = new FormData();
  formData.append("media", file, file.name || "product-media");
  return request("/api/admin/products/media", { method: "POST", body: formData, formData: true });
};

export const uploadAdminAiHangerMedia = (files, replaceId) => {
  const formData = new FormData();
  (Array.isArray(files) ? files : [files]).forEach((file) => {
    formData.append("media", file, file.name || "hanger.gif");
  });
  const path = replaceId
    ? `/api/admin/ai-hanger/media/${encodeURIComponent(replaceId)}`
    : "/api/admin/ai-hanger/media";
  return request(path, { method: replaceId ? "PUT" : "POST", body: formData, formData: true });
};
export const deleteAdminAiHangerMedia = (id) =>
  request(`/api/admin/ai-hanger/media/${encodeURIComponent(id)}`, { method: "DELETE" });
export const saveAdminAiHangerMediaOrder = (ids) =>
  request("/api/admin/ai-hanger/media/order", { method: "PUT", body: { ids } });

export const saveAdminCategories = (categories) =>
  request("/api/admin/categories", { method: "PUT", body: { categories } });

export const saveAdminOrders = (orders) =>
  request("/api/admin/orders", { method: "PUT", body: { orders } });

export function saveAdminCarousel(slides) {
  const formData = new FormData();
  const uploadedImages = [];
  const slideData = slides.map((slide) => {
    const { imageBlob, ...metadata } = slide;
    if (slide.sourceType === "upload" && imageBlob instanceof Blob) {
      metadata.uploadIndex = uploadedImages.length;
      uploadedImages.push(imageBlob);
    }
    return metadata;
  });
  formData.append("slides", JSON.stringify(slideData));
  uploadedImages.forEach((image, index) => {
    formData.append("images", image, image.name || `carousel-${index + 1}`);
  });
  return request("/api/admin/carousel", { method: "PUT", body: formData, formData: true });
}

export const bootstrapAdmin = (data) =>
  request("/api/admin/bootstrap", { method: "POST", body: data });
