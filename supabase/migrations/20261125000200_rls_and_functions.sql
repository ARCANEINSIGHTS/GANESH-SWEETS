-- ============================================================================
-- GANESH SWEETS - RLS POLICIES & ATOMIC TRANSACTION FUNCTIONS
-- ============================================================================

-- Helper functions reading current user's profile safely
CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS TABLE (
  id UUID,
  shop_id UUID,
  role TEXT,
  is_active BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.shop_id, p.role, p.is_active
  FROM public.profiles p
  WHERE p.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.current_shop_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT shop_id FROM public.get_my_profile() WHERE is_active = TRUE LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_member()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT is_active FROM public.get_my_profile() LIMIT 1), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT (is_active = TRUE AND role = 'admin') FROM public.get_my_profile() LIMIT 1),
    FALSE
  );
$$;

CREATE OR REPLACE FUNCTION public.normalize_phone(raw_phone TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT NULLIF(regexp_replace(COALESCE(raw_phone, ''), '[^0-9]', '', 'g'), '');
$$;

CREATE OR REPLACE FUNCTION public.generate_invoice_number(p_shop_id UUID, p_tz TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date_str TEXT;
  v_next_seq INTEGER;
BEGIN
  v_date_str := to_char(timezone(COALESCE(NULLIF(p_tz, ''), 'Asia/Kolkata'), NOW()), 'YYYYMMDD');

  INSERT INTO public.invoice_sequences (shop_id, invoice_date, last_seq)
  VALUES (p_shop_id, v_date_str, 1)
  ON CONFLICT (shop_id, invoice_date)
  DO UPDATE SET last_seq = public.invoice_sequences.last_seq + 1
  RETURNING last_seq INTO v_next_seq;

  RETURN 'GS-' || v_date_str || '-' || lpad(v_next_seq::TEXT, 4, '0');
END;
$$;

-- Enable Row Level Security
ALTER TABLE public.shop_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_sequences ENABLE ROW LEVEL SECURITY;

-- SHOP SETTINGS POLICIES
DROP POLICY IF EXISTS shop_settings_select ON public.shop_settings;
CREATE POLICY shop_settings_select
ON public.shop_settings FOR SELECT
TO authenticated
USING (id = public.current_shop_id() AND public.is_active_member());

DROP POLICY IF EXISTS shop_settings_update_admin ON public.shop_settings;
CREATE POLICY shop_settings_update_admin
ON public.shop_settings FOR UPDATE
TO authenticated
USING (id = public.current_shop_id() AND public.is_admin())
WITH CHECK (id = public.current_shop_id() AND public.is_admin());

-- PROFILES POLICIES
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select
ON public.profiles FOR SELECT
TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_active_member());

DROP POLICY IF EXISTS profiles_insert_admin ON public.profiles;
CREATE POLICY profiles_insert_admin
ON public.profiles FOR INSERT
TO authenticated
WITH CHECK (shop_id = public.current_shop_id() AND public.is_admin());

DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
CREATE POLICY profiles_update_admin
ON public.profiles FOR UPDATE
TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_admin())
WITH CHECK (shop_id = public.current_shop_id() AND public.is_admin());

DROP POLICY IF EXISTS profiles_update_self_safe ON public.profiles;
CREATE POLICY profiles_update_self_safe
ON public.profiles FOR UPDATE
TO authenticated
USING (id = auth.uid() AND is_active = TRUE)
WITH CHECK (
  id = auth.uid()
  AND is_active = TRUE
  AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
  AND shop_id = (SELECT p.shop_id FROM public.profiles p WHERE p.id = auth.uid())
);

-- CATEGORIES POLICIES
DROP POLICY IF EXISTS categories_select ON public.categories;
CREATE POLICY categories_select
ON public.categories FOR SELECT
TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_active_member());

DROP POLICY IF EXISTS categories_admin_write ON public.categories;
CREATE POLICY categories_admin_write
ON public.categories FOR ALL
TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_admin())
WITH CHECK (shop_id = public.current_shop_id() AND public.is_admin());

-- PRODUCTS POLICIES
DROP POLICY IF EXISTS products_select ON public.products;
CREATE POLICY products_select
ON public.products FOR SELECT
TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_active_member());

