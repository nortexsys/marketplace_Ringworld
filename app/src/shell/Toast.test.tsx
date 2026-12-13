import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Toast } from './Toast';

/**
 * Toast (C5 del PO, 13-dic): mensaje emergente informativo. Escrito por Claude Sonnet 5.5.
 */

afterEach(() => {
  vi.useRealTimers();
});

describe('Toast', () => {
  it('se anuncia como status y lleva el mensaje y el testId', () => {
    render(<Toast message="Pedido hecho." onClose={vi.fn()} testId="aviso" />);
    const aviso = screen.getByRole('status');
    expect(aviso).toHaveTextContent('Pedido hecho.');
    expect(aviso).toBe(screen.getByTestId('aviso'));
    expect(aviso).toHaveAttribute('aria-live', 'polite');
  });

  it('se cierra con ×: llama onClose una vez', () => {
    const onClose = vi.fn();
    render(<Toast message="Hola" onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar aviso' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('se cierra solo a los 6 s por defecto, y no antes', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<Toast message="Hola" onClose={onClose} />);
    act(() => {
      vi.advanceTimersByTime(5999);
    });
    expect(onClose).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('respeta ms', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    render(<Toast message="Hola" onClose={onClose} ms={1000} />);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('al desmontarse cancela el temporizador', () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const { unmount } = render(<Toast message="Hola" onClose={onClose} />);
    unmount();
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
