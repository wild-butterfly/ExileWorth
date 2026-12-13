import React, { useEffect, useState, useRef } from 'react';
import {
  Image,
  Linking,
  Pressable,
  ScrollView,
  Settings,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  leagueChange,
  resolveLeagueId,
  selectedLeagueId,
  LISTING_STATUSES,
  type ListingStatus,
  type Game,
} from '@vaaluation/shared-types';
import { shortListingStatus } from '../components/SellersMenu';
import { GameSwitch } from '../components/GameSwitch';
import { LeaguePicker } from '../components/LeaguePicker';
import { useSettings } from '../state/SettingsContext';
import { useLeagues } from '../hooks/useLeagues';
import { useTradeHistory } from '../hooks/useTradeHistory';
import { watchNotifications, homeActivity, type Activity } from '../native/VLTrade';
import {
  atTarget,
  refreshable,
  onWatchChange,
  amount,
  validAmount,
  dailyProfit,
  tradeLink,
  duration,
  itemIcon,
  readWatch,
  saveWatch,
  type WatchItem,
} from '../state/home';

import { watchSearch } from '../services/watchSearch';
import { useTradeCooldown } from '../hooks/useTradeCooldown';

function Button({
  label,
  press,
  primary = false,
}: {
  label: string;
  press: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={press}
      style={({ pressed }) => [
        s.button,
        primary && s.primary,
        pressed && { opacity: 0.7 },
      ]}
    >
      <Text style={s.action}>{label}</Text>
    </Pressable>
  );
}

function Field({
  label,
  value,
  set,
}: {
  label: string;
  value: string;
  set: (v: string) => void;
}) {
  return (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor="#b5a9ac"
      style={s.input}
      value={value}
      onChangeText={set}
      autoCorrect={false}
      autoCapitalize="none"
    />
  );
}

function Thumbnail({ icon }: { icon?: string }) {
  const [failed, setFailed] = useState(false);
  const uri = itemIcon(icon);
  return uri && !failed ? (
    <Image
      style={s.image}
      source={{ uri }}
      resizeMode="contain"
      onError={() => setFailed(true)}
    />
  ) : (
    <View style={[s.image, s.center]}>
      <Text style={s.star}>◇</Text>
    </View>
  );
}

function checkedLabel(timestamp: number) {
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes === 0) return 'Checked just now';
  if (minutes < 60) return 'Checked ' + minutes + 'm ago';
  if (minutes < 1440) return 'Checked ' + Math.floor(minutes / 60) + 'h ago';
  return 'Checked ' + new Date(timestamp).toLocaleDateString();
}