DROP POLICY IF EXISTS products_admin_insert ON public.products;
CREATE POLICY products_admin_insert
ON public.products FOR INSERT
TO authenticated
WITH CHECK (shop_id = public.current_shop_id() AND public.is_admin());

DROP POLICY IF EXISTS products_admin_update ON public.products;
CREATE POLICY products_admin_update
ON public.products FOR UPDATE
TO authenticated
WITH CHECK (shop_id = public.current_shop_id() AND public.is_admin());

DROP POLICY IF EXISTS products_admin_delete ON public.products;
CREATE POLICY products_admin_delete
ON public.products FOR DELETE
TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_admin());

-- CUSTOMERS POLICIES
DROP POLICY IF EXISTS customers_select ON public.customers;
CREATE POLICY customers_select
ON public.customers FOR SELECT
TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_active_member());

DROP POLICY IF EXISTS customers_insert ON public.customers;
CREATE POLICY customers_insert
ON public.customers FOR INSERT
TO authenticated
WITH CHECK (shop_id = public.current_shop_id() AND public.is_active_member());

DROP POLICY IF EXISTS customers_update ON public.customers;
CREATE POLICY customers_update
ON public.customers FOR UPDATE
TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_active_member())
WITH CHECK (shop_id = public.current_shop_id() AND public.is_active_member());

DROP POLICY IF EXISTS customers_delete_admin ON public.customers;
CREATE POLICY customers_delete_admin
ON public.customers FOR DELETE
TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_admin());

-- SALES POLICIES
DROP POLICY IF EXISTS sales_select ON public.sales;
CREATE POLICY sales_select
ON public.sales FOR SELECT
TO authenticated
USING (
  shop_id = public.current_shop_id()
  AND public.is_active_member()
  AND (public.is_admin() OR created_by = auth.uid())
);

-- SALE ITEMS POLICIES
DROP POLICY IF EXISTS sale_items_select ON public.sale_items;
CREATE POLICY sale_items_select
ON public.sale_items FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sales s
    WHERE s.id = sale_items.sale_id
      AND s.shop_id = public.current_shop_id()
      AND public.is_active_member()
      AND (public.is_admin() OR s.created_by = auth.uid())
  )
);

-- STOCK MOVEMENTS POLICIES
DROP POLICY IF EXISTS stock_movements_select ON public.stock_movements;
CREATE POLICY stock_movements_select
ON public.stock_movements FOR SELECT
TO authenticated
USING (shop_id = public.current_shop_id() AND public.is_active_member());

