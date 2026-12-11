import { describe, expect, it } from 'vitest';
import { buildPanelOrders, PANEL_ORDER_STATUSES, PANEL_ORDERS_TEXTS as T } from './panel-orders';
import type { OrderCount } from './orders';

/** Parte pura de `lib/panel-orders.ts` (`add-purchase-orders` 4.4): `buildPanelOrders`. */

const AHORA = new Date('2026-12-11T12:00:00Z');

describe('buildPanelOrders · recuentos', () => {
  it('sin datos: los cuatro estados presentes a 0 en cada papel', () => {
    const d = buildPanelOrders([], [], 0, AHORA);
    for (const lado of [d.purchases, d.sales]) {
      expect(Object.keys(lado.counts).sort()).toEqual([...PANEL_ORDER_STATUSES].sort());
      for (const e of PANEL_ORDER_STATUSES) expect(lado.counts[e]).toBe(0);
      expect(lado.monthAmounts).toEqual([]);
    }
    expect(d.unseen).toBe(0);
  });

  it('CLIENTE es Compras y PROVEEDOR es Ventas, cada recuento a su papel', () => {
    const conteos: OrderCount[] = [
      { role: 'CLIENTE', status: 'EN_CURSO', n: 3 },
      { role: 'CLIENTE', status: 'DEVUELTO', n: 1 },
      { role: 'PROVEEDOR', status: 'EN_CURSO', n: 7 },
      { role: 'PROVEEDOR', status: 'ENTREGADO', n: 5 },
    ];
    const d = buildPanelOrders(conteos, [], 2, AHORA);
    expect(d.purchases.role).toBe('CLIENTE');
    expect(d.sales.role).toBe('PROVEEDOR');
    expect(d.purchases.counts).toEqual({ EN_CURSO: 3, ENTREGADO: 0, CANCELADO: 0, DEVUELTO: 1 });
    expect(d.sales.counts).toEqual({ EN_CURSO: 7, ENTREGADO: 5, CANCELADO: 0, DEVUELTO: 0 });
    expect(d.unseen).toBe(2);
  });

  it('suma las filas repetidas del mismo papel y estado', () => {
    const d = buildPanelOrders(
      [
        { role: 'CLIENTE', status: 'ENTREGADO', n: 2 },
        { role: 'CLIENTE', status: 'ENTREGADO', n: 3 },
      ],
      [],
      0,
      AHORA,
    );
    expect(d.purchases.counts.ENTREGADO).toBe(5);
    expect(d.sales.counts.ENTREGADO).toBe(0);
  });
});

describe('buildPanelOrders · importes del mes', () => {
  it('los formatea es-ES con dos decimales mínimo y la divisa detrás', () => {
    const d = buildPanelOrders(
      [],
      [
        { role: 'CLIENTE', currency: 'EUR', amount: 194, count: 1 },
        { role: 'CLIENTE', currency: 'USD', amount: 12345.5, count: 2 },
        { role: 'PROVEEDOR', currency: 'EUR', amount: 0.5, count: 1 },
      ],
      0,
      AHORA,
    );
    expect(d.purchases.monthAmounts).toEqual(['194,00 EUR', '12.345,50 USD']);
    expect(d.sales.monthAmounts).toEqual(['0,50 EUR']);
  });

  it('conserva hasta cuatro decimales', () => {
    const d = buildPanelOrders([], [{ role: 'CLIENTE', currency: 'EUR', amount: 1.23456, count: 1 }], 0, AHORA);
    expect(d.purchases.monthAmounts).toEqual(['1,2346 EUR']);
  });

  it('ordena por divisa, alfabéticamente, sea cual sea el orden de entrada', () => {
    const d = buildPanelOrders(
      [],
      [
        { role: 'CLIENTE', currency: 'USD', amount: 3, count: 1 },
        { role: 'CLIENTE', currency: 'EUR', amount: 2, count: 1 },
        { role: 'CLIENTE', currency: 'GBP', amount: 1, count: 1 },
        { role: 'PROVEEDOR', currency: 'USD', amount: 9, count: 1 },
        { role: 'PROVEEDOR', currency: 'CHF', amount: 8, count: 1 },
      ],
      0,
      AHORA,
    );
    expect(d.purchases.monthAmounts).toEqual(['2,00 EUR', '1,00 GBP', '3,00 USD']);
    expect(d.sales.monthAmounts).toEqual(['8,00 CHF', '9,00 USD']);
  });

  it('no mezcla papeles: cada importe va solo a su lado', () => {
    const d = buildPanelOrders([], [{ role: 'PROVEEDOR', currency: 'EUR', amount: 10, count: 1 }], 0, AHORA);
    expect(d.purchases.monthAmounts).toEqual([]);
    expect(d.sales.monthAmounts).toEqual(['10,00 EUR']);
  });
});

describe('buildPanelOrders · nombre del mes', () => {
  it('en español, minúscula', () => {
    expect(buildPanelOrders([], [], 0, AHORA).monthName).toBe('diciembre');
    expect(buildPanelOrders([], [], 0, new Date('2026-03-15T12:00:00Z')).monthName).toBe('marzo');
    expect(buildPanelOrders([], [], 0, new Date('2026-08-15T12:00:00Z')).monthName).toBe('agosto');
  });

  it('hora de Madrid: las 23:30 UTC del 30-nov ya son 1-dic en Madrid', () => {
    expect(buildPanelOrders([], [], 0, new Date('2026-11-30T23:30:00Z')).monthName).toBe('diciembre');
  });

  it('hora de Madrid en verano (UTC+2): las 22:30 UTC del 30-jun ya son julio', () => {
    expect(buildPanelOrders([], [], 0, new Date('2026-06-30T22:30:00Z')).monthName).toBe('julio');
  });

  it('un instante antes de la medianoche de Madrid sigue en el mes anterior', () => {
    expect(buildPanelOrders([], [], 0, new Date('2026-11-30T22:30:00Z')).monthName).toBe('noviembre');
  });
});

describe('PANEL_ORDERS_TEXTS', () => {
  it('singular y plural de los nuevos, y las líneas del mes', () => {
    expect(T.newCount(1)).toBe('1 nuevo');
    expect(T.newCount(0)).toBe('0 nuevos');
    expect(T.newCount(5)).toBe('5 nuevos');
    expect(T.monthPurchases('diciembre')).toBe('Compras de diciembre:');
    expect(T.monthSales('diciembre')).toBe('Ventas de diciembre:');
  });
});
