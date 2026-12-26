import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const fetchKeyReset = vi.fn<() => Promise<Date | null>>();
vi.mock('../../lib/key-recovery', () => ({ fetchKeyReset: () => fetchKeyReset() }));

const { KeyResetNotice } = await import('./KeyResetNotice');

const AT = new Date('2026-12-25T10:30:00Z');

beforeEach(() => {
  window.localStorage.clear();
  fetchKeyReset.mockReset().mockResolvedValue(AT);
});

describe('AVISO-CLAVES', () => {
  it('dice cuándo se generaron claves nuevas y qué hacer si no fue la persona', async () => {
    render(<KeyResetNotice memberId="m1" />);
    expect(await screen.findByText(/Se generaron claves nuevas en tu cuenta el 25 de diciembre/)).toBeInTheDocument();
    expect(screen.getByText(/avisa cuanto antes/)).toBeInTheDocument();
  });

  it('«Entendido» lo oculta en este navegador, y otro cambio lo vuelve a enseñar', async () => {
    const user = userEvent.setup();
    const first = render(<KeyResetNotice memberId="m1" />);
    await user.click(await screen.findByRole('button', { name: 'Entendido' }));
    expect(screen.queryByTestId('aviso-claves')).toBeNull();
    first.unmount();

    const second = render(<KeyResetNotice memberId="m1" />);
    await waitFor(() => expect(fetchKeyReset).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('aviso-claves')).toBeNull();
    second.unmount();

    fetchKeyReset.mockResolvedValue(new Date('2026-12-26T09:00:00Z'));
    render(<KeyResetNotice memberId="m1" />);
    expect(await screen.findByTestId('aviso-claves')).toBeInTheDocument();
  });

  it('sin cambios recientes, o si no se puede leer, no pinta nada', async () => {
    fetchKeyReset.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('red'));
    const { container, unmount } = render(<KeyResetNotice memberId="m1" />);
    await waitFor(() => expect(fetchKeyReset).toHaveBeenCalledTimes(1));
    expect(container).toBeEmptyDOMElement();
    unmount();
    const other = render(<KeyResetNotice memberId="m1" />);
    await waitFor(() => expect(fetchKeyReset).toHaveBeenCalledTimes(2));
    expect(other.container).toBeEmptyDOMElement();
  });
});
