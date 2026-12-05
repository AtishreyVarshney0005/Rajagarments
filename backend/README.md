# Raja Garments backend

The backend uses Express and Node's built-in SQLite support. It stores the catalogue, owner-entered and customer checkout orders, customer account data, support workflows, sessions, and carousel images in this folder.
The database schema is defined in [database/schema.sql](../database/schema.sql) and applied automatically when the backend starts.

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

Existing owner-entered orders remain supported and are linked to registered customers by email. Customer checkout uses Razorpay; the backend recalculates product prices and coupon discounts, creates the provider order, verifies payment signatures and provider status, and processes eligible cancellation refunds. Tracked stock is checked before checkout and deducted after payment confirmation.

## Configure Razorpay

Add these values to `backend/.env`; never commit the file or send secret values through chat:

```env
RAZORPAY_KEY_ID=rzp_test_your_key_id
RAZORPAY_KEY_SECRET=your_key_secret
RAZORPAY_WEBHOOK_SECRET=your_webhook_secret
```

Use Razorpay test credentials for development and live credentials only in the production backend environment. Configure a Razorpay webhook at `/api/payments/razorpay/webhook` for `payment.captured`, `payment.failed`, `order.paid`, `refund.processed`, and `refund.failed`. Local webhook testing requires a publicly reachable HTTPS tunnel. Checkout fails with a configuration error until the backend keys are set; it does not mark unpaid orders as successful.

Customers must sign in and save a delivery address before checkout. Coupon codes are managed in the Admin **Coupons & offers** section and are revalidated by the backend at checkout. The support workflow uses persistent tickets; no WhatsApp contact number is configured. Invoices download as HTML files that can be printed or saved as PDF from a browser.

## Data locations

- SQLite database: `database/raja-garments.sqlite`
- Uploaded carousel images: `backend/uploads/carousel/`
- Private customer profile photos: `backend/private/customer-avatars/` (served only to the signed-in owner)

Back up these locations together. Set `DATABASE_PATH` and `UPLOADS_PATH` in `.env` to override them.
