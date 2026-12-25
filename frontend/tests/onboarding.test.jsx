import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../src/context/AuthContext.jsx', () => ({
  useAuth: () => ({ signup: vi.fn(async () => ({ user: { id: '1' } })) }),
}));

import Onboarding from '../src/pages/Onboarding.jsx';
import { ONBOARDING_ROLES } from '../src/lib/onboarding.js';

describe('Delixious entry onboarding', () => {
  it('maps UI roles to existing backend roles', () => {
    expect(ONBOARDING_ROLES.customer.backendRole).toBe('customer');
    expect(ONBOARDING_ROLES.restaurant.backendRole).toBe('restaurant_owner');
    expect(ONBOARDING_ROLES.rider.backendRole).toBe('delivery_agent');
    for (const role of Object.values(ONBOARDING_ROLES)) {
      expect(role.steps).toHaveLength(4);
      expect(role.navPreview.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('walks a customer from account step to taste step with validation', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding/customer']}>
        <Routes>
          <Route path="/onboarding/:role" element={<Onboarding />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/Step 1 of 4/)[0]).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your full name.');

    fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: 'Adaeze Okafor' } });
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'ada@example.com' } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: 'longenough1' } });
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getAllByText(/Step 2 of 4/)[0]).toBeInTheDocument();
    expect(screen.getAllByText('Your taste, your area')[0]).toBeInTheDocument();
  });
});
