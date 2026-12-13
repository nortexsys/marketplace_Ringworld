import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { OffersPage, OffersQuery, PartKeysPage, PartSearchCriteria } from '../../lib/part-search';
import type { MemberPriceCell } from '../../lib/member-prices';
import type { MemberProfile } from '../../lib/session';
import { MEMBER_PRICE_TEXTS as T } from '../../lib/member-prices';

/**
 * SRCH-PEDIR · tras «Hacer pedido» sale el mensaje emergente (C5 del PO, 13-dic), no un texto suelto.
 * Escrito por Claude Sonnet 5.5; no es contrato del arnés.
 */

const fetchPartKeys = vi.fn<(c: PartSearchCriteria, page?: number) => Promise<PartKeysPage>>();
const fetchOffers = vi.fn<(q: OffersQuery) => Promise<OffersPage>>();
const createDirectOrder = vi.fn();
const loadMemberPrices = vi.fn();

vi.mock('../../lib/part-search', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/part-search')>()),
  fetchPartKeys: (c: PartSearchCriteria, page?: number) => fetchPartKeys(c, page),
  fetchOffers: (q: OffersQuery) => fetchOffers(q),
}));
vi.mock('../../lib/inquiry-scopes', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/inquiry-scopes')>()),
  loadInquiryScopes: async () => new Map(),
}));
vi.mock('../../lib/keys', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/keys')>()),
  currentKeyPair: () => ({ fake: true }),
}));
vi.mock('../../lib/member-prices', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/member-prices')>()),
  loadMemberPrices: (...a: unknown[]) => loadMemberPrices(...a),
}));
vi.mock('../../lib/orders', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/orders')>()),
  createDirectOrder: (...a: unknown[]) => createDirectOrder(...a),
}));

const { PartSearch } = await import('./PartSearch');

const LINEA = '10000000-0000-4000-8000-000000000001';

const profile: MemberProfile = {
  id: 'a1000000-0000-4000-8000-00000000000a',
  email: 'alpha@bearingworld.test',
  fullName: 'Alvaro Alpha',
  role: 'ADMIN',
  state: 'ACTIVE',
  orgId: 'a1000000-0000-4000-8000-000000000001',
  orgName: 'Rodamientos Ibéricos',
  orgCountry: 'ES',
  orgContinent: 'EU',
};

const CELDA: MemberPriceCell = {
  circleId: 'c-norte',
  circleName: 'Norte',
  state: 'price',
  price: { amount: '148.2', currency: 'EUR', unit: 'ud' },
  row: {
    ciphertextHex: 'aa',
    ivHex: 'bb',
    keyVersion: 1,
    updatedAt: '2026-12-01T10:00:00Z',
    price: { amount: '148.2', currency: 'EUR', unit: 'ud' },
  },
};

beforeEach(() => {
  fetchPartKeys.mockReset().mockResolvedValue({
    keys: [{ key: '6204', offers: 1 }],
    totalKeys: 1,
    totalOffers: 1,
    matchedRef: '6204',
    truncated: false,
    page: 1,
    pageCount: 1,
  });
  fetchOffers.mockReset().mockResolvedValue({
    rows: [
      {
        id: LINEA,
        partNumber: '6204-2RS',
        brand: 'SKF',
        quantity: 850,
        leadTimeDays: 3,
        orgId: 'b2000000-0000-4000-8000-000000000002',
        orgName: 'Nordwälz Lager',
        country: 'DE',
        lastUploadAt: '2026-10-24T12:00:00Z',
        favoriteCount: 0,
        isFavorite: false,
        consulted: false,
      },
    ],
    total: 1,
    page: 1,
    pageCount: 1,
  });
  loadMemberPrices.mockReset().mockResolvedValue(new Map([[LINEA, [CELDA]]]));
  createDirectOrder.mockReset().mockResolvedValue(undefined);
});

describe('PartSearch · pedido directo', () => {
  it('tras pedir sale el aviso emergente role=status, y se cierra con «Cerrar aviso»', async () => {
    const user = userEvent.setup();
    render(<PartSearch profile={profile} now={new Date('2026-10-25T12:00:00Z')} />);
    await user.type(screen.getByRole('searchbox', { name: 'Referencia' }), '6204');
    await user.click(screen.getByRole('button', { name: 'Buscar referencia' }));
    await user.click(await screen.findByRole('button', { name: 'Ver ofertas de todas (1)' }));
    await user.click(await screen.findByTestId('order-button'));
    expect(screen.queryByTestId('direct-order-done')).toBeNull();

    const dialogo = await screen.findByTestId('direct-order-dialog');
    await user.clear(within(dialogo).getByTestId('direct-order-quantity'));
    await user.type(within(dialogo).getByTestId('direct-order-quantity'), '5');
    await user.click(within(dialogo).getByTestId('direct-order-submit'));

    const aviso = await screen.findByTestId('direct-order-done');
    expect(createDirectOrder).toHaveBeenCalledTimes(1);
    expect(aviso).toHaveAttribute('role', 'status');
    expect(aviso).toHaveTextContent(T.done);
    expect(screen.queryByTestId('direct-order-dialog')).toBeNull();

    await user.click(within(aviso).getByRole('button', { name: 'Cerrar aviso' }));
    expect(screen.queryByTestId('direct-order-done')).toBeNull();
  });
});
