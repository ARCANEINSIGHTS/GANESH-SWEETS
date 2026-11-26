# GANESH SWEETS – Shop & Inventory Management System

Web-based shop management, POS billing, PDF invoice generation, customer management, and inventory tracking platform for **GANESH SWEETS**, built with HTML5, CSS3, Vanilla JavaScript (ES Modules), Chart.js, jsPDF, and Supabase (PostgreSQL, Auth, Storage, Edge Functions).

## Folder Overview
- `index.html`, `login.html`, `dashboard.html`, `billing.html`, `inventory.html`, `products.html`, `customers.html`, `sales.html`, `reports.html`, `staff.html`, `settings.html`
- `assets/css/` — Theme (`style.css`), dashboard (`dashboard.css`), billing (`billing.css`), responsive styles (`responsive.css`)
- `assets/js/` — Supabase client (`supabase.js`), auth (`auth.js`), role/UI chrome (`permissions.js`), and page modules
- `supabase/migrations/` — SQL schema, RLS policies, atomic RPC functions (`complete_sale`, `add_stock`, `create_product_with_stock`), and storage bucket setup
- `supabase/functions/` — `admin-manage-staff` and `send-whatsapp-cloud` Edge Functions

## Local Development
1. Configure `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `assets/js/supabase.js`.
2. Serve the project over HTTP (e.g., `npx serve .` or `python -m http.server 8080`).
3. Open `http://localhost:8080/login.html` and sign in with an active account linked in `public.profiles`.