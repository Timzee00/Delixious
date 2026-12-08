import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../src/lib/api.js', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
  },
}));

import api from '../src/lib/api.js';
import RestaurantProfileSection from '../src/components/dashboard/RestaurantProfileSection.jsx';

async function renderProfile() {
  const view = render(<RestaurantProfileSection onCreated={vi.fn()} onUpdated={vi.fn()}/>);
  await act(async () => { await Promise.resolve(); });
  return view;
}

describe('restaurant opening-hours form', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockResolvedValue({ data: { banks: [] } });
    api.post.mockResolvedValue({ data: { restaurant: { id: 'restaurant-1' } } });
  });

  it('submits weekly hours and explicitly closed days with an application', async () => {
    await renderProfile();

    fireEvent.change(screen.getByRole('textbox', { name: /Business name/ }), { target: { value: 'Lagos Kitchen' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Address/ }), { target: { value: 'Ikeja, Lagos' } });
    fireEvent.change(screen.getByLabelText('Monday opening time'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('Monday closing time'), { target: { value: '17:00' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Closed on Sunday' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create food business' }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/restaurants', expect.objectContaining({
      opening_hours: {
        monday: { open: '09:00', close: '17:00' },
        sunday: null,
      },
    })));
  });

  it('blocks submission when an open day has incomplete hours', async () => {
    await renderProfile();

    fireEvent.change(screen.getByRole('textbox', { name: /Business name/ }), { target: { value: 'Lagos Kitchen' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Address/ }), { target: { value: 'Ikeja, Lagos' } });
    fireEvent.change(screen.getByLabelText('Monday opening time'), { target: { value: '09:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create food business' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('For each open day, provide different opening and closing times.');
    expect(api.post).not.toHaveBeenCalled();
  });
});
