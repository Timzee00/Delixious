-- Final database-foundation hardening.
-- Additive/data-preserving: no existing application rows are deleted.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS email text;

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

UPDATE public.profiles AS profile
SET email = auth_user.email
FROM auth.users AS auth_user
WHERE auth_user.id = profile.id
  AND profile.email IS DISTINCT FROM auth_user.email;

CREATE OR REPLACE FUNCTION public.prevent_profile_email_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email
    AND pg_catalog.pg_trigger_depth() = 1
    AND COALESCE(auth.jwt()->>'role', '') <> 'service_role'
  THEN
    RAISE EXCEPTION 'Profile email is synchronized from the authentication account.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_profile_email_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_profile_email_change ON public.profiles;
CREATE TRIGGER trg_prevent_profile_email_change
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_email_change();

CREATE OR REPLACE FUNCTION public.protect_profile_privileged_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(auth.jwt()->>'role', '') <> 'service_role' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'You cannot change your account role.' USING ERRCODE = '42501';
    END IF;

    IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended THEN
      RAISE EXCEPTION 'You cannot change your account suspension status.' USING ERRCODE = '42501';
    END IF;

    IF NEW.rider_approval_status IS DISTINCT FROM OLD.rider_approval_status THEN
      RAISE EXCEPTION 'You cannot change rider approval status.' USING ERRCODE = '42501';
    END IF;

    IF NEW.rider_paystack_subaccount_code IS DISTINCT FROM OLD.rider_paystack_subaccount_code
      OR NEW.rider_transfer_recipient_code IS DISTINCT FROM OLD.rider_transfer_recipient_code
      OR NEW.rider_bank_name IS DISTINCT FROM OLD.rider_bank_name
      OR NEW.rider_bank_account_number IS DISTINCT FROM OLD.rider_bank_account_number
      OR NEW.rider_bank_account_name IS DISTINCT FROM OLD.rider_bank_account_name
    THEN
      RAISE EXCEPTION 'You cannot change protected payout fields.' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_privileged_fields() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_protect_profile_privileged_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileged_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_privileged_fields();

CREATE OR REPLACE FUNCTION public.prevent_self_privilege_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() = OLD.id THEN
    IF NEW.role IS DISTINCT FROM OLD.role
      OR NEW.is_suspended IS DISTINCT FROM OLD.is_suspended
      OR NEW.rider_approval_status IS DISTINCT FROM OLD.rider_approval_status
      OR NEW.rider_service_area_verified IS DISTINCT FROM OLD.rider_service_area_verified
      OR NEW.rider_paystack_subaccount_code IS DISTINCT FROM OLD.rider_paystack_subaccount_code
      OR NEW.rider_transfer_recipient_code IS DISTINCT FROM OLD.rider_transfer_recipient_code
      OR NEW.rider_bank_name IS DISTINCT FROM OLD.rider_bank_name
      OR NEW.rider_bank_account_number IS DISTINCT FROM OLD.rider_bank_account_number
      OR NEW.rider_bank_account_name IS DISTINCT FROM OLD.rider_bank_account_name
    THEN
      RAISE EXCEPTION 'Protected profile and dispatch-approval fields cannot be changed by the account owner.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.rider_operating_state IS DISTINCT FROM OLD.rider_operating_state
      OR NEW.rider_base_lat IS DISTINCT FROM OLD.rider_base_lat
      OR NEW.rider_base_lng IS DISTINCT FROM OLD.rider_base_lng
      OR NEW.rider_service_radius_km IS DISTINCT FROM OLD.rider_service_radius_km
    THEN
      NEW.rider_service_area_verified := false;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_self_privilege_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_prevent_self_privilege_changes ON public.profiles;
CREATE TRIGGER trg_prevent_self_privilege_changes
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_self_privilege_changes();

CREATE OR REPLACE FUNCTION public.guard_restaurant_service_area()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() = OLD.owner_id THEN
    IF NEW.approval_status IS DISTINCT FROM OLD.approval_status
      OR NEW.service_area_verified IS DISTINCT FROM OLD.service_area_verified
    THEN
      RAISE EXCEPTION 'Restaurant approval and service-area verification are admin-controlled.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.state IS DISTINCT FROM OLD.state
      OR NEW.lat IS DISTINCT FROM OLD.lat
      OR NEW.lng IS DISTINCT FROM OLD.lng
      OR NEW.service_radius_km IS DISTINCT FROM OLD.service_radius_km
    THEN
      NEW.service_area_verified := false;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_restaurant_service_area() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_restaurant_service_area ON public.restaurants;
CREATE TRIGGER trg_guard_restaurant_service_area
  BEFORE UPDATE ON public.restaurants
  FOR EACH ROW EXECUTE FUNCTION public.guard_restaurant_service_area();

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS restaurants_public_read ON public.restaurants;
CREATE POLICY restaurants_public_read ON public.restaurants
  FOR SELECT TO anon, authenticated
  USING (approval_status = 'approved');

DROP POLICY IF EXISTS menu_items_public_read ON public.menu_items;
CREATE POLICY menu_items_public_read ON public.menu_items
  FOR SELECT TO anon, authenticated
  USING (EXISTS (
    SELECT 1
    FROM public.restaurants AS restaurant
    WHERE restaurant.id = menu_items.restaurant_id
      AND restaurant.approval_status = 'approved'
  ));

DROP POLICY IF EXISTS reviews_insert_own ON public.reviews;
DROP POLICY IF EXISTS rider_reviews_insert_own ON public.rider_reviews;
REVOKE INSERT ON TABLE public.reviews FROM PUBLIC, anon, authenticated;
REVOKE INSERT ON TABLE public.rider_reviews FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
