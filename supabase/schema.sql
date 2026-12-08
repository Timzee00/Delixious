-- Delixious base schema for a new, empty Supabase project.
-- Apply every file in supabase/Migration/ in ascending numeric order after
-- this file. This is not a current-schema snapshot and must not be rerun over
-- an existing installation.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text,
  phone text,
  role text NOT NULL DEFAULT 'customer'
    CHECK (role IN ('customer', 'restaurant_owner', 'delivery_agent', 'admin')),
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  requested_role text;
BEGIN
  requested_role := NEW.raw_user_meta_data->>'role';

  INSERT INTO public.profiles (id, full_name, email, phone, role)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data->>'full_name'), ''), 'New User'),
    NEW.email,
    NULLIF(NEW.raw_user_meta_data->>'phone', ''),
    CASE
      WHEN requested_role IN ('restaurant_owner', 'delivery_agent') THEN requested_role
      ELSE 'customer'
    END
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_profile_email_from_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.profiles
  SET email = NEW.email
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_profile_email_from_auth() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS sync_profile_email_after_auth_email_update ON auth.users;
CREATE TRIGGER sync_profile_email_after_auth_email_update
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW
  WHEN (OLD.email IS DISTINCT FROM NEW.email)
  EXECUTE FUNCTION public.sync_profile_email_from_auth();

