# Raja Garments backend

The backend uses Express, SQLite for local development, and PostgreSQL plus Supabase Storage in production. It stores the catalogue, owner-entered and customer checkout orders, customer account data, support workflows, sessions, and carousel images.
The SQLite schema is defined in [database/schema.sql](../database/schema.sql); the PostgreSQL schema is in [src/schema.postgres.sql](src/schema.postgres.sql). Both are applied automatically when the backend starts.

## Requirements

- Node.js 22.13 or newer
- npm

## Configure the owner account

From PowerShell, run these commands from the backend folder:

```powershell
Set-Location backend
Copy-Item .env.example .env
npm install
npm run hash-password
```

Paste the printed `ADMIN_PASSWORD_HASH` value into `backend/.env`. Choose a unique `ADMIN_USER_ID` there as well. The password itself is never written to a file. Do not commit `.env`.

The default `APP_ORIGIN` is `http://127.0.0.1:5173`; open the storefront using that exact address. Set `APP_ORIGIN` to the deployed storefront origin in production. Production must use HTTPS so session cookies are marked `Secure`.
The public XML sitemap is served at `/sitemap.xml` and uses `APP_ORIGIN` for the storefront and catalog product URLs.

## Run locally

Use two PowerShell terminals:

```powershell
Set-Location backend
npm run dev
```

```powershell
Set-Location frontend
npm run dev -- --host 127.0.0.1
```

Open `http://127.0.0.1:5173/admin`. On the first owner sign-in, the existing storefront catalogue and default carousel are imported once into SQLite. Later edits are stored on the server and appear for all storefront visitors.

Store customers can create an account or sign in from the account icon. My Account supports customer-specific profile photos, name/email/mobile/date-of-birth and password updates, saved delivery addresses, customer-linked order and payment history, order cancellation, downloadable HTML invoices, saved wishlist and recently viewed products, coupons, notifications, verified-purchase reviews, return/exchange requests, and support tickets. Email changes require the current password. Profile and order contact changes are synchronized with the Admin customer directory and linked orders; support ticket replies and order/request changes made in Admin are reflected in the customer account.

Existing owner-entered orders remain supported and are linked to registered customers by email. Customer checkout supports Cash on Delivery; the backend recalculates product prices and coupon discounts and checks/deducts tracked stock. The checkout WhatsApp button opens a prefilled message to +91 70220 07372 so customers can arrange payment; it does not place or confirm an order.

## Configure Razorpay

Add these values to `backend/.env` to configure the Razorpay payment APIs; never commit the file or send secret values through chat:

```env
RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your_key_secret
RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
```

Use Razorpay test credentials for development and live credentials only in the production backend environment. Configure a Razorpay webhook at `/api/payments/razorpay/webhook` for `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, and `refund.failed`. Local webhook testing requires a publicly reachable HTTPS tunnel. Any Razorpay payment flow requires the backend keys; unpaid orders are never marked as successful.

Customers must sign in and save a delivery address before placing a Cash on Delivery order. Coupon codes are managed in the Admin **Coupons & offers** section and are revalidated by the backend at checkout. The support workflow uses persistent tickets. Invoices download as HTML files that can be printed or saved as PDF from a browser.

## AI animation background removal

In Admin, GIF product images and GIF/MP4/WebM product media are processed automatically. The **AI hanger media** section also lets the owner replace the storefront hanger animation. Processing runs locally in the backend; uploaded media is not sent to a third-party background-removal service. Processed animations are saved as transparent WebP and stored with the product uploads.

GIF uploads are limited to 8 MB, video uploads to 25 MB, and animations to 15 seconds (120 frames at 8 fps). Frames are resized to at most 512 pixels before inference. Longer animations or unsupported/corrupt media are rejected rather than silently truncated. Ordinary still product images keep their existing behavior.

The local inference dependency, `@imgly/background-removal-node`, is licensed under AGPL-3.0. Review and comply with its license obligations before making this network-accessible backend available; use a separately licensed commercial option if AGPL terms are unsuitable.

## Data locations

- SQLite database: `database/raja-garments.sqlite`
- Uploaded carousel images: `backend/uploads/carousel/`
- Uploaded product images and processed animations: `backend/uploads/products/` (up to 7 images per product, 8 MB per image)
- Private customer profile photos: `backend/private/customer-avatars/` (served only to the signed-in owner)

Back up these locations together. Set `DATABASE_PATH` and `UPLOADS_PATH` in `.env` to override them.

## Free full-stack deployment

The production setup uses a Vercel-hosted frontend, a Render free web service for this API, and a Supabase free project for PostgreSQL and image storage. Free-tier availability, quotas, and sleep behavior are controlled by those providers; Render's local filesystem is ephemeral and must not be used for production data.

1. Create a Supabase project and copy its database connection string and project URL. Use the Supavisor **session pooler** connection string if the direct database host is not reachable from Render. Keep the service-role key private.
2. Create a Render Blueprint from the repository root using `render.yaml`. Set the prompted secrets in Render's environment dashboard: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_USER_ID`, `ADMIN_PASSWORD_HASH`, and `APP_ORIGIN`. `APP_ORIGIN` must be the exact HTTPS origin of the Vercel storefront, without a trailing slash. The backend creates its PostgreSQL schema and the `carousel`, `products`, and `customer-avatars` storage buckets at startup.
3. The frontend's [vercel.json](../frontend/vercel.json) routes `/api/:path*` and `/uploads/:path*` through the Render service named `raja-garments-api`. If Render assigned a different public hostname, update both rewrite destinations to that hostname and redeploy the frontend. Requests must stay same-origin so session cookies work. Set the Vercel project to allow public access if the store should be publicly viewable.
4. Verify `/api/health`, the product catalogue, owner sign-in, customer sign-in, and image uploads. A fresh production database starts empty; local SQLite customer/order data is not migrated.
5. To enable checkout, add the Razorpay credentials listed above to Render's environment. Until then, checkout reports a configuration error and does not create paid orders.

Do not paste provider credentials into chat or commit them to the repository. Enter them only in the provider's secret environment-variable form.
