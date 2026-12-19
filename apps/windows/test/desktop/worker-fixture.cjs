const console = require('node:console');

const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { setTimeout } = require('node:timers');

const lines = createInterface({ input: process.stdin });
let checks = 0;
let copiedText = null;
// Later lookups answer late, so the test can dismiss the overlay mid-search.
const reply = (body) => setTimeout(() => console.log(body), checks === 2 ? 2500 : 0);
lines.on('line', (line) => {
  const request = JSON.parse(line);
  const selected = request.game === 'poe2' ? 'Conquerors of Wraeclast' : 'Covens';
  const leagues = [{ id: selected, text: selected }];
  // The update check finds nothing new, so captures never show the update
  // banner, except in the update test (EXILEWORTH_TEST_UPDATE), which offers
  // a newer release to check the banner appears.
  if (request.action === 'update') {
    const offered =
      process.env.EXILEWORTH_TEST_UPDATE && (request.refresh || request.manual)
        ? {
            platform: 'windows',
            version: '9.9.9',
            tag: 'v9.9.9',
            name: 'ExileWorth 9.9.9',
            pageUrl: 'https://github.com/wild-butterfly/ExileWorth/releases/tag/v9.9.9',
            publishedAt: '2026-12-11T00:00:00Z',
            notes: 'Test release.',
            download: {
              name: 'ExileWorth-9.9.9-Windows-x64.zip',
              url: 'https://github.com/wild-butterfly/ExileWorth/releases/download/v9.9.9/ExileWorth-9.9.9-Windows-x64.zip',
              size: 1,
              sha256: null,
            },
          }
        : null;
    console.log(
      JSON.stringify({
        result: {
          currentVersion: request.currentVersion,
          latest: offered,
          updateAvailable: offered !== null,
          checkedAt: null,
          problem: null,
          fromCache: false,
        },
      }),
    );
    return;
  }
  if (request.action === 'icons') {
    console.log(JSON.stringify({ result: {} }));
    return;
  }
  // A sample of real Covens market data, captured once, for deterministic screenshots.
  if (request.action === 'market' || request.action === 'itemHistory') {
    const fixture = JSON.parse(
      readFileSync(join(__dirname, 'market-fixture.json'), 'utf8'),
    );
    const result = request.action === 'market' ? fixture.market : fixture.itemHistory;
    console.log(JSON.stringify({ result }));
    return;
  }
  if (request.action === 'check' && process.env.EXILEWORTH_TEST_EXCHANGE === '1') {
    console.log(
      JSON.stringify({
        result: JSON.parse(
          readFileSync(join(__dirname, 'exchange-snapshot.json'), 'utf8'),
        ),
      }),
    );
    return;
  }
  if (request.action === 'check' && request.text !== null && request.text !== undefined) {
    checks += 1;
    copiedText = request.text;
    // The desktop test dismisses the rate limit, then reopens it with Alt+E.
    if (checks === 4) {
      console.log(
        JSON.stringify({
          error: 'Slow down',
          code: 'rate_limited',
          retryAfterMs: 4000,
          cachedPrice: { amount: 145, currency: 'divine', at: Date.now() - 42000 },
        }),
      );
      return;
    }
  }
  if (
    request.action === 'check' &&
    request.minimums?.['fixture:life'] === 72 &&
    request.enabled?.includes('fixture:life')
  ) {
    writeFileSync(process.env.EXILEWORTH_TEST_FILTERS, 'verified');
  }
  if (request.action === 'watch') {
    console.log(
      JSON.stringify({
        result: {
          item: {
            ...request.watch,
            name: 'Mageblood',
            sellerStatus: request.watch.sellerStatus ?? 'available',
            price: request.watch.sellerStatus === 'securable' ? 155 : 139,
            currency: 'divine',
            checked: Date.now(),
          },
        },
      }),
    );
    return;
  }
  if (request.action === 'leagues') {
    console.log(JSON.stringify({ result: { leagues, selected } }));
  } else if (request.action === 'trades') {
    const expected = [
      'Hi, one moment please.',
      'Sorry, that one is already sold.',
      'Hi, are you still interested?',
    ];
    if (
      request.lines.some((line) => line.includes('@From FixtureBuyer:')) &&
      JSON.stringify(request.replies) === JSON.stringify(expected)
    ) {
      writeFileSync(process.env.EXILEWORTH_TEST_REPLIES, 'verified');
    }
    // Return the latest matching fixture whisper so the popup must render its actual direction.
    const match = request.lines
      .map((entry) =>
        /@(From|To) (\w+): Hi, I would like to buy your (.+) listed for (.+) in Covens/.exec(
          entry,
        ),
      )
      .filter(Boolean)
      .at(-1);
    if (!match) return console.log(JSON.stringify({ result: [] }));
    const [, marker, character, item, price] = match;
    console.log(
      JSON.stringify({
        result: [
          {
            character,
            summary: `${item} — ${price}`,
            direction: marker === 'To' ? 'outgoing' : 'incoming',
            reply: `@${character} Thanks!`,
            invite: `/invite ${character}`,
            trade: `/tradewith ${character}`,
            kick: `/kick ${character}`,
            replies: request.replies.map((message) => `@${character} ${message}`),
          },
        ],
      }),
    );
  } else if (copiedText?.includes('Divine Orb')) {
    reply(
      JSON.stringify({
        result: {
          leagues,
          selected,
          total: 0,
          itemName: 'Brimstone Claw (Corrupted)',
          listings: [],
          filters: [{"key": "base:ilvl", "kind": "property", "property": "ilvl", "label": "Item level", "statId": "", "value": 82, "selected": true, "min": 82, "max": null, "exact": false, "relaxable": false, "weight": 0, "enabled": true}, {"key": "base:rarity", "label": "Item rarity", "selected": true, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "normal", "label": "Normal"}, {"id": "magic", "label": "Magic"}, {"id": "rare", "label": "Rare"}, {"id": "unique", "label": "Unique"}, {"id": "uniquefoil", "label": "Unique (Foil)"}, {"id": "nonunique", "label": "Non-unique"}], "choice": "normal", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": true}, {"key": "base:identified", "label": "Identified", "selected": true, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "true", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": true}, {"key": "base:corrupted", "label": "Corrupted", "selected": true, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "false", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": true}, {"key": "base:sanctified", "label": "Sanctified", "selected": true, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "false", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": true}, {"key": "base:mirrored", "label": "Mirrored", "selected": true, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "false", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": true}, {"key": "base:twice_corrupted", "label": "Twice corrupted", "selected": false, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "any", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": false}, {"key": "base:fractured_item", "label": "Fractured", "selected": false, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "any", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": false}, {"key": "base:veiled", "label": "Unrevealed", "selected": false, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "any", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": false}, {"key": "base:desecrated", "label": "Desecrated", "selected": false, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "any", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": false}, {"key": "base:crafted", "label": "Crafted", "selected": false, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "any", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": false}, {"key": "base:foreseeing", "label": "Foreseeing", "selected": false, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "any", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": false}, {"key": "base:mutated", "label": "Cultivated Vaal Unique", "selected": false, "kind": "property", "statId": "", "choices": [{"id": "any", "label": "Any"}, {"id": "true", "label": "Yes"}, {"id": "false", "label": "No"}], "choice": "any", "value": null, "min": null, "max": null, "relaxable": false, "weight": 0, "enabled": false}, {"key": "base:ilvl_max", "kind": "property", "property": "ilvl_max", "label": "Item level maximum", "statId": "", "value": 82, "selected": false, "min": 82, "max": null, "exact": false, "relaxable": false, "weight": 0, "enabled": false}, {"key": "base:quality", "kind": "property", "property": "quality", "label": "Quality minimum (%)", "statId": "", "value": 20, "selected": false, "min": 20, "max": null, "exact": false, "relaxable": false, "weight": 0, "enabled": false}, {"key": "base:quality_max", "kind": "property", "property": "quality_max", "label": "Quality maximum (%)", "statId": "", "value": 20, "selected": false, "min": 20, "max": null, "exact": false, "relaxable": false, "weight": 0, "enabled": false}, {"key": "property:ar", "label": "Armour", "value": 169, "min": 169, "enabled": true}, {"key": "property:ev", "label": "Evasion Rating", "value": 154, "min": 154, "enabled": true}, {"key": "combined:elemental-resistance", "label": "Total elemental res.: 36%", "value": 36, "min": 36, "enabled": false, "combinedKeys": ["cold", "lightning"]}, {"key": "cold", "label": "+18% to Cold Resistance", "value": 18, "min": 18, "enabled": false}, {"key": "lightning", "label": "+18% to Lightning Resistance", "value": 18, "min": 18, "enabled": false}],
          tradeUrl: 'https://www.pathofexile.com/trade/search/Covens/fixture',
        },
      }),
    );
  } else {
    reply(JSON.stringify({ error: 'The expected copy did not reach the worker.' }));
  }
});
