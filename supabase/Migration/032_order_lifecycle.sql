ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_status_check,
  ADD CONSTRAINT orders_status_check
    CHECK (status IN (
      'pending',
      'confirmed',
      'preparing',
      'ready_for_pickup',
      'out_for_delivery',
      'delivered',
      'rejected',
      'cancelled'
    ));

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

NOTIFY pgrst, 'reload schema';
