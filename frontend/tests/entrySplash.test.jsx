import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import EntrySplash from '../src/components/EntrySplash.jsx';

function mockMotion(reduced) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: reduced,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

describe('Delixious map-route entry splash', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts at Order in and is skippable', () => {
    mockMotion(false);
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<EntrySplash onDone={onDone} duration={5200} />);
    expect(screen.getByTestId('entry-splash')).toHaveAttribute('data-stage', 'Order in');
    expect(screen.getByText('Order in')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    act(() => { vi.advanceTimersByTime(600); });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem('delixious-entry-seen')).toBe('1');
  });

  it('reduced motion shows the delivered logo frame and finishes quickly', () => {
    mockMotion(true);
    vi.useFakeTimers();
    const onDone = vi.fn();
    render(<EntrySplash onDone={onDone} />);
    expect(screen.getByTestId('entry-splash')).toHaveAttribute('data-stage', 'Delivered');
    expect(screen.getByText('Good food, close to home.')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1600); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
