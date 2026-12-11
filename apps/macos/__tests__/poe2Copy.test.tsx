import React from 'react';
import renderer, { act, type ReactTestRenderer } from 'react-test-renderer';
import type { Game, ListingStatus } from '@vaaluation/shared-types';
import type { ItemCopiedPayload } from '../src/native/VLEvents';
// jest.mock below is hoisted above these imports, so the overlay sees the mocks.
import { PriceCheckOverlay } from '../src/overlay/PriceCheckOverlay';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// This app has no Node typings; the test itself runs in Node.
declare global {
  const __dirname: string;
}
interface NodeFs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
interface NodePath {
  join(...parts: string[]): string;
}

/** Every trade-site call, with the game whose client made it. */
const mockCalls: { game: Game; method: string; query?: unknown }[] = [];
const mockCopy: { handler: ((payload: ItemCopiedPayload) => void) | null } = {
  handler: null,
};

jest.mock('../src/services/trade', () => {
  // Real PoE 2 catalogues, recorded from the live trade2 API.
  const fs = jest.requireActual<NodeFs>('fs');
  const path = jest.requireActual<NodePath>('path');
  const client = jest.requireActual('@vaaluation/trade-client');
  const validate = jest.requireActual('../../../packages/trade-client/src/validate');
  const fixture = (name: string) =>
    JSON.parse(
      fs.readFileSync(
        path.join(__dirname, '../../../packages/trade-client/test/fixtures/poe2', name),
        'utf8',
      ),
    );
  const stats = new client.StatIndex(
    validate.parseStatGroups(fixture('stats-response.json')),
    {
      game: 'poe2',
    },
  );
  const baseTypes = new client.BaseTypeIndex(
    client.parseItemCatalog(fixture('items-response.json')),
  );
  return {
    getTradeClient: (game: Game) => ({
      quoteExchangeItem: () => {
        mockCalls.push({ game, method: 'quote' });
        return Promise.resolve(null);
      },
      getStatIndex: () => {
        mockCalls.push({ game, method: 'stats' });
        return Promise.resolve(stats);
      },
      getBaseTypeIndex: () => Promise.resolve(baseTypes),
      search: (_league: string, query: unknown) => {
        mockCalls.push({ game, method: 'search', query });
        return Promise.resolve({ id: 'q', result: [], total: 0 });
      },
      fetchListings: () => Promise.resolve([]),
      currencyRates: () => Promise.resolve(new Map()),
    }),
  };
});
jest.mock('../src/native/VLEvents', () => ({
  onItemCopied: (handler: (payload: ItemCopiedPayload) => void) => {
    mockCopy.handler = handler;
    return () => {
      if (mockCopy.handler === handler) mockCopy.handler = null;
    };
  },
}));
jest.mock('../src/native/VLLog', () => ({ log: () => {} }));

const ring = jest
  .requireActual<NodeFs>('fs')
  .readFileSync(
    jest
      .requireActual<NodePath>('path')
      .join(
        __dirname,
        '../../../packages/item-parser/test/fixtures/poe2-rare-ring-advanced.txt',
      ),
    'utf8',
  );
const flush = async () => {
  for (let i = 0; i < 5; i++) {
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  }
};
/** All text on screen, with split string children joined. */
function screenText(tree: ReactTestRenderer): string {
  return tree.root
    .findAll((node) => (node.type as unknown) === 'Text')
    .map((node) => [node.props.children].flat().join(''))
    .join('\n');
}

function Overlay({ game, status }: { game: Game; status: ListingStatus }) {
  return (
    <PriceCheckOverlay
      league="Standard"
      leagueError={null}
      game={game}
      listingStatus={status}
      onListingStatusChange={() => {}}
      onContentHeight={() => {}}
    />
  );
}

describe('a PoE 2 item copied while PoE 1 is chosen', () => {
  let tree: ReactTestRenderer;
  beforeEach(() => {
    mockCalls.length = 0;
  });
  afterEach(() => act(() => tree.unmount()));

  it('waits for the switch, then prices it on PoE 2 only', async () => {
    act(() => {
      tree = renderer.create(<Overlay game="poe1" status="available" />);
    });
    await flush();
    act(() =>
      mockCopy.handler!({ text: ring, persistent: false, game: 'poe2', switched: true }),
    );
    await flush();
    // Still PoE 1 here: nothing may reach the PoE 1 trade site.
    expect(mockCalls).toEqual([]);
    expect(screenText(tree)).toContain('Copied from Path of Exile 2');

    act(() => tree.update(<Overlay game="poe2" status="securable" />));
    await flush();
    expect(mockCalls.length).toBeGreaterThan(0);
    expect(mockCalls.every((call) => call.game === 'poe2')).toBe(true);
    const search = mockCalls.find((call) => call.method === 'search');
    expect(search?.query).toMatchObject({ query: { status: { option: 'securable' } } });
  });

  it('prices a copy from the chosen game straight away', async () => {
    act(() => {
      tree = renderer.create(<Overlay game="poe2" status="securable" />);
    });
    await flush();
    act(() =>
      mockCopy.handler!({ text: ring, persistent: false, game: 'poe2', switched: false }),
    );
    await flush();
    expect(
      mockCalls.some((call) => call.method === 'search' && call.game === 'poe2'),
    ).toBe(true);
    expect(screenText(tree)).not.toContain('Copied from');
  });
});
