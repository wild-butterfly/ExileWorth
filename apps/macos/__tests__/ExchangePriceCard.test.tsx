import React from 'react';
import { Text } from 'react-native';
import renderer, { act, type ReactTestRenderer } from 'react-test-renderer';
import type { ExchangeQuote } from '@vaaluation/trade-client';
import { ExchangePriceCard } from '../src/components/ExchangePriceCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const quote: ExchangeQuote = {
  item: { id: 'betrayal-thread', name: 'Betrayal Thread' },
  source: 'bulk-exchange',
  unit: 'chaos',
  perItemChaos: 0.0025,
  stackChaos: 0.05,
  quantity: 20,
  equivalents: [],
  offers: [],
  rate: null,
  updatedAt: 1000,
  url: 'https://www.pathofexile.com/trade/exchange/Covens',
};
describe('Mac exchange quote', () => {
  let tree: ReactTestRenderer;
  afterEach(() => {
    if (tree) act(() => tree.unmount());
  });
  function text() {
    return tree.root
      .findAllByType(Text)
      .map((node) => node.props.children)
      .flat(Infinity)
      .join(' ');
  }
  it('distinguishes completed volumes from bulk asks', () => {
    act(() => {
      tree = renderer.create(
        <ExchangePriceCard
          quote={{ ...quote, source: 'completed-exchange', tradedUnits: 50 }}
        />,
      );
    });
    expect(text()).toContain('Completed trades');
    expect(text()).toContain('hourly average');
    expect(text()).not.toContain('Bulk');
  });
  it('labels the source Exchange and shows fractional per-item and stack values', () => {
    act(() => {
      tree = renderer.create(<ExchangePriceCard quote={quote} />);
    });
    expect(text()).toContain('Exchange');
    expect(text()).toContain('Bulk offers');
    expect(text()).toContain('0.0025 chaos each');
    expect(text()).toContain('0.05');
    expect(text()).toContain('not live in-game exchange orders');
  });
  it('shows an unavailable exchange rate without inventing a zero price', () => {
    act(() => {
      tree = renderer.create(
        <ExchangePriceCard quote={{ ...quote, perItemChaos: null, stackChaos: null }} />,
      );
    });
    expect(text()).toContain('No exchange offers in Chaos');
    expect(text()).not.toContain('0 chaos each');
    expect(text()).not.toContain('in stack');
  });
  it('prices Path of Exile 2 exchange quotes in exalted orbs', () => {
    act(() => {
      tree = renderer.create(
        <ExchangePriceCard
          quote={{
            ...quote,
            item: { id: 'divine', name: 'Divine Orb' },
            unit: 'exalted',
            perItemChaos: 410,
            stackChaos: 820,
            quantity: 2,
          }}
        />,
      );
    });
    expect(text()).toMatch(/Bulk offers ·\s+Exalted/);
    expect(text()).toContain('410 exalted each');
    expect(text()).not.toContain('chaos');
  });
  it('lists each and stack prices in Exalted, Chaos and Divine', () => {
    act(() => {
      tree = renderer.create(
        <ExchangePriceCard
          quote={{
            ...quote,
            source: 'completed-exchange',
            unit: 'exalted',
            perItemChaos: 3519,
            stackChaos: 7038,
            quantity: 2,
            equivalents: [
              { currency: 'chaos', perItem: 703.8, stack: 1407.6 },
              { currency: 'divine', perItem: 0.00879, stack: 0.01758 },
            ],
          }}
        />,
      );
    });
    expect(text()).toContain('3519 exalted each');
    expect(text()).toMatch(/≈\s+703\.8 chaos · 0\.00879 divine\s+each/);
    expect(text()).toMatch(
      /2\s+in stack ≈\s+7038\s+exalted\s+· 1408 chaos · 0\.01758 divine/,
    );
  });
  it('leaves out a currency without a rate', () => {
    act(() => {
      tree = renderer.create(
        <ExchangePriceCard
          quote={{
            ...quote,
            equivalents: [{ currency: 'divine', perItem: 0.0000125, stack: 0.00025 }],
          }}
        />,
      );
    });
    expect(text()).toContain('0.0000125 divine');
    expect(text()).not.toContain('exalted');
  });
});
