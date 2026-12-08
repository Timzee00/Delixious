import { z } from 'zod';

function coordinateSchema(min, max) {
  return z.preprocess(value => {
    if (value === undefined || value === null || value === '') return undefined;
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && value.trim()) return Number(value);
    return Number.NaN;
  }, z.number().finite().min(min).max(max).optional());
}

export const checkoutSchema = z.object({
  fulfillment_method: z.enum(['pickup', 'restaurant_delivery', 'rider_delivery']),
  delivery_address: z.string().trim().min(5).max(500).optional(),
  delivery_state: z.string().trim().min(2).max(40).optional(),
  delivery_lat: coordinateSchema(-90, 90),
  delivery_lng: coordinateSchema(-180, 180),
}).superRefine((checkout, context) => {
  const deliveryFields = ['delivery_address', 'delivery_state', 'delivery_lat', 'delivery_lng'];
  if (checkout.fulfillment_method === 'pickup') {
    if (deliveryFields.some(field => checkout[field] !== undefined)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fulfillment_method'],
        message: 'Pickup orders cannot include delivery details.',
      });
    }
    return;
  }

  for (const field of deliveryFields) {
    if (checkout[field] === undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [field],
        message: `${field} is required for delivery.`,
      });
    }
  }
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(['pending', 'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'delivered', 'rejected', 'cancelled']),
});

export const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().max(50).optional().default(20),
  paid_only: z.enum(['true', 'false']).optional(),
  statuses: z.string().trim().max(100).optional().refine(
    value => !value || value.split(',').every(status => ['pending', 'confirmed', 'preparing', 'ready_for_pickup', 'out_for_delivery', 'delivered', 'rejected', 'cancelled'].includes(status)),
    'One or more order statuses are invalid.'
  ),
});
