import { parseItemText } from '@vaaluation/item-parser';
import {
  defaultListingStatus,
  isListingStatus,
  itemStateSuffix,
  resolveLeagueId,
} from '@vaaluation/shared-types';
import {
  AUTO_COMPARED,
  buildQuery,
  compareListings,
  describeMatches,
  matchText,
  missingText,
  otherModifiers,
  firstAsk,
  itemIcon,
  omittedNotice,
  distribution,
  relaxWeakest,
  setFilterChoice,
  toPricedListings,
  tradeSearchUrl,
  type OtherModifier,
  type PricedListing,
  type TradeClient,
  type PriceRequest,
} from '@vaaluation/trade-client';
import { windowsFilters, type WindowsFilter } from './filters';

/** Currencies the listing filter may restrict prices to. */
const LISTING_CURRENCIES = new Set(['alch', 'chaos', 'divine', 'exalted']);

export class PriceCheckEngine {
  private item: ReturnType<typeof parseItemText> | null = null;
  private filters: WindowsFilter[] = [];
  /** The last finished search, so more of its listings can be compared. */
  private last: {
    readonly queryId: string;
    /** Set when the listings must be filtered by currency here. */
    readonly currency?: string | undefined;
    readonly others: readonly OtherModifier[];
    readonly loaded: readonly PricedListing[];
    readonly rest: readonly string[];
    readonly checked: number;
  } | null = null;

  constructor(private readonly client: TradeClient) {}

  async leagues(preferred: string | null) {
    const leagues = await this.client.getLeagues();
    return { leagues, selected: resolveLeagueId(leagues, preferred) };
  }

  async check(
    text: string | null,
    preferred: string | null,
    enabled: readonly string[] | null,
    currency?: string,
    minimums?: Readonly<Record<string, number>>,
    status?: unknown,
    check?: PriceRequest,
  ) {
    const listingStatus = isListingStatus(status)
      ? status
      : defaultListingStatus(this.client.game);
    this.last = null;
    if (text !== null) {
      this.item = parseItemText(text);
      this.filters = [];
    }
    if (!this.item?.ok) throw new Error(this.item?.message ?? 'Copy an item first.');
    const { item } = this.item;
    const { leagues, selected } = await this.leagues(preferred);
    if (selected === null) throw new Error('No PC trade leagues are available.');
    const exchange = await this.client.quoteExchangeItem(item, selected, check);
    if (exchange !== null) {
      this.filters = [];
      return {
        leagues,
        selected,
        itemName: item.name,
        exchange,
        filters: [],
        total: exchange.offers.length,
        listings: exchange.offers.slice(0, 10).map((offer) => ({
          amount: offer.wantAmount / offer.giveAmount,
          currency: exchange.unit,
          accountName: offer.accountName,
          presence: 'online' as const,
          stock: offer.stock,
          minimum: offer.giveAmount,
        })),
        typical:
          exchange.perItemChaos === null
            ? null
            : {
                amount: exchange.perItemChaos,
                currency: exchange.unit,
                chaos: null,
                base: exchange.unit,
              },
        tradeUrl: exchange.url,
      };
    }
    const [stats, baseTypes] = await Promise.all([
      this.client.getStatIndex(),
      this.client.getBaseTypeIndex(),
    ]);
    const game = this.client.game;
    if (text !== null || this.filters.length === 0)
      this.filters = windowsFilters(item, stats);
    const requested = enabled === null ? null : new Set(enabled);
    let filters = this.filters;
    if (requested !== null) {
      // Every selector travels as key=option, including explicit Any.
      // Older callers send just the checkboxes, retaining copied defaults.
      for (const row of this.filters) {
        const choice = row.choices?.find((option) =>
          requested.has(row.key + '=' + option.id),
        );
        if (choice) filters = setFilterChoice(filters, row.key, choice.id);
      }
      filters = filters.map((row) => {
        if (row.choices) return row;
        const selected = requested.has(row.key);
        return {
          ...row,
          selected,
          picked: selected && (row.picked || !row.selected),
        };
      });
    }
    filters = filters.map((filter) => {
      const min = minimums?.[filter.key];
      return typeof min === 'number' && Number.isFinite(min) && filter.value !== null
        ? { ...filter, min, max: filter.exact ? min : null }
        : filter;
    });
    const combined = new Set(
      filters
        .filter((row) => row.selected && row.key !== 'jewel:seed')
        .flatMap((row) => row.combinedKeys ?? []),
    );
    if (combined.size)
      filters = filters.map((filter) =>
        combined.has(filter.key) ? { ...filter, selected: false } : filter,
      );
    const makeQuery = () => {
      const query = buildQuery(item, filters, {
        baseTypes,
        game,
        status: listingStatus,
      });
      if (currency !== undefined && LISTING_CURRENCIES.has(currency)) {
        return {
          ...query,
          query: {
            ...query.query,
            filters: {
              ...query.query.filters,
              trade_filters: { filters: { price: { option: currency } } },
            },
          },
        };
      }
      return query;
    };
    let query = makeQuery();
    let search = await this.client.search(selected, query, false, check);
    // Relax only automatic searches; honor a manually chosen filter set exactly.
    for (
      let attempt = 0;
      enabled === null && search.total === 0 && attempt < 2;
      attempt++
    ) {
      const next = relaxWeakest(filters, search.omitted);
      if (next === null) break;
      filters = next;
      query = makeQuery();
      search = await this.client.search(selected, query, false, check);
    }
    this.filters = filters;
    const offers = await this.client.fetchListings(
      search.result,
      search.id,
      false,
      check,
    );
    // The currency did not fit the trade site's limit, so apply it here.
    const byCurrency = search.omitted?.includes('price') ?? false;
    const fetched = byCurrency
      ? offers.filter((offer) => offer.listing.price?.currency === currency)
      : offers;
    const itemName = item.name + itemStateSuffix(item);
    const first = firstAsk(search.result, fetched);
    const byId = new Map(fetched.map((entry) => [entry.id, entry]));
    const loaded = toPricedListings(
      search.result.slice(0, 10).flatMap((id) => {
        const entry = byId.get(id);
        return entry === undefined ? [] : [entry];
      }),
    );
    this.last = {
      queryId: search.id,
      ...(byCurrency ? { currency } : {}),
      others: otherModifiers(item, filters, search.omitted),
      loaded,
      rest: search.result.slice(10),
      checked: Math.min(10, search.result.length),
    };
    return {
      leagues,
      exchange: null,
      matchWarning: filters.find((row) => row.matchWarning)?.matchWarning,
      limitNotice: omittedNotice(search, filters),
      selected,
      status: listingStatus,
      total: search.total,
      ...this.compared(),
      typical: await this.typical(selected, loaded),
      itemName,
      filters: filters.map(
        ({
          key,
          label,
          selected,
          value,
          min,
          combinedKeys,
          tooltip,
          exact,
          choices,
          choice,
        }) => ({
          key,
          label,
          enabled: selected,
          choices,
          choice,
          value,
          min,
          combinedKeys,
          tooltip,
          exact: exact ?? false,
        }),
      ),
      watch: first && {
        url: tradeSearchUrl(selected, search.id, game),
        name: itemName || first.item.baseType || first.item.typeLine,
        icon: itemIcon(first.item.icon),
        query,
        sellerStatus: listingStatus,
        seller: first.listing.account?.name,
        price: first.listing.price?.amount,
        currency: first.listing.price?.currency,
        checked: Date.now(),
      },
      tradeUrl: tradeSearchUrl(selected, search.id, game),
    };
  }