CREATE TABLE IF NOT EXISTS public.restaurants (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  cuisine_type text,
  address text,
  lat double precision,
  lng double precision,
  logo_url text,
  cover_image_url text,
  business_types text[] NOT NULL DEFAULT ARRAY['restaurant']::text[]
    CHECK (
      cardinality(business_types) BETWEEN 1 AND 3
      AND business_types <@ ARRAY[
        'restaurant', 'bakery', 'cakes_desserts', 'parfait_yogurt',
        'snacks_small_chops', 'ice_cream_frozen', 'drinks_beverages',
        'catering', 'grocery_foods'
      ]::text[]
      AND (cardinality(business_types) < 2 OR business_types[1] <> business_types[2])
      AND (cardinality(business_types) < 3 OR business_types[1] <> business_types[3])
      AND (cardinality(business_types) < 3 OR business_types[2] <> business_types[3])
    ),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_open boolean NOT NULL DEFAULT true,
  opening_hours jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT restaurants_opening_hours_object_check
    CHECK (jsonb_typeof(opening_hours) = 'object'),
  rating_avg numeric(2, 1) NOT NULL DEFAULT 0,
  rating_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

DROP TRIGGER IF EXISTS trg_restaurants_updated_at ON public.restaurants;
CREATE TRIGGER trg_restaurants_updated_at
  BEFORE UPDATE ON public.restaurants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_restaurants_owner ON public.restaurants(owner_id);

CREATE TABLE IF NOT EXISTS public.menu_items (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  price numeric(10, 2) NOT NULL CHECK (price >= 0),
  image_url text,
  category text,
  is_available boolean NOT NULL DEFAULT true,
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', COALESCE(name, '')), 'A')
    || setweight(to_tsvector('simple', COALESCE(description, '')), 'B')
    || setweight(to_tsvector('simple', COALESCE(category, '')), 'C')
  ) STORED,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

DROP TRIGGER IF EXISTS trg_menu_items_updated_at ON public.menu_items;
CREATE TRIGGER trg_menu_items_updated_at
  BEFORE UPDATE ON public.menu_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_menu_items_restaurant ON public.menu_items(restaurant_id);

CREATE TABLE IF NOT EXISTS public.carts (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (user_id, restaurant_id)
);

DROP TRIGGER IF EXISTS trg_carts_updated_at ON public.carts;
CREATE TRIGGER trg_carts_updated_at
  BEFORE UPDATE ON public.carts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.cart_items (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  cart_id uuid NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  menu_item_id uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  special_instructions text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (cart_id, menu_item_id)
);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'pending'
    CONSTRAINT orders_status_check
    CHECK (status IN ('pending', 'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'delivered', 'rejected', 'cancelled')),
  fulfillment_method text NOT NULL DEFAULT 'rider_delivery'
    CHECK (fulfillment_method IN ('pickup', 'restaurant_delivery', 'rider_delivery')),
  subtotal numeric(10, 2) NOT NULL DEFAULT 0,
  delivery_fee numeric(10, 2) NOT NULL DEFAULT 0,
  total_amount numeric(10, 2) NOT NULL DEFAULT 0,
  delivery_address text,
  delivery_lat double precision,
  delivery_lng double precision,
  payment_status text NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'failed', 'refunded')),
  payment_reference text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_orders_user ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_restaurant ON public.orders(restaurant_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  menu_item_id uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
  name_snapshot text NOT NULL,
  price_snapshot numeric(10, 2) NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  subtotal numeric(10, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'paystack',
  reference text NOT NULL UNIQUE,
  amount numeric(10, 2) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'success', 'failed')),
  raw_response jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments(order_id);

CREATE TABLE IF NOT EXISTS public.delivery_tracking (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE UNIQUE,
  delivery_agent_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  current_lat double precision,
  current_lng double precision,
  status text NOT NULL DEFAULT 'assigned'
    CHECK (status IN ('assigned', 'picked_up', 'en_route', 'delivered')),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

DROP TRIGGER IF EXISTS trg_delivery_tracking_updated_at ON public.delivery_tracking;
CREATE TRIGGER trg_delivery_tracking_updated_at
  BEFORE UPDATE ON public.delivery_tracking
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.reviews (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE UNIQUE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_reviews_restaurant ON public.reviews(restaurant_id);

CREATE OR REPLACE FUNCTION public.refresh_restaurant_rating()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.restaurants AS restaurant
  SET rating_count = aggregate.count,
      rating_avg = aggregate.average
  FROM (
    SELECT restaurant_id,
           count(*) AS count,
           round(avg(rating)::numeric, 1) AS average
    FROM public.reviews
    WHERE restaurant_id = COALESCE(NEW.restaurant_id, OLD.restaurant_id)
    GROUP BY restaurant_id
  ) AS aggregate
  WHERE restaurant.id = aggregate.restaurant_id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_restaurant_rating() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_reviews_refresh_rating ON public.reviews;
CREATE TRIGGER trg_reviews_refresh_rating
  AFTER INSERT OR UPDATE OR DELETE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.refresh_restaurant_rating();

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text,
  type text NOT NULL DEFAULT 'general'
    CHECK (type IN ('general', 'order_update', 'payment', 'promo')),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE OR REPLACE FUNCTION public.notify_customer_order_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  notification_body text;
BEGIN
  notification_body := CASE NEW.status
    WHEN 'confirmed' THEN 'The restaurant accepted your order and will begin preparation soon.'
    WHEN 'rejected' THEN 'The restaurant could not accept your order. Contact support about payment assistance; refunds are not automatic.'
    WHEN 'preparing' THEN 'The restaurant has started preparing your order.'
    WHEN 'ready_for_pickup' THEN 'Your order is ready for pickup.'
    WHEN 'out_for_delivery' THEN
      CASE WHEN NEW.fulfillment_method = 'restaurant_delivery'
        THEN 'The restaurant has sent your order for delivery.'
        ELSE 'Your rider has picked up your order.'
      END
    WHEN 'delivered' THEN
      CASE WHEN NEW.fulfillment_method = 'pickup'
        THEN 'Your order has been collected. Enjoy your meal!'
        ELSE 'Your order has been delivered. Enjoy your meal!'
      END
    WHEN 'cancelled' THEN 'Your order has been cancelled.'
    ELSE NULL
  END;

  IF notification_body IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, type)
    VALUES (NEW.user_id, 'Order update', notification_body, 'order_update');
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_customer_order_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_customer_order_status() TO service_role;

DROP TRIGGER IF EXISTS trg_notify_customer_order_status ON public.orders;
CREATE TRIGGER trg_notify_customer_order_status
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.notify_customer_order_status();

CREATE OR REPLACE FUNCTION public.notify_customer_rider_en_route()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, title, body, type)
  SELECT order_row.user_id, 'Delivery update', 'Your rider is en route with your order.', 'order_update'
  FROM public.orders AS order_row
  WHERE order_row.id = NEW.order_id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_customer_rider_en_route() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notify_customer_rider_en_route() TO service_role;

DROP TRIGGER IF EXISTS trg_notify_customer_rider_en_route ON public.delivery_tracking;
CREATE TRIGGER trg_notify_customer_rider_en_route
  AFTER UPDATE OF status ON public.delivery_tracking
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'en_route')
  EXECUTE FUNCTION public.notify_customer_rider_en_route();

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_tracking ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS restaurants_public_read ON public.restaurants;
CREATE POLICY restaurants_public_read ON public.restaurants
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS menu_items_public_read ON public.menu_items;
CREATE POLICY menu_items_public_read ON public.menu_items
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS carts_own ON public.carts;
CREATE POLICY carts_own ON public.carts
  FOR ALL TO authenticated USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS cart_items_own ON public.cart_items;
CREATE POLICY cart_items_own ON public.cart_items
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.carts AS cart
    WHERE cart.id = cart_id AND cart.user_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.carts AS cart
    WHERE cart.id = cart_id AND cart.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS orders_select_own ON public.orders;
CREATE POLICY orders_select_own ON public.orders
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS order_items_select_own ON public.order_items;
CREATE POLICY order_items_select_own ON public.order_items
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.orders AS order_row
    WHERE order_row.id = order_id AND order_row.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS delivery_tracking_select_own ON public.delivery_tracking;
CREATE POLICY delivery_tracking_select_own ON public.delivery_tracking
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.orders AS order_row
    WHERE order_row.id = order_id AND order_row.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS reviews_public_read ON public.reviews;
CREATE POLICY reviews_public_read ON public.reviews
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS reviews_insert_own ON public.reviews;
CREATE POLICY reviews_insert_own ON public.reviews
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS notifications_own ON public.notifications;
CREATE POLICY notifications_own ON public.notifications
  FOR ALL TO authenticated USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'delivery_tracking'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.delivery_tracking;
  END IF;
END;
$$;
