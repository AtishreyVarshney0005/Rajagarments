# Raja Garments backend

The backend uses Express and Node's built-in SQLite support. It stores the owner-managed catalogue, categories, manual orders, sessions, and carousel images in this folder.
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

Store customers can create an account or sign in from the account icon using their name, email address, and password. Phone number is not required for customer accounts. Registered customers, their email, signup date, and last sign-in are listed in the admin Customers view.

Orders are added and maintained manually by the owner. Payment status is a record only; no payment gateway or automatic checkout/order creation is configured.

## Data locations

- SQLite database: `database/raja-garments.sqlite`
- Uploaded carousel images: `backend/uploads/carousel/`

Back up these locations together. Set `DATABASE_PATH` and `UPLOADS_PATH` in `.env` to override them.
