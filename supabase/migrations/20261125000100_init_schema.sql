-- ============================================================================
-- GANESH SWEETS - INITIAL RELATIONAL SCHEMA
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. SHOP SETTINGS
CREATE TABLE IF NOT EXISTS public.shop_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_name TEXT NOT NULL DEFAULT 'GANESH SWEETS',
  address TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  gstin TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  default_low_stock_threshold NUMERIC(12,3) NOT NULL DEFAULT 15 CHECK (default_low_stock_threshold >= 0),
  gst_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  gst_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (gst_rate_percent >= 0 AND gst_rate_percent <= 100),
  logo_url TEXT,
  whatsapp_cloud_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_shop_settings_updated_at ON public.shop_settings;
CREATE TRIGGER trg_shop_settings_updated_at
BEFORE UPDATE ON public.shop_settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. PROFILES (linked 1:1 to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shop_settings(id) ON DELETE RESTRICT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'staff')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_shop_id ON public.profiles(shop_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. CATEGORIES
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shop_settings(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_categories_shop_name UNIQUE (shop_id, name)
);

CREATE INDEX IF NOT EXISTS idx_categories_shop_id ON public.categories(shop_id);

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
BEFORE UPDATE ON public.categories
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. PRODUCTS
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shop_settings(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  selling_price NUMERIC(12,2) NOT NULL CHECK (selling_price >= 0),
  purchase_price NUMERIC(12,2) CHECK (purchase_price IS NULL OR purchase_price >= 0),
  current_stock NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  unit TEXT NOT NULL DEFAULT 'Piece',
  min_stock_level NUMERIC(12,3) NOT NULL DEFAULT 15 CHECK (min_stock_level >= 0),
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_shop_id ON public.products(shop_id);
CREATE INDEX IF NOT EXISTS idx_products_category_id ON public.products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_name ON public.products(shop_id, name);
CREATE INDEX IF NOT EXISTS idx_products_stock ON public.products(shop_id, current_stock);

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. CUSTOMERS
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shop_settings(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  mobile_normalized TEXT,
  whatsapp_number TEXT,
  email TEXT,
  address TEXT,
  is_walk_in BOOLEAN NOT NULL DEFAULT FALSE,
  total_purchases INTEGER NOT NULL DEFAULT 0 CHECK (total_purchases >= 0),
  total_amount_spent NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total_amount_spent >= 0),
  last_purchase_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customers_shop_id ON public.customers(shop_id);
CREATE INDEX IF NOT EXISTS idx_customers_name ON public.customers(shop_id, full_name);
CREATE UNIQUE INDEX IF NOT EXISTS uq_customers_shop_mobile_normalized
  ON public.customers(shop_id, mobile_normalized)
  WHERE mobile_normalized IS NOT NULL AND mobile_normalized <> '';

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
BEFORE UPDATE ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. SALES
CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shop_settings(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL UNIQUE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  sale_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  subtotal NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  grand_total NUMERIC(12,2) NOT NULL CHECK (grand_total >= 0),
  payment_method TEXT NOT NULL DEFAULT 'Cash' CHECK (payment_method IN ('Cash', 'UPI', 'Card', 'Other')),
  payment_status TEXT NOT NULL DEFAULT 'Paid' CHECK (payment_status IN ('Paid', 'Pending', 'Partial')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sales_shop_date ON public.sales(shop_id, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_created_by_date ON public.sales(created_by, sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON public.sales(customer_id);
CREATE INDEX IF NOT EXISTS idx_sales_invoice_number ON public.sales(invoice_number);

-- 7. SALE ITEMS
CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name_snapshot TEXT NOT NULL,
  unit_snapshot TEXT NOT NULL,
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  purchase_price_snapshot NUMERIC(12,2),
  line_total NUMERIC(12,2) NOT NULL CHECK (line_total >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_items_product_id ON public.sale_items(product_id);

-- 8. STOCK MOVEMENTS
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shop_settings(id) ON DELETE RESTRICT,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('sale', 'stock_in', 'adjustment', 'initial_stock')),
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
  previous_stock NUMERIC(12,3) NOT NULL CHECK (previous_stock >= 0),
  new_stock NUMERIC(12,3) NOT NULL CHECK (new_stock >= 0),
  related_sale_id UUID REFERENCES public.sales(id) ON DELETE SET NULL,
  updated_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_product_date ON public.stock_movements(product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_shop_date ON public.stock_movements(shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stock_movements_sale_id ON public.stock_movements(related_sale_id);

-- 9. DAILY INVOICE COUNTER
CREATE TABLE IF NOT EXISTS public.invoice_sequences (
  shop_id UUID NOT NULL REFERENCES public.shop_settings(id) ON DELETE CASCADE,
  invoice_date TEXT NOT NULL,
  last_seq INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (shop_id, invoice_date)
);

-- Seed default shop record if none exists
INSERT INTO public.shop_settings (
  shop_name,
  address,
  contact_phone,
  timezone,
  default_low_stock_threshold,
  gst_enabled,
  gst_rate_percent
)
SELECT
  'GANESH SWEETS',
  'Main Market Road, Near Clock Tower',
  '+91 98765 43210',
  'Asia/Kolkata',
  15,
  FALSE,
  0
WHERE NOT EXISTS (SELECT 1 FROM public.shop_settings);