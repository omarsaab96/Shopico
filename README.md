# Shopico Monorepo

Monorepo containing:
- **backend**: Express + TypeScript + MongoDB + Mongoose + Zod + ImageKit direct upload auth
- **admin**: Vite + React + TypeScript orange-themed control panel
- **mobile**: Expo (React Native) + TypeScript + expo-router app for customers

## Quick start
**1) Install dependencies per package**
```
cd backend && npm install
cd ../admin && npm install
cd ../mobile && npm install
```

**2) Configure environment**
- Copy `backend/.env.example` -> `backend/.env` and set Mongo URI, JWT secrets, ImageKit keys, store location, delivery pricing.
- Copy `admin/.env.example` -> `admin/.env` and point `VITE_API_BASE` to the backend URL.
- Mobile uses `EXPO_PUBLIC_API_BASE` env when running (`EXPO_PUBLIC_API_BASE=http://localhost:4000/api npx expo start`).

**3) Run apps**
- Backend API: `cd backend` then `npm run dev`
- Admin panel: `cd admin` then `npm run dev`
- Mobile app: `cd mobile` then `npx expo start`

**4) Seed sample data and admin user**
```
cd backend
npm run seed
# defaults: admin@shopico.local / password123
```

## Backend highlights
- Auth: email/password, JWT access/refresh (cookies + body), role-based (customer/admin/staff)
- Models: Users, Categories, Products (ImageKit URLs + fileIds), Cart, Orders, Wallet + ledger, Points + RewardToken, Settings, Audit logs, Top-up requests
- Delivery fees: free up to 1 km, then 5,000 SYP per km (Haversine formula)
- Payments: COD, SHAM_CASH, BANK_TRANSFER, WALLET; admin can confirm SHAM/BANK
- Loyalty: points ledger (1 per 10k SYP subtotal), reward token at 100 pts for 80k SYP discount
- Membership: balance-based levels with grace days (configurable)
- ImageKit: `/api/uploads/imagekit-auth` returns signature/token for direct client uploads
- Tests: `npm test` covers delivery pricing + points helpers

## Admin panel
- Orange, modern theme; sidebar navigation
- Screens: Dashboard, Products (ImageKit upload + CRUD), Categories, Orders (status/payment confirmation), Users detail with wallet/points history, Wallet top-up approvals, Settings editor (delivery rules, thresholds, grace days), Audit log viewer
- Auth tokens stored locally (httpOnly cookies also supported by backend)

## Product selling units

- Products use `piece`, `g`, or `ml`. Prices, promotional prices and variant prices are per **one** selling unit. Quantities are positive whole pieces, grams or millilitres. For example, 250 g at 0.6 per gram costs 150.
- Excel import reads `واحدة القياس` (also `وحدة القياس`). A source price is per the unit in that row: kilogram and litre prices are divided by 1,000 when stored as g/ml. Countable packaging such as `علبة`, `كيس`, and `زوج` retains its label and package price. Units are never inferred from product names.
- Unsupported units are skipped with an import-preview reason. Changing the unit of a product with promotional or variant price overrides requires reviewing those prices first; import skips those changes.
- Existing products default to pieces. Re-import the unit-bearing Excel file or edit the product to populate its unit. Files without the column retain existing units. Carts with an outdated unit must select a quantity again.
- Order items retain their original unit, package label and rate for history and refunds. The app displays measured product rates per 100 g/ml and allows quantities to be typed in product details and the cart.

## Mobile app (Expo)

For Android publishing, follow [the release and policy checks](mobile/ANDROID_RELEASE.md). Native permission changes require a new app bundle; EAS Update alone does not apply them.

- expo-router navigation; SecureStore for tokens; AsyncStorage cart sync
- Screens: Auth (login/register/forgot), Home, Categories, Product details, Cart, Checkout (delivery breakdown + payment method + reward toggle), Orders list/details (status stepper), Wallet (top-up request + ledger), Membership (level, progress, congrats modal), Points (progress to reward), Profile, Settings
- Delivery fee preview uses Haversine on client; server recalculates on checkout
- upload updates
    ```
    cd mobile
    eas update --channel production --message "Update message"
    ```

## Notes
- ImageKit upload from admin uses the backend auth endpoint; store both `url` and `fileId` on products.
- REST base path: `/api`.
- Default delivery rules: free 1 km, 5,000 SYP each additional km (rounded up).

## Deployment
The project is deployed on a VPS using Nginx and PM2.

For a single Nginx reverse proxy, set `TRUST_PROXY=1` in the backend environment
and restrict direct access to the backend port. Nginx must overwrite
`X-Forwarded-For` with the client address (for example,
`proxy_set_header X-Forwarded-For $remote_addr;`). For multiple proxies, configure
the trusted hop count for that topology; direct deployments should use `0`.
Restart the backend after changing the environment. Without this setting, rate
limits can group all clients under Nginx's address. Authentication and other API
traffic each have a separate allowance of 200 requests per IP per 15 minutes in
production; a 429 response includes `Retry-After` and a JSON error message.

1) **Admin Deployment**<br/>
    The admin panel is a Vite React build built locally and deployed as static files served by Nginx on the VPS.
    
    **Server Location**<br/>
    Nginx serves this folder directly `/var/www/shopico/admin`<br/>
    
    **Deployment Script**<br/>
    Admin deployment is automated using a script `admin/deploy.sh`<br/><br/>
    The script performs the following steps:
    * Builds the admin panel locally
    * Removes old files from the VPS
    * Uploads the new build
    * Fixes file permissions
    * Reloads Nginx

    **1- Deploy Command**<br/>
    run:
    ```
    & "C:\Program Files\Git\bin\bash.exe" -lc "cd /c/Users/User/Desktop/Shopico/admin && ./deploy.sh"
    ```
    **2- Manual deploy**<br/>
    From the `admin` folder, run:
    ```
    npm run build
    ```
    Then upload the `dist` folder to the server
    ```
    scp -r dist/* root@SERVER_IP:/var/www/shopico/admin/
    ```
    Finally reload Nginx
    ```
    ssh root@SERVER_IP "systemctl reload nginx"
    ```