  /** Loads the next listings of the last search, to compare them too. */
  async more(check?: PriceRequest) {
    const { last } = this;
    if (!last?.rest.length) throw new Error('No more listings to check.');
    const page = await this.client
      .fetchListings(last.rest.slice(0, 10), last.queryId, true, check)
      .catch(() => {
        throw new Error('Could not load more listings. Try again shortly.');
      });
    const added = last.currency
      ? page.filter((offer) => offer.listing.price?.currency === last.currency)
      : page;
    this.last = {
      ...last,
      loaded: [...last.loaded, ...toPricedListings(added)],
      rest: last.rest.slice(10),
      checked: last.checked + Math.min(10, last.rest.length),
    };
    return this.compared();
  }

  /** The loaded listings, closest to the item first, as the app shows them. */
  private compared() {
    const { others, loaded, rest, checked } = this.last!;
    const listings = compareListings(loaded, others);
    const summary = describeMatches(listings, others, checked);
    return {
      listings: listings.map(({ rolls: _rolls, also, lacks, ...listing }) => ({
        ...listing,
        ...(also.length
          ? {
              match: {
                text: matchText({ ...listing, also, lacks }),
                missing: missingText({ ...listing, also, lacks }),
              },
            }
          : {}),
      })),
      comparison: summary && {
        ...summary,
        more: rest.length > 0,
        // The app asks for these by itself, so the first prices never wait.
        auto: rest.length > 0 && checked < AUTO_COMPARED && this.client.canCompareMore(),
      },
    };
  }

  /**
   * The headline price: the median asking price, restated in the largest
   * currency it is worth at least one of (Divine Orbs on PoE 1; Chaos or
   * Divine Orbs on PoE 2, where prices are compared in exalted). The exchange
   * rate is cached by the client, so repeated checks do not each spend a
   * request; if it fails, the base figure stands on its own.
   *
   * `chaos` keeps its historical name: it is the amount in `base`, the game's
   * everyday unit, shown under a restated headline.
   */
  private async typical(
    league: string,
    listings: readonly PricedListing[],
  ): Promise<{
    amount: number;
    currency: string;
    chaos: number | null;
    base: string;
  } | null> {
    const spread = distribution(listings);
    if (spread === null) return null;
    const { baseCurrency, quoteCurrencies } = this.client.profile;
    if (spread.currency !== baseCurrency) {
      return {
        amount: spread.median,
        currency: spread.currency,
        chaos: null,
        base: baseCurrency,
      };
    }
    // Never wait on a conversion. Use fresh rates from a prior lookup and
    // populate the cache at background priority when there is no quote yet.
    const rates = this.client.cachedRates(league, quoteCurrencies, baseCurrency);
    if (!rates) {
      void this.client
        .currencyRates(league, quoteCurrencies, baseCurrency, { background: true })
        .catch(() => {});
    } else {
      let best: { currency: string; rate: number } | null = null;
      for (const currency of quoteCurrencies) {
        const rate = rates?.get(currency)?.median ?? 0;
        if (rate > 0 && spread.median >= rate && rate > (best?.rate ?? 0))
          best = { currency, rate };
      }
      if (best !== null) {
        return {
          amount: spread.median / best.rate,
          currency: best.currency,
          chaos: spread.median,
          base: baseCurrency,
        };
      }
    }
    return {
      amount: spread.median,
      currency: baseCurrency,
      chaos: null,
      base: baseCurrency,
    };
  }
}
