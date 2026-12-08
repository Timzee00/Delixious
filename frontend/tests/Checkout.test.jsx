import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cartState = vi.hoisted(() => ({
  value: {
    cart: {
      subtotal: 1000,
      restaurant: { name: 'Lagos Kitchen', address: '12 Allen Avenue, Ikeja' },
      items: [{ id: 'item-1', quantity: 1, menu_item: { name: 'Jollof rice' }, line_total: 1000 }],
    },
    cartError: '',
    refreshCart: vi.fn(),
  },
}));

vi.mock('../src/context/CartContext.jsx', () => ({ useCart: () => cartState.value }));
vi.mock('../src/lib/api.js', () => ({ default: { post: vi.fn() } }));

import api from '../src/lib/api.js';
import Checkout from '../src/pages/Checkout.jsx';

describe('checkout fulfilment choices', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.post.mockImplementation((path, request) => Promise.resolve({
      data: { fulfillment_method: request.fulfillment_method, delivery_fee: 0, total_amount: 1000, deliveries: [] },
    }));
  });

  it('quotes pickup without requiring or sending delivery location details', async () => {
    render(<Checkout/>);
    fireEvent.click(screen.getByRole('radio', { name: /Pickup/ }));

    expect(screen.queryByLabelText('Street address and directions')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Delivery state')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Latitude')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Longitude')).not.toBeInTheDocument();
    expect(screen.getByText('12 Allen Avenue, Ikeja')).toBeInTheDocument();

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/orders/quote', {
      fulfillment_method: 'pickup',
    }));
  });

  it('requires delivery location fields for restaurant and independent rider delivery', () => {
    render(<Checkout/>);

    fireEvent.click(screen.getByRole('radio', { name: /Restaurant-managed delivery/ }));
    expect(screen.getByLabelText('Street address and directions')).toBeRequired();
    expect(screen.getByLabelText('Delivery state')).toBeRequired();
    expect(screen.getByLabelText('Latitude')).toBeRequired();
    expect(screen.getByLabelText('Longitude')).toBeRequired();

    fireEvent.click(screen.getByRole('radio', { name: /Independent rider delivery/ }));
    expect(screen.getByLabelText('Street address and directions')).toBeRequired();
    expect(screen.getByLabelText('Delivery state')).toBeRequired();
  });
});