-- ATOMIC FUNCTION 1: COMPLETE SALE
CREATE OR REPLACE FUNCTION public.complete_sale(
  p_items JSONB,
  p_customer JSONB DEFAULT '{"mode":"walk_in"}'::JSONB,
  p_discount_amount NUMERIC DEFAULT 0,
  p_payment_method TEXT DEFAULT 'Cash',
  p_payment_status TEXT DEFAULT 'Paid'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_shop_id UUID;
  v_role TEXT;
  v_is_active BOOLEAN;
  v_tz TEXT;
  v_gst_enabled BOOLEAN;
  v_gst_rate NUMERIC(5,2);
  v_invoice_number TEXT;
  v_sale_id UUID;

  v_customer_mode TEXT;
  v_customer_id UUID;
  v_cust_name TEXT;
  v_cust_mobile_raw TEXT;
  v_cust_mobile_norm TEXT;
  v_cust_whatsapp TEXT;
  v_cust_email TEXT;
  v_cust_address TEXT;

  v_item JSONB;
  v_prod_id UUID;
  v_qty NUMERIC(12,3);
  v_prod RECORD;
  v_line_total NUMERIC(12,2);

  v_subtotal NUMERIC(12,2) := 0;
  v_discount NUMERIC(12,2) := COALESCE(p_discount_amount, 0);
  v_tax NUMERIC(12,2) := 0;
  v_grand_total NUMERIC(12,2) := 0;
  v_new_stock NUMERIC(12,3);
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT p.shop_id, p.role, p.is_active
  INTO v_shop_id, v_role, v_is_active
  FROM public.profiles p
  WHERE p.id = v_user_id;

  IF v_shop_id IS NULL OR v_is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Inactive or unauthorized user profile';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Sale must contain at least one product';
  END IF;

  IF v_discount < 0 THEN
    RAISE EXCEPTION 'Discount cannot be negative';
  END IF;

  IF p_payment_method NOT IN ('Cash', 'UPI', 'Card', 'Other') THEN
    RAISE EXCEPTION 'Invalid payment method';
  END IF;

  IF p_payment_status NOT IN ('Paid', 'Pending', 'Partial') THEN
    RAISE EXCEPTION 'Invalid payment status';
  END IF;

  SELECT timezone, gst_enabled, gst_rate_percent
  INTO v_tz, v_gst_enabled, v_gst_rate
  FROM public.shop_settings
  WHERE id = v_shop_id;

  v_customer_mode := COALESCE(p_customer->>'mode', 'walk_in');

  IF v_customer_mode = 'existing' THEN
    v_customer_id := NULLIF(p_customer->>'customer_id', '')::UUID;
    IF v_customer_id IS NULL THEN
      RAISE EXCEPTION 'Existing customer ID is required';
    END IF;
    SELECT id, full_name INTO v_customer_id, v_cust_name
    FROM public.customers
    WHERE id = v_customer_id AND shop_id = v_shop_id;
    IF v_customer_id IS NULL THEN
      RAISE EXCEPTION 'Selected customer not found';
    END IF;

  ELSIF v_customer_mode = 'new' THEN
    v_cust_name := trim(COALESCE(p_customer->>'full_name', ''));
    v_cust_mobile_raw := trim(COALESCE(p_customer->>'mobile', ''));
    v_cust_mobile_norm := public.normalize_phone(v_cust_mobile_raw);
    v_cust_whatsapp := NULLIF(trim(COALESCE(p_customer->>'whatsapp', '')), '');
    v_cust_email := NULLIF(trim(COALESCE(p_customer->>'email', '')), '');
    v_cust_address := NULLIF(trim(COALESCE(p_customer->>'address', '')), '');

    IF v_cust_name = '' THEN
      RAISE EXCEPTION 'Customer name is required';
    END IF;

    IF v_cust_mobile_norm IS NOT NULL THEN
      SELECT id, full_name INTO v_customer_id, v_cust_name
      FROM public.customers
      WHERE shop_id = v_shop_id AND mobile_normalized = v_cust_mobile_norm;
    END IF;

    IF v_customer_id IS NULL THEN
      INSERT INTO public.customers (
        shop_id, full_name, mobile_normalized, whatsapp_number, email, address, is_walk_in
      )
      VALUES (
        v_shop_id,
        v_cust_name,
        v_cust_mobile_norm,
        COALESCE(v_cust_whatsapp, NULLIF(v_cust_mobile_raw, '')),
        v_cust_email,
        v_cust_address,
        FALSE
      )
      RETURNING id INTO v_customer_id;
    END IF;

  ELSE
    SELECT id, full_name INTO v_customer_id, v_cust_name
    FROM public.customers
    WHERE shop_id = v_shop_id AND is_walk_in = TRUE
    LIMIT 1;

    IF v_customer_id IS NULL THEN
      INSERT INTO public.customers (shop_id, full_name, is_walk_in)
      VALUES (v_shop_id, 'Walk-In Customer', TRUE)
      RETURNING id, full_name INTO v_customer_id, v_cust_name;
    END IF;
  END IF;

  CREATE TEMP TABLE tmp_sale_lines (
    product_id UUID PRIMARY KEY,
    product_name TEXT NOT NULL,
    unit TEXT NOT NULL,
    quantity NUMERIC(12,3) NOT NULL,
    unit_price NUMERIC(12,2) NOT NULL,
    purchase_price NUMERIC(12,2),
    previous_stock NUMERIC(12,3) NOT NULL,
    new_stock NUMERIC(12,3) NOT NULL,
    line_total NUMERIC(12,2) NOT NULL
  ) ON COMMIT DROP;

  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(p_items)
    ORDER BY (value->>'product_id')::UUID
  LOOP
    v_prod_id := (v_item->>'product_id')::UUID;
    v_qty := (v_item->>'quantity')::NUMERIC(12,3);

    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Product quantity must be greater than zero';
    END IF;

    SELECT id, name, unit, selling_price, purchase_price, current_stock, is_active
    INTO v_prod
    FROM public.products
    WHERE id = v_prod_id AND shop_id = v_shop_id
    FOR UPDATE;

    IF v_prod.id IS NULL OR v_prod.is_active IS NOT TRUE THEN
      RAISE EXCEPTION 'Product not found or inactive: %', v_prod_id;
    END IF;

    IF v_prod.current_stock < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for "%". Available: %, Requested: %',
        v_prod.name, v_prod.current_stock, v_qty;
    END IF;

    v_new_stock := v_prod.current_stock - v_qty;
    v_line_total := round(v_qty * v_prod.selling_price, 2);

    INSERT INTO tmp_sale_lines (
      product_id, product_name, unit, quantity, unit_price,
      purchase_price, previous_stock, new_stock, line_total
    )
    VALUES (
      v_prod.id, v_prod.name, v_prod.unit, v_qty, v_prod.selling_price,
      v_prod.purchase_price, v_prod.current_stock, v_new_stock, v_line_total
    )
    ON CONFLICT (product_id) DO UPDATE SET
      quantity = tmp_sale_lines.quantity + EXCLUDED.quantity,
      new_stock = tmp_sale_lines.previous_stock - (tmp_sale_lines.quantity + EXCLUDED.quantity),
      line_total = round((tmp_sale_lines.quantity + EXCLUDED.quantity) * tmp_sale_lines.unit_price, 2);
  END LOOP;

  SELECT COALESCE(SUM(line_total), 0) INTO v_subtotal FROM tmp_sale_lines;

  IF EXISTS (SELECT 1 FROM tmp_sale_lines WHERE new_stock < 0) THEN
    RAISE EXCEPTION 'Combined quantity exceeds available stock for one or more products';
  END IF;

  IF v_discount > v_subtotal THEN
    RAISE EXCEPTION 'Discount (₹%) cannot exceed subtotal (₹%)', v_discount, v_subtotal;
  END IF;

  IF COALESCE(v_gst_enabled, FALSE) AND COALESCE(v_gst_rate, 0) > 0 THEN
    v_tax := round(((v_subtotal - v_discount) * v_gst_rate) / 100.0, 2);
  ELSE
    v_tax := 0;
  END IF;

  v_grand_total := round(v_subtotal - v_discount + v_tax, 2);
  v_invoice_number := public.generate_invoice_number(v_shop_id, v_tz);

  INSERT INTO public.sales (
    shop_id, invoice_number, customer_id, created_by, sale_date,
    subtotal, discount_amount, tax_amount, grand_total,
    payment_method, payment_status
  )
  VALUES (
    v_shop_id, v_invoice_number, v_customer_id, v_user_id, NOW(),
    v_subtotal, v_discount, v_tax, v_grand_total,
    p_payment_method, p_payment_status
  )
  RETURNING id INTO v_sale_id;

  INSERT INTO public.sale_items (
    sale_id, product_id, product_name_snapshot, unit_snapshot,
    quantity, unit_price, purchase_price_snapshot, line_total
  )
  SELECT
    v_sale_id, product_id, product_name, unit,
    quantity, unit_price, purchase_price, line_total
  FROM tmp_sale_lines;

  UPDATE public.products p
  SET current_stock = t.new_stock
  FROM tmp_sale_lines t
  WHERE p.id = t.product_id;

  INSERT INTO public.stock_movements (
    shop_id, product_id, movement_type, quantity,
    previous_stock, new_stock, related_sale_id, updated_by, notes
  )
  SELECT
    v_shop_id, product_id, 'sale', quantity,
    previous_stock, new_stock, v_sale_id, v_user_id,
    'Invoice ' || v_invoice_number
  FROM tmp_sale_lines;

  UPDATE public.customers
  SET
    total_purchases = total_purchases + 1,
    total_amount_spent = total_amount_spent + v_grand_total,
    last_purchase_at = NOW()
  WHERE id = v_customer_id;

  RETURN jsonb_build_object(
    'sale_id', v_sale_id,
    'invoice_number', v_invoice_number,
    'customer_id', v_customer_id,
    'subtotal', v_subtotal,
    'discount_amount', v_discount,
    'tax_amount', v_tax,
    'grand_total', v_grand_total
  );
END;
$$;

-- ATOMIC FUNCTION 2: ADD STOCK (ADMIN ONLY)
CREATE OR REPLACE FUNCTION public.add_stock(
  p_product_id UUID,
  p_added_quantity NUMERIC,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_shop_id UUID;
  v_prev_stock NUMERIC(12,3);
  v_new_stock NUMERIC(12,3);
  v_prod_name TEXT;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only Owner/Admin can add stock';
  END IF;

  IF p_added_quantity IS NULL OR p_added_quantity <= 0 THEN
    RAISE EXCEPTION 'Added quantity must be greater than zero';
  END IF;

  v_shop_id := public.current_shop_id();

  SELECT name, current_stock
  INTO v_prod_name, v_prev_stock
  FROM public.products
  WHERE id = p_product_id AND shop_id = v_shop_id
  FOR UPDATE;

  IF v_prod_name IS NULL THEN
    RAISE EXCEPTION 'Product not found';
  END IF;

  v_new_stock := v_prev_stock + p_added_quantity;

  UPDATE public.products
  SET current_stock = v_new_stock
  WHERE id = p_product_id;

  INSERT INTO public.stock_movements (
    shop_id, product_id, movement_type, quantity,
    previous_stock, new_stock, updated_by, notes
  )
  VALUES (
    v_shop_id, p_product_id, 'stock_in', p_added_quantity,
    v_prev_stock, v_new_stock, v_user_id,
    COALESCE(NULLIF(trim(COALESCE(p_notes, '')), ''), 'Manual stock addition')
  );

  RETURN jsonb_build_object(
    'product_id', p_product_id,
    'product_name', v_prod_name,
    'previous_stock', v_prev_stock,
    'added_quantity', p_added_quantity,
    'new_stock', v_new_stock
  );
END;
$$;

-- ATOMIC FUNCTION 3: CREATE PRODUCT WITH INITIAL STOCK AUDIT (ADMIN ONLY)
CREATE OR REPLACE FUNCTION public.create_product_with_stock(
  p_name TEXT,
  p_category_id UUID,
  p_selling_price NUMERIC,
  p_purchase_price NUMERIC DEFAULT NULL,
  p_initial_stock NUMERIC DEFAULT 0,
  p_unit TEXT DEFAULT 'Piece',
  p_min_stock_level NUMERIC DEFAULT 15,
  p_image_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_shop_id UUID;
  v_product_id UUID;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only Owner/Admin can add products';
  END IF;

  IF trim(COALESCE(p_name, '')) = '' THEN
    RAISE EXCEPTION 'Product name is required';
  END IF;

  IF p_selling_price IS NULL OR p_selling_price < 0 THEN
    RAISE EXCEPTION 'Valid selling price is required';
  END IF;

  IF p_purchase_price IS NOT NULL AND p_purchase_price < 0 THEN
    RAISE EXCEPTION 'Purchase price cannot be negative';
  END IF;

  IF COALESCE(p_initial_stock, 0) < 0 OR COALESCE(p_min_stock_level, 0) < 0 THEN
    RAISE EXCEPTION 'Stock quantities cannot be negative';
  END IF;

  v_shop_id := public.current_shop_id();

  INSERT INTO public.products (
    shop_id, category_id, name, selling_price, purchase_price,
    current_stock, unit, min_stock_level, image_url, is_active
  )
  VALUES (
    v_shop_id,
    p_category_id,
    trim(p_name),
    p_selling_price,
    p_purchase_price,
    COALESCE(p_initial_stock, 0),
    COALESCE(NULLIF(trim(COALESCE(p_unit, '')), ''), 'Piece'),
    COALESCE(p_min_stock_level, 15),
    NULLIF(trim(COALESCE(p_image_url, '')), ''),
    TRUE
  )
  RETURNING id INTO v_product_id;

  IF COALESCE(p_initial_stock, 0) > 0 THEN
    INSERT INTO public.stock_movements (
      shop_id, product_id, movement_type, quantity,
      previous_stock, new_stock, updated_by, notes
    )
    VALUES (
      v_shop_id, v_product_id, 'initial_stock', p_initial_stock,
      0, p_initial_stock, v_user_id, 'Initial opening stock'
    );
  END IF;

  RETURN jsonb_build_object('product_id', v_product_id);
END;
$$;