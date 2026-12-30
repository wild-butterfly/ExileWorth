import React from 'react';
import renderer, { act, type ReactTestRenderer } from 'react-test-renderer';
import type { ComparedListing, OtherModifier } from '@vaaluation/trade-client';
import { AlsoHas, ClosestMatches } from '../src/components/ListingMatches';

const others: OtherModifier[] = [
  { stat: 'stat_1', name: 'Lightning Res', value: 36, weight: 78 },
  { stat: 'stat_2', name: 'Life', value: 111, weight: 76 },
];
const listing = (amount: number, also: ComparedListing['also']): ComparedListing => ({
  id: String(amount),
  amount,
  currency: 'divine',
  accountName: 'seller',
  presence: 'online',
  indexed: '',
  also,
  lacks: also.length
    ? [{ name: 'Lightning Res', low: false }]
    : others.map(({ name }) => ({ name, low: false })),
});
const life = { name: 'Life', value: 115 };
const text = (tree: ReactTestRenderer) =>
  tree.root
    .findAll((node) => (node.type as unknown) === 'Text')
    .map((node) => [node.props.children].flat().join(''))
    .join('\n');

describe('listings compared with the item’s other modifiers', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));
  const show = (
    listings: ComparedListing[],
    more: 'ready' | 'loading' | 'failed' | null,
    onMore = jest.fn(),
  ) => {
    act(() => {
      tree = renderer.create(
        <ClosestMatches
          listings={listings}
          others={others}
          checked={20}
          total={56}
          more={more}
          onMore={onMore}
        />,
      );
    });
    return onMore;
  };

  it('leads with the price of the closest listings and loads more on request', () => {
    const onMore = show(
      [listing(10, [life]), listing(12, [life]), listing(1, [])],
      'ready',
    );
    expect(text(tree)).toContain('Closest matches: 10–12 divine');
    expect(text(tree)).toContain(
      '2 of 20 checked also have 1 of your 2 other modifiers.',
    );
    act(() =>
      tree.root
        .findAll(
          (node) => node.props.accessibilityRole === 'button' && node.props.onPress,
        )[0]!
        .props.onPress(),
    );
    expect(onMore).toHaveBeenCalledTimes(1);
  });

  it('says so when nothing is close, and when more could not be loaded', () => {
    show([listing(1, [])], 'failed');
    expect(text(tree)).toContain('No close matches yet');
    expect(text(tree)).toContain('None of the 20 checked has Lightning Res, Life.');
    expect(text(tree)).toContain('Could not load more.');
  });

  it('marks what a listing has and stays quiet otherwise', () => {
    act(() => {
      tree = renderer.create(<AlsoHas listing={listing(10, [life])} />);
    });
    expect(text(tree)).toContain('✓ Life 115');
    expect(text(tree)).toContain(' · no Lightning Res');
    act(() => tree.update(<AlsoHas listing={listing(1, [])} />));
    expect(text(tree)).toBe('');
  });
});
