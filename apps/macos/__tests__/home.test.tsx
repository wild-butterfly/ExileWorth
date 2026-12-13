jest.mock('react-native/Libraries/Settings/Settings', () => ({
  default: { get: jest.fn(), set: jest.fn() },
}));
jest.mock('../src/services/watchSearch', () => ({
  watchSearch: async (_game: string, _league: string, item: object) => ({
    ...item,
    price: 15,
    checked: Date.now(),
    firstAsk: true,
  }),
}));
import React from 'react';
import { Settings, Text, TextInput, Image } from 'react-native';
import renderer, { act, type ReactTestRenderer } from 'react-test-renderer';
import { HomeScreen } from '../src/screens/HomeScreen';
import {
  dailyProfit,
  duration,
  itemIcon,
  tradeLink,
  readWatch,
  validAmount,
} from '../src/state/home';

const league = 'Conquerors of Wraeclast';
const url =
  'https://www.pathofexile.com/trade2/search/poe2/Conquerors%20of%20Wraeclast/abc';
jest.mock('../src/state/SettingsContext', () => ({
  useSettings: () => ({
    settings: {
      game: 'poe2',
      poe2LeagueId: 'Conquerors of Wraeclast',
      tradeWhispersEnabled: true,
    },
  }),
}));
jest.mock('../src/hooks/useLeagues', () => ({ useLeagues: () => ({ leagues: [] }) }));
jest.mock('../src/native/VLTrade', () => ({
  watchNotifications: async () => true,
  notifyWatch: jest.fn(),
  homeActivity: async () => ({
    day: 123,
    checks: 47,
    areas: { Steppe: 2280, 'My Hideout': 60 },
  }),
  loadTradeHistory: async () => null,
}));

it('validates official searches, games, leagues and icon hosts', () => {
  expect(tradeLink(url + '/live', 'poe2', league)).toBe(url);
  expect(tradeLink(url, 'poe1', league)).toBeNull();
  expect(tradeLink(url, 'poe2', 'Standard')).toBeNull();
  expect(tradeLink(url.replace('www.', 'evil.'), 'poe2', league)).toBeNull();
  expect(
    tradeLink(
      'https://www.pathofexile.com/trade/search/Standard/abc',
      'poe1',
      'Standard',
    ),
  ).toBeTruthy();
  expect(itemIcon('/gen/image/test')).toBe('https://web.poecdn.com/gen/image/test');
  expect(itemIcon('https://evil.example/image/test')).toBeUndefined();
  expect(duration(5040)).toBe('1h 24m');
  expect(dailyProfit(18, 4, 1.5)).toBe(12.5);
  expect(validAmount('-3')).toBe(false);
});
it('renders empty activity, saves a checked item and restores the thumbnail by league', async () => {
  const store: Record<string, unknown> = {};
  jest.spyOn(Settings, 'get').mockImplementation((key) => store[key]);
  jest.spyOn(Settings, 'set').mockImplementation((obj) => {
    Object.assign(store, obj);
  });
  let tree!: ReactTestRenderer;
  const page = <HomeScreen onDismiss={() => {}} onPrice={() => {}} />;
  await act(async () => {
    tree = renderer.create(page);
  });
  const text = () =>
    tree.root
      .findAllByType(Text)
      .map((t) => [t.props.children].flat().join(''))
      .join('|');
  expect(text()).toContain('Watch your first item');
  expect(text()).toContain('38m');
  expect(text()).toContain('39m');
  await act(async () => {
    tree.unmount();
  });
  await act(async () => {
    tree = renderer.create(
      <HomeScreen
        draft={{
          url,
          query: {
            query: { status: { option: 'any' }, type: 'Emerald', stats: [] },
            sort: { price: 'asc' },
          },
          checked: 1234,
          price: 10,
          currency: 'divine',
          name: 'Emerald',
          icon: 'https://web.poecdn.com/image/a',
        }}
        onDismiss={() => {}}
        onPrice={() => {}}
      />,
    );
  });
  await act(async () => {
    tree.root
      .findAllByType(TextInput)
      .find((n) => n.props.placeholder === 'Target price')!
      .props.onChangeText('8');
  });
  await act(async () => {
    tree.root.findByProps({ label: 'Save' }).props.press();
  });
  expect(readWatch('poe2', league)[0].target).toBe(8);
  await act(async () => {
    tree.root
      .findByProps({ accessibilityLabel: 'Seller filter: Sellers. Change' })
      .props.onPress();
  });
  await act(async () => {
    tree.root.findByProps({ accessibilityLabel: 'Instant' }).props.onPress();
  });
  expect(readWatch('poe2', league)[0]).toMatchObject({
    sellerStatus: 'securable',
    price: 15,
    target: 8,
  });
  expect(text()).toContain('Lowest listed');
  expect(text()).toContain('Instant ▾');
  expect(readWatch('poe1', league)).toEqual([]);
  await act(async () => {
    tree.unmount();
    tree = renderer.create(page);
  });
  expect(tree.root.findByType(Image).props.source.uri).toContain('/image/a');
  await act(async () => {
    tree.unmount();
  });
  jest.restoreAllMocks();
});
