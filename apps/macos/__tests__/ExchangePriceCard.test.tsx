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
      .filter((child) => typeof child !== 'object')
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
    expect(text()).toContain('completed trades');
    expect(text()).toContain('50 traded in the hour to');
    expect(text()).not.toContain('bulk');
  });
  it('labels the source Exchange and shows fractional per-item and stack values', () => {
    act(() => {
      tree = renderer.create(<ExchangePriceCard quote={quote} />);
    });
    expect(text()).toContain('Exchange');
    expect(text()).toContain('bulk offers');
    expect(text()).toContain('0.0025  chaos each');
    expect(text()).toContain('0.05');
    expect(text()).toContain('not live in-game exchange orders');
  });
  it('shows an unavailable exchange rate without inventing a zero price', () => {
    act(() => {
      tree = renderer.create(
        <ExchangePriceCard quote={{ ...quote, perItemChaos: null, stackChaos: null }} />,
      );
    });
    expect(text()).toMatch(/No exchange offers in\s+Chaos/);
    expect(text()).not.toContain('0 chaos each');
    expect(text()).not.toContain('Your stack');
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
    expect(text()).toContain('410  exalted each');
    expect(text()).not.toContain('chaos');
  });
  const omen: ExchangeQuote = {
    ...quote,
    source: 'completed-exchange',
    tradedUnits: 50,
    unit: 'exalted',
    perItemChaos: 2560,
    stackChaos: 7680,
    quantity: 3,
    equivalents: [
      { currency: 'chaos', perItem: 93.26, stack: 279.8 },
      { currency: 'divine', perItem: 7.198, stack: 21.6 },
    ],
  };
  it('shows one price and switches it with the currency picker', () => {
    const change = jest.fn();
    const show = (currency: string | null) => (
      <ExchangePriceCard quote={omen} currency={currency} onCurrencyChange={change} />
    );
    act(() => {
      tree = renderer.create(show(null));
    });
    expect(text()).toContain('2560  exalted each');
    expect(text()).toContain('7680 exalted');
    expect(text()).not.toContain('divine');
    const press = (accessibilityLabel: string) =>
      act(() => tree.root.findByProps({ accessibilityLabel }).props.onPress());
    press('Price in: Exalted. Change');
    press('Divine · 7.198');
    expect(change).toHaveBeenCalledWith('divine');
    act(() => tree.update(show('divine')));
    expect(text()).toContain('7.198  divine each');
    expect(text()).toContain('21.6 divine');
    expect(text()).not.toContain('exalted');
  });
  it('falls back to the base currency when the chosen one has no rate', () => {
    act(() => {
      tree = renderer.create(
        <ExchangePriceCard
          quote={{ ...omen, equivalents: [] }}
          currency="divine"
          onCurrencyChange={() => {}}
        />,
      );
    });
    expect(text()).toContain('2560  exalted each');
    expect(tree.root.findAllByProps({ accessibilityRole: 'button' })).toHaveLength(0);
  });
});
