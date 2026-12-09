# Checkout Simulator

A browser simulation that shows how self-service checkouts affect a supermarket's revenue and
customer satisfaction.

**Live:** [milesburton.com/checkout-simulator](https://milesburton.com/checkout-simulator/)

![The whole store mid-run: settings on the left, the isometric store, car park and road on the right](docs/screenshots/overview.png)

Choose a mix of manned and self-service checkouts, staffing levels, season and events, then watch
customers arrive, shop, queue and pay. The panel tracks revenue, labour, shrinkage, net profit,
customer mood and how many customers would not come back.

> **Vibe coded.** This project was built almost entirely by an AI coding assistant (Claude Code)
> working from plain-English direction. Tests and CI check it, but no person wrote most of the code
> line by line.

## What it models

- **Checkouts:** 16 positions in any mix of manned lanes and self-checkouts, with age checks,
  bagging errors, missed scans, staff assistance and an optional receipt barrier.
- **Customers:** different shopping missions, basket sizes, patience and pace. About one in nine uses
  a wheelchair, mobility scooter or pushchair, and many of them cannot use a self-checkout unaided.
- **Satisfaction:** every customer has a mood from 0 to 100 that falls as they wait and rises when
  served well. Customers who leave unhappy are counted as lost.
- **Operations:** shelf stock, restocking, deliveries, staff breaks, theft and security.
- **Surroundings:** a shared road, car park, buses, taxis and a petrol station.
- **Conditions:** weather, Christmas trading, panic buying and a fuel crisis, with optional purchase
  limits.

## Screenshots

| Self-checkouts                                                                                                    | Customer mood                                                                      |
| ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| ![Self-checkouts with a guardian and a customer waiting at a locked machine](docs/screenshots/self-checkouts.png) | ![Mood faces over customers queuing, one of them angry](docs/screenshots/mood.png) |
| **Petrol crisis**                                                                                                 | **Mobility**                                                                       |
| ![The petrol station during a fuel crisis, with a tanker unloading](docs/screenshots/petrol-crisis.png)           | ![Wheelchair, pushchair and mobility scooter users](docs/screenshots/mobility.png) |

## Example results

Averages of 8 one-hour runs at 10 customers a minute:

| Checkouts                      | Average queue | Net profit | Would not come back |
| ------------------------------ | ------------- | ---------- | ------------------- |
| All manned                     | 22 s          | £3,552     | 0.7%                |
| Half self-service, 3 guardians | 69 s          | £3,411     | 8.5%                |
| Half self-service, 1 guardian  | 145 s         | £3,045     | 21%                 |
| All self-service, 3 guardians  | 258 s         | £1,894     | 42%                 |

Wages, margins, error rates and behaviour are illustrative assumptions, not retailer data. They are
all in [`src/data.ts`](src/data.ts); replace them with your own figures before drawing conclusions.
Rent, energy and installation costs are not included.

## Getting started

Requires Node 22.12 or later.

```sh
npm ci
npm run dev
```

Scroll to zoom, drag to pan and hover over people or checkouts for details. Store settings apply when
you press Reset.

## Development

```sh
npm test                # unit tests
npm run test:coverage   # fails below 80% coverage of the simulation
npm run test:e2e        # browser smoke tests (first: npx playwright install chromium)
npm run lint
npm run typecheck
npm run build           # static site in dist/
```

- `src/sim/` is the simulation. It has no DOM dependency and is deterministic for a given seed, so it
  can run headless:

  ```ts
  const store = new Store({ selfCheckoutRatio: 0.75, guardians: 2 });
  store.advance(3600);
  console.log(store.getStats());
  ```

- `src/ui/` draws the isometric view on a canvas and runs the control panel.
- `src/data.ts` holds every assumption and default setting.

There are no runtime dependencies. Every push to `main` that passes CI is deployed to GitHub Pages.