2) **Backend Deployment**<br/>
    The backend is a TypeScript Express API compiled to JavaScript and managed with PM2.<br/>
    Backend runs onport `PORT=4002`<br/>
    Nginx proxies `/api` requests to this port.

    **Server Location**<br/>
    Nginx serves this folder directly `/var/www/shopico/backend`<br/>

    **Backend structure**<br>
    ```
    backend
    ├── dist
    ├── node_modules
    ├── package.json
    ├── package-lock.json
    └── .env
    ```
    
    **Deployment Script**<br/>
    Admin deployment is automated using a script `admin/deploy.sh`<br/><br/>
    The script performs the following steps:
    * Builds the admin panel locally
    * Removes old files from the VPS
    * Uploads the new build
    * Fixes file permissions
    * Reloads Nginx

    **1- Deploy Command**<br/>
    run:
    ```
    & "C:\Program Files\Git\bin\bash.exe" -lc "cd /c/Users/User/Desktop/Shopico/backend && ./deploy.sh"
    ```
    **2- Manual deploy**<br/>
    Build backend locally.<br>
    From the `backend` folder, run:
    ```
    npm run build
    ```
    This generates the compiled application inside `dist`<br>

    Clear old compiled files on the server<br>
    On the VPS run:
    ```
    rm -rf /var/www/shopico/backend/dist/*
    ```

    Then upload the `dist` folder to the server
    ```
    scp -r dist/* root@SERVER_IP:/var/www/shopico/backend/dist/
    ```
    Restart backend<br>
    on the VPS run:
    ```
    pm2 restart shopico-backend
    ```

    Verify backend status<br>
    on the VPS run:
    ```
    pm2 status
    ```

    View logs<br>
    on the VPS run:
    ```
    pm2 logs shopico-backend -2000


## Restock requests

Staff with `products:view` and `restocks:create` can scan a product and use **Request restock** to request restocking. Enter a positive quantity and select a unit pill: pieces, boxes, grams, kilograms, millilitres or litres. Every restock unit is available for every product, with the selling unit selected initially. Requests preserve the selected unit independently of catalog pricing and do not convert quantities automatically. Pieces and boxes require whole quantities; measured units allow decimals. Optional notes can specify box contents or purchasing instructions.

The admin **Restock requests** page requires `restocks:view`. Users also granted `restocks:manage` can mark pending requests acquired or cancelled. Requests are scoped to assigned branches and record the product name, quantity, selected unit, requester, timestamps and resolving user. Resolution does not change inventory or product availability. Box sizes are not automatically converted.

Grant the new permissions through user permission management after deploying the backend, admin and mobile changes. Existing accounts keep their permissions until explicitly updated.

In admin order details, click an item row or picture (or focus the row and press Enter) to show item details beside the existing table in an equal-width split. Select another table row to switch items; close the details with × to restore the full-width table. Quantity, unit and price come from the order; product images and descriptions reflect the current catalog.


## Referral registration

All signed-in users can open **Profile → Invite a friend** for their personal QR code and permanent 12-character referral code, with copy/share actions. The QR contains `shopico://auth/register?referralCode=CODE`; registration accepts either scanning that invite or typing the code into the optional referral field. Codes are case-insensitive and surrounding spaces are ignored. Invalid or deleted-account codes must be corrected or cleared before registration.

`GET /api/auth/me/referral` assigns a code once to older accounts and returns the existing code on subsequent visits. New accounts receive their own code automatically. Registration stores the inviter in `User.referredBy`; profile edits cannot change that relationship or the user's code. A unique sparse MongoDB index enforces code uniqueness. No rewards or wallet credits are awarded by this feature.

Deploy the backend and mobile changes together and install the updated mobile dependencies. QR generation runs locally with the existing SVG support; scanning uses the existing camera module. Manual entry remains available when camera access is denied. Camera behavior and deep links should be smoke-tested on an installed app.


## Store pickup

Checkout offers **Delivery** or **Pick up in store**, using the currently selected branch. Pickup displays the store address, requires no customer address, and has no delivery fee or route calculation. The backend stores `fulfillmentType: PICKUP`, snapshots the store address/location, and enforces zero delivery charges. Existing orders and requests without this field continue to use delivery. Minimum order amounts, product coupons, payment methods and cancellation rules still apply; delivery-only coupons cannot be used for pickup.

Admin orders identify pickup explicitly and allow preparation without a driver. Marking a pickup order **Collected** uses the existing `DELIVERED` completion state, preserving points and payment processing. Cash pickup completion asks staff to confirm receipt and saves payment confirmation together with completion. Pickup orders cannot be assigned drivers, enter shipping, or use driver tracking. Deploy backend, admin and mobile changes together.


## Development barcode simulation

In an Expo development build, staff with `products:view` can open **Scan** and tap **Simulate scan (development)** to run barcode `8697480069140` through the normal branch-scoped product lookup and results flow. Camera access is not required for the simulation. The control and simulation handler are guarded by `__DEV__` and are unavailable to customers and production builds. Product results still come from the backend; the barcode must belong to a product in the staff member's selected/assigned branch.