function WatchSellers({
  item,
  disabled,
  change,
}: {
  item: WatchItem;
  disabled: boolean;
  change: (status: ListingStatus) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 3 }}>
      {LISTING_STATUSES.map((status) => {
        const selected = item.sellerStatus === status;
        const label = shortListingStatus(status);
        return (
          <Pressable
            key={status}
            accessibilityRole="button"
            accessibilityLabel={'Sellers · ' + label}
            accessibilityState={{ selected, disabled }}
            disabled={disabled || selected}
            onPress={() => change(status)}
            style={[s.button, { paddingHorizontal: 5 }, selected && s.primary]}
          >
            <Text style={s.action}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Watchlist({
  game,
  league,
  draft,
  onDismiss,
  onPrice,
}: {
  game: Game;
  league: string;
  draft?: WatchItem;
  onDismiss: () => void;
  onPrice: () => void;
}) {
  const [items, setItems] = useState(() => readWatch(game, league));
  const [allowed, setAllowed] = useState<boolean>();
  const hasTargets = items.some((i) => i.target && refreshable(i));
  useEffect(() => onWatchChange(() => setItems(readWatch(game, league))), [game, league]);
  useEffect(() => {
    if (!hasTargets) return;
    const check = () =>
      void watchNotifications(false)
        .then(setAllowed)
        .catch(() => setAllowed(false));
    check();
    const timer = setInterval(check, 30000);
    return () => clearInterval(timer);
  }, [hasTargets]);
  const [editing, edit] = useState<WatchItem | null>(() =>
    draft && tradeLink(draft.url, game, league)
      ? { ...items.find((i) => i.url === draft.url), ...draft }
      : null,
  );
  const [error, fail] = useState('');
  const [target, setTarget] = useState(editing?.target?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const cooldown = useTradeCooldown();
  const revision = useRef(0);
  const link = editing && !editing.checked ? tradeLink(editing.url, game, league) : null;
  const lookup = async (item: WatchItem, refresh: boolean) => {
    if (busy || cooldown.seconds) return;
    const id = ++revision.current;
    setBusy(true);
    fail('');
    try {
      const next = await watchSearch(game, league, item);
      if (revision.current !== id) return;
      if (refresh)
        commit(readWatch(game, league).map((i) => (i.url === item.url ? next : i)));
      else if (item.checked) {
        edit((prev) => (prev ? { ...next, name: prev.name } : prev));
      } else {
        const prior = readWatch(game, league).find((i) => i.url === next.url);
        const merged = prior
          ? {
              ...next,
              name: prior.name,
              target: prior.target,
              targetCurrency:
                prior.targetCurrency ?? (prior.target ? prior.currency : undefined),
            }
          : next;
        edit(merged);
        setTarget(merged.target?.toString() ?? '');
      }
    } catch (e) {
      if (revision.current === id && !cooldown.start(e))
        fail(e instanceof Error ? e.message : 'Could not load listings.');
    } finally {
      if (id === revision.current) setBusy(false);
    }
  };
  useEffect(() => {
    if (!link || !editing || !link.split('/').pop()?.startsWith('H4sI')) return;
    const timer = setTimeout(() => void lookup({ ...editing, url: link }, false), 500);
    return () => clearTimeout(timer);
  }, [link]);
  useEffect(
    () => () => {
      revision.current++;
    },
    [],
  );
  function begin(item: WatchItem | null) {
    revision.current++;
    setBusy(false);
    edit(item);
    setTarget(item?.target?.toString() ?? '');
    fail('');
    onDismiss();
  }
  function commit(next: WatchItem[]) {
    saveWatch(game, league, next);
    setItems(readWatch(game, league));
    begin(null);
  }
  async function save() {
    if (!editing || busy) return;
    const url = tradeLink(editing.url, game, league);
    if (!url)
      return fail(
        'Paste the full trade URL including the selected league and search code.',
      );
    if (!editing.checked && url.split('/').pop()?.startsWith('H4sI')) {
      void lookup(editing, false);
      return;
    }
    if (target.trim() && (!validAmount(target) || amount(target) <= 0))
      return fail('Leave the target blank or enter a positive amount.');
    const newTarget = target.trim() ? amount(target) : undefined;
    if (newTarget && refreshable(editing)) {
      const id = ++revision.current;
      setBusy(true);
      const permission = await watchNotifications(true).catch(() => false);
      if (id !== revision.current) return;
      setAllowed(permission);
      setBusy(false);
    }
    const current = readWatch(game, league);
    const old = current.find((i) => i.url === url);
    const entry = {
      ...(editing.checked ? {} : old),
      ...editing,
      ...(old &&
      old.sellerStatus === editing.sellerStatus &&
      (old.checked ?? 0) > (editing.checked ?? 0)
        ? old
        : {}),
      url,
      name: editing.name.trim() || old?.name || 'Saved search',
      target: newTarget,
      targetCurrency: newTarget
        ? (editing.targetCurrency ?? editing.currency)
        : undefined,
    };
    commit([entry, ...current.filter((i) => i.url !== url)]);
  }
  const existing = editing && items.some((i) => i.url === editing.url);
  return (
    <View style={[s.panel, s.column, { flex: 1.25 }]}>
      <View style={s.row}>
        <Text style={s.title}>Watchlist</Text>
        {!editing && !busy && (
          <Button
            label="＋ Add item"
            primary
            press={() => begin({ name: '', url: '', currency: 'divine' })}
          />
        )}
      </View>
      {busy && <Text style={s.small}>Checking trade listings…</Text>}
      {cooldown.seconds > 0 && <Text style={s.link}>{cooldown.message}</Text>}
      {editing ? (
        <View style={s.group}>
          {editing.checked || existing ? (
            <Text style={s.small} numberOfLines={1}>
              {editing.url}
            </Text>
          ) : (
            <Field
              label="Paste trade search URL (⌘V or Ctrl+V)"
              value={editing.url}
              set={(url) => begin({ url: url.trim(), name: '', currency: 'divine' })}
            />
          )}
          {editing.checked ? (
            <View style={s.row}>
              <Thumbnail icon={editing.icon} />
              <View style={s.column}>
                <Text style={s.body}>{editing.name}</Text>
                <Text style={s.small}>
                  {editing.price === undefined
                    ? 'No listings'
                    : editing.firstAsk
                      ? 'Lowest listed'
                      : 'Median asking price'}
                </Text>
              </View>
              <Text style={s.body}>
                {editing.price === undefined
                  ? '—'
                  : editing.price + ' ' + editing.currency}
              </Text>
            </View>
          ) : null}
          {editing.checked ||
          existing ||
          (link && !link.split('/').pop()?.startsWith('H4sI')) ? (
            <View style={s.group}>
              {!editing.checked && (
                <Text style={s.small}>
                  Link only · For prices, copy a full search with filters or use Price
                  Check.
                </Text>
              )}
              <Field
                label="Search name"
                value={editing.name}
                set={(name) => edit({ ...editing, name })}
              />
              {refreshable(editing) && (
                <>
                  <WatchSellers
                    item={editing}
                    disabled={busy || !!cooldown.seconds}
                    change={(sellerStatus) =>
                      void lookup({ ...editing, sellerStatus }, false)
                    }
                  />
                  <Text style={s.small}>
                    Optional buy target · {editing.targetCurrency ?? editing.currency}
                  </Text>
                  <Field label="Target price" value={target} set={setTarget} />
                </>
              )}
            </View>
          ) : null}
          {error ? <Text style={s.link}>{error}</Text> : null}
          <View style={s.row}>
            <Button label="Cancel" press={() => begin(null)} />
            {existing && (
              <Button
                label="Remove"
                press={() => commit(items.filter((i) => i.url !== editing.url))}
              />
            )}
            {!busy && (
              <Button
                label={
                  !editing.checked && link?.split('/').pop()?.startsWith('H4sI')
                    ? 'Check price'
                    : 'Save'
                }
                primary
                press={save}
              />
            )}
          </View>
        </View>
      ) : items.length === 0 ? (
        <View style={s.empty}>
          <Text style={s.star}>☆</Text>
          <Text style={s.body}>Watch your first item</Text>
          <Text style={[s.small, s.centerText]}>
            Paste a trade search with ＋ Add item or choose Watch item after a desktop
            price check.
          </Text>
          <Button label="Open Price Check" press={onPrice} />
        </View>
      ) : (
        items.map((item) => (
          <View key={item.url} style={[s.group, s.divider]}>
            <View style={s.row}>
              <Thumbnail key={item.icon} icon={item.icon} />
              <View style={s.column}>
                <Pressable
                  accessibilityRole="link"
                  onPress={() =>
                    void Linking.openURL(
                      tradeLink(item.resultUrl ?? '', game, league) ?? item.url,
                    ).catch(() => fail('Could not open the trade site.'))
                  }
                >
                  <Text style={s.body} numberOfLines={2}>
                    {item.name} ↗
                  </Text>
                </Pressable>
                <Text style={s.small}>
                  {item.checked ? checkedLabel(item.checked) : 'Saved search'}
                </Text>
              </View>
              <View style={s.priceColumn}>
                <Text style={[s.price, atTarget(item) && s.green]}>
                  {item.price === undefined ? '—' : item.price + ' ' + item.currency}
                </Text>
                <Text style={s.small}>
                  {item.firstAsk
                    ? item.price === undefined
                      ? 'No listings'
                      : 'Lowest listed'
                    : item.checked
                      ? 'Median'
                      : 'Link only'}
                </Text>
                {item.target !== undefined && (
                  <Text style={s.small}>
                    {atTarget(item) ? '✓ Met' : 'Target'} {item.target}{' '}
                    {item.targetCurrency ?? item.currency}
                  </Text>
                )}
              </View>
            </View>
            <View style={[s.row, { flexWrap: 'wrap' }]}>
              {refreshable(item) && (
                <WatchSellers
                  item={item}
                  disabled={busy || !!cooldown.seconds}
                  change={(sellerStatus) => void lookup({ ...item, sellerStatus }, true)}
                />
              )}
              <View style={{ flexDirection: 'row', gap: 4 }}>
                {!busy && !cooldown.seconds && refreshable(item) && (
                  <Button label="Refresh" press={() => void lookup(item, true)} />
                )}
                <Button label="Edit" press={() => begin(item)} />
              </View>
            </View>
          </View>
        ))
      )}
      {!editing && error ? <Text style={s.link}>{error}</Text> : null}
      {hasTargets && allowed === false && (
        <Text style={s.link}>
          Enable ExileWorth in System Settings → Notifications for price alerts.
        </Text>
      )}
      {items.some(refreshable) && (
        <Text style={s.small}>Auto-refresh · About every 5 min</Text>
      )}
    </View>
  );
}

function Times({ areas, enabled }: { areas: Activity['areas']; enabled: boolean }) {
  const all = Object.entries(areas).sort((a, b) => b[1] - a[1]);
  const other = (name: string) => /hideout/i.test(name) || name === 'Other areas';
  const named = all.filter(([n]) => !other(n));
  const total = named.reduce((sum, [, v]) => sum + v, 0);
  return (
    <View style={[s.panel, s.column]}>
      <View style={s.row}>
        <Text style={s.title}>Time by map</Text>
        <Text style={s.body}>{duration(total)}</Text>
      </View>
      {named.map(([name, seconds]) => (
        <View key={name} style={s.group}>
          <View style={s.row}>
            <Text style={[s.body, s.column]}>{name}</Text>
            <Text style={s.body}>{duration(seconds)}</Text>
          </View>
          <View style={s.track}>
            <View style={[s.fill, { width: `${(100 * seconds) / total}%` }]} />
          </View>
        </View>
      ))}
      {!named.length && (
        <View style={s.empty}>
          <Text style={s.star}>◷</Text>
          <Text style={s.body}>No areas recorded today</Text>
          <Text style={[s.small, s.centerText]}>
            {enabled
              ? 'Enter an area with the game in front to start tracking.'
              : 'Enable trade whispers in Settings to read area changes from the client log.'}
          </Text>
        </View>
      )}
      {all
        .filter(([n]) => other(n))
        .map(([name, time]) => (
          <View key={name} style={[s.row, s.divider]}>
            <Text style={s.small}>{name}</Text>
            <Text style={s.small}>{duration(time)}</Text>
          </View>
        ))}
      <Text style={s.small}>Foreground time · Includes campaign areas and towns</Text>
    </View>
  );
}

function Daily({ game, activity }: { game: Game; activity: Activity }) {
  const { entries, reload } = useTradeHistory(game);
  useEffect(() => {
    const timer = setInterval(() => {
      reload();
    }, 30000);
    return () => clearInterval(timer);
  }, [reload]);
  const handled = entries.filter((e) => Date.parse(e.completedAt) >= activity.day * 1000);
  const incoming = handled.filter((e) => e.request?.direction === 'incoming').length;
  const key = 'ew.profit.' + game;
  const [values, setValues] = useState<string[]>(() => {
    const data = Settings.get(key);
    return data?.day === activity.day &&
      Array.isArray(data.values) &&
      data.values.length === 3 &&
      data.values.every((v: unknown) => typeof v === 'string' && validAmount(v))
      ? data.values
      : ['0', '0', '0'];
  });
  const [draft, edit] = useState<string[] | null>(null);
  const profit = dailyProfit(amount(values[0]), amount(values[1]), amount(values[2]));
  const time = Object.values(activity.areas).reduce((a, b) => a + b, 0);
  return (
    <View style={[s.panel, s.daily]}>
      <View style={s.row}>
        <Text style={s.title}>Today’s activity</Text>
        <Text style={s.small}>
          {new Date(activity.day * 1000).toLocaleDateString(undefined, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </Text>
      </View>
      <View style={s.row}>
        {[
          ['Time played', duration(time), 'Foreground'],
          ['Price checks', String(activity.checks), 'Today'],
          [
            'Trades handled',
            String(handled.length),
            incoming + ' in · ' + (handled.length - incoming) + ' out',
          ],
          ['Daily profit', (profit > 0 ? '+' : '') + profit + ' div', ''],
        ].map(([label, value, sub], i) => (
          <View style={[s.column, i > 0 && s.sep]} key={label}>
            <Text style={s.small}>{label}</Text>
            <Text style={[s.value, i === 3 && (profit < 0 ? s.link : s.green)]}>
              {value}
            </Text>
            {i === 3 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => edit(draft ? null : values)}
              >
                <Text style={s.link}>{draft ? 'Cancel' : 'See breakdown ↓'}</Text>
              </Pressable>
            ) : (
              <Text style={s.small}>{sub}</Text>
            )}
          </View>
        ))}
      </View>
      {draft && (
        <View style={[s.divider, s.group]}>
          <Text style={s.small}>
            Enter today’s confirmed totals in Divine Orbs. Requests marked Done don’t
            change profit.
          </Text>
          <View style={s.row}>
            {['Sales', 'Cost of items sold', 'Other expenses'].map((label, i) => (
              <View key={label} style={s.column}>
                <Text style={s.small}>{label}</Text>
                <Field
                  label={label}
                  value={draft[i]}
                  set={(v) => edit(draft.map((old, j) => (i === j ? v : old)))}
                />
              </View>
            ))}
            <Button
              label="Save totals"
              primary
              press={() => {
                if (!draft.every(validAmount)) return;
                Settings.set({ [key]: { day: activity.day, values: draft } });
                setValues(draft);
                edit(null);
              }}
            />
          </View>
          {!draft.every(validAmount) && (
            <Text style={s.link}>
              Enter non-negative amounts with up to four decimal places.
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

export function HomeScreen({
  onLeague,
  draft,
  onDismiss,
  onPrice,
}: {
  onLeague?: (value: {
    game: Game;
    league: string | null;
    preferred: string | null;
  }) => void;
  draft?: WatchItem;
  onDismiss: () => void;
  onPrice: () => void;
}) {
  const { settings, update } = useSettings();
  const preferred = selectedLeagueId(settings);
  const game = settings.game;
  const { leagues, error, reload } = useLeagues(game);
  const league =
    resolveLeagueId(leagues, selectedLeagueId(settings)) ?? selectedLeagueId(settings);
  useEffect(
    () => onLeague?.({ game, league, preferred }),
    [game, league, preferred, onLeague],
  );
  const [stats, setStats] = useState<{ game: Game; data: Activity }>();
  useEffect(() => {
    let alive = true;
    const load = () =>
      homeActivity(game)
        .then((data) => {
          if (alive) setStats({ game, data });
        })
        .catch(() => {
          if (alive) setStats(undefined);
        });
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [game]);
  const activity = stats?.game === game ? stats.data : null;
  return (
    <ScrollView contentContainerStyle={s.content}>
      <View style={s.row}>
        <Text style={[s.heading, s.column]}>Home</Text>
        <GameSwitch
          game={game}
          onChange={(next) => {
            onDismiss();
            update({ game: next });
          }}
        />
        <LeaguePicker
          leagues={leagues}
          selected={league}
          onChange={(id) => {
            onDismiss();
            update(leagueChange(game, id));
          }}
        />
      </View>
      {activity ? (
        <Daily key={game + activity.day} game={game} activity={activity} />
      ) : (
        <Text style={s.small}>Loading activity…</Text>
      )}
      {error && <Button label="League list unavailable · Retry" press={reload} />}
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        {league ? (
          <Watchlist
            key={game + league}
            game={game}
            league={league}
            draft={draft}
            onDismiss={onDismiss}
            onPrice={onPrice}
          />
        ) : (
          <Text style={[s.small, s.column]}>Select a league to view your watchlist.</Text>
        )}
        <Times areas={activity?.areas ?? {}} enabled={settings.tradeWhispersEnabled} />
      </View>
      <Text style={s.small}>
        Activity across all leagues today · Watchlist for the selected league
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  content: { padding: 19, gap: 15 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 9,
  },
  column: { flex: 1, minWidth: 0 },
  panel: {
    backgroundColor: '#1a171a',
    borderColor: '#352d30',
    borderWidth: 1,
    borderRadius: 12,
    padding: 15,
    gap: 14,
  },
  daily: { backgroundColor: '#21171b' },
  heading: { color: '#fff7f5', fontSize: 23, fontWeight: '700' },
  title: { fontSize: 16, fontWeight: '600', color: '#fff6f5' },
  value: { fontSize: 21, fontWeight: '600', color: '#faf5f4', marginVertical: 4 },
  priceColumn: { alignItems: 'flex-end', maxWidth: '35%' },
  price: { fontSize: 14, fontWeight: '600', color: '#f2cf95', textAlign: 'right' },
  body: { fontSize: 13, color: '#f6efec', fontWeight: '500' },
  small: { fontSize: 12, color: '#bdb2b5', lineHeight: 17 },
  sep: { borderLeftWidth: 1, borderColor: '#48343b', paddingLeft: 12 },
  divider: { borderTopWidth: 1, borderColor: '#392f33', paddingTop: 11 },
  link: { color: '#ffa8af', fontSize: 12, lineHeight: 17 },
  green: { color: '#afda9b' },
  center: { alignItems: 'center', justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  image: { width: 40, height: 42, borderRadius: 6, backgroundColor: '#120f11' },
  star: { fontSize: 27, color: '#e9939a' },
  button: {
    backgroundColor: '#2b2428',
    borderColor: '#48393e',
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: 7,
  },
  primary: { backgroundColor: '#b71629', borderColor: '#d62b42' },
  action: { color: '#fff1ee', fontWeight: '600', fontSize: 12 },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 142,
    paddingHorizontal: 12,
    gap: 9,
  },
  group: { gap: 8 },
  input: {
    fontSize: 13,
    color: '#fff5f3',
    backgroundColor: '#110f11',
    borderWidth: 1,
    borderColor: '#48393e',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
  },
  track: { backgroundColor: '#332b2e', height: 6, borderRadius: 3 },
  fill: { height: 6, borderRadius: 3, backgroundColor: '#cf3346' },
});
