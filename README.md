# Checkout Simulator

[![Tests](https://img.shields.io/endpoint?url=https%3A%2F%2Fmilesburton.com%2Fcheckout-simulator%2Fbadges%2Ftests.json)](#development)
[![Coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fmilesburton.com%2Fcheckout-simulator%2Fbadges%2Fcoverage.json)](#development)

A browser simulation that shows how self-service checkouts affect a supermarket's revenue and
customer satisfaction.

**Live:** [milesburton.com/checkout-simulator](https://milesburton.com/checkout-simulator/)

![The whole store mid-run: settings on the left, the isometric store, car park and road on the right](docs/screenshots/overview.png)

Choose a mix of manned and self-service checkouts, staffing levels (including up to two traffic
marshals in the car park), opening hours, season and events, then watch a whole trading day: from
an empty store with a line at the door, through the lunchtime and after-work rushes, to closing
time. The panel tracks revenue, labour, shrinkage, net profit, customer mood and how many
customers would not come back.

> **Vibe coded.** This project was built almost entirely by an AI coding assistant (Claude Code)
> working from plain-English direction. Tests and CI check it, but no person wrote most of the code
> line by line.

## What it models

- **The trading day:** each run starts ten minutes before opening, with the store empty and early
  shoppers lining up outside. Footfall rises and falls through the day, with lunchtime and
  after-work peaks. At closing time the doors shut, shoppers still in the aisles head for the tills,
  and the run ends when the last one has left.
- **Checkouts:** 16 positions in any mix of manned lanes and self-checkouts, with age checks,
  bagging errors, missed scans, staff assistance and an optional receipt barrier.
- **Customers:** different shopping missions, basket sizes, patience and pace. About one in nine uses
  a wheelchair, mobility scooter or pushchair, and many of them cannot use a self-checkout unaided.
- **Queue decisions:** customers judge a queue by what they can see, as real shoppers do. Quick-trip
  shoppers turn round at the door if the queues look long, others walk away rather than join, and
  people in a queue that has stalled give up or move to a quicker one. The more they have picked up,
  the longer they will wait, but not for ever: patience is set so that most give up after about six
  minutes, in line with UK surveys of how long shoppers will queue, and almost nobody waits ten.
- **Abandoned shopping:** anybody who walks out leaves their basket or trolley behind. Staff stop what
  they are doing to gather these go-backs, put the shopping back on the shelves and throw away chilled
  and frozen food.
- **Satisfaction and return business:** every customer has a mood from 0 to 100 that falls as they
  wait and rises when served well. Customers who leave unhappy, or walk out, are counted as lost, along
  with a year of their spending.
- **App orders:** delivery-app orders come in before their courier sets off. Pickers walk the store
  with a tote and take the items off the shelves, leaving off anything sold out. The desk packs and
  bags them, and checks each courier's code before handing the bag over, so every collection is
  recorded. With no order staff, guardians hand over orders instead. The desk has its own banner on
  the wall, like the other departments.
- **Medical emergencies:** now and then a customer or a member of staff is taken ill. The nearest
  free guardian gives first aid while an ambulance comes, and two paramedics treat the patient and
  take them out on a stretcher. A customer's shopping becomes a go-back, but they do not count as a
  walk-out. A cashier or guardian taken ill is off for the rest of the day, and a cashier's lane stays
  closed. The rate and the response times are illustrative.
- **Operations:** shelf stock, shelf fillers, deliveries, staff breaks, theft and security. Shelf
  fillers are the same in every setup; cashiers also fill shelves in quiet spells.
- **Getting there:** a shared road with through traffic, buses and taxis, and a car park with one way
  in. Drivers who find no space can wait just inside the entrance, off the road; once there is no room
  even for that, a 'Car park full' sign at the turning is lit and arriving drivers drive on past. They
  are lost customers, counted apart from those who gave up after waiting. Unattended, a few drivers
  ignore the sign and wait at the turning, so traffic has to pull round them, and drivers who are not
  directed crawl along the lanes looking for a space when few are left. Traffic marshals (0 to 2,
  paid at the shop-floor rate) hold the turning so nobody waits on the road, send taxis round the block
  rather than into a backed-up way in, tell drivers where the spaces are and, with a second marshal in
  the lanes, wave the next driver to a space as soon as it comes free. The panel shows the queue on the
  road now and at its longest, and the time from the turning to a space.
- **Petrol station:** drivers queue on the forecourt beside the kiosk, never on the road. Before the
  queue would reach the road, staff put cones across the way in with a 'Forecourt full' board, and
  drivers carry on past; they are counted apart from those who gave up or found the tanks dry.
- **Conditions:** weather, Christmas trading, panic buying (with suppliers rationing toilet roll) and
  a fuel crisis, with optional purchase limits.
- **Incidents:** five kinds of disruption, each testing self-checkouts in a different way. Choose
  one as the event, with a start time (or one picked from the seed) and how long it lasts, or set the
  chance of an incident on any given day. Random incidents are weighted to how often they happen:
  self-checkout faults most, then freezer failures and card outages, and power cuts and cyber attacks
  rarely. The chance is 0 by default, and with no incident nothing changes.
  - _Self-checkout fault:_ one to three self-checkouts break down until an engineer fixes them.
  - _Card payments down:_ only cash is taken. Most self-checkouts cannot take cash, so they stop
    (a quarter do, by default); tills keep going but take longer to pay at. Customers without cash
    leave their shopping. In July 2024 the CrowdStrike outage disrupted card payments at UK
    supermarkets in this way.
  - _Cyber attack:_ ordering and stock systems are down, so no lorries are sent and shelves empty
    as the day goes on, app orders stop, and contactless is switched off. Co-op and Marks & Spencer
    both suffered attacks like this in spring 2025.
  - _Power cut:_ tills, self-checkouts and lights fail. The store shuts its doors, everybody still
    shopping leaves their basket behind, and if the power is off for long enough the frozen food
    warms and is thrown away.
  - _Freezer failure:_ the frozen food on the shop floor is thrown away and the aisle taped off
    until it is fixed, so frozen sales are lost.

## Screenshots

![Shoppers lining up along the shop front before the doors open](docs/screenshots/opening.png)

![The collection desk under its Order collection banner, with staff behind the counter and bagged app orders waiting](docs/screenshots/collection-banner.png)

| Self-checkouts                                                                                                    | Customer mood                                                                                            |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| ![Self-checkouts with a guardian and a customer waiting at a locked machine](docs/screenshots/self-checkouts.png) | ![Mood faces over customers queuing, one of them angry](docs/screenshots/mood.png)                       |
| **Petrol crisis**                                                                                                 | **Mobility**                                                                                             |
| ![The petrol station during a fuel crisis, with a tanker unloading](docs/screenshots/petrol-crisis.png)           | ![Wheelchair, pushchair and mobility scooter users](docs/screenshots/mobility.png)                       |
| **Taken ill**                                                                                                     | **The ambulance**                                                                                        |
| ![Two paramedics treating a guardian who collapsed near the self-checkouts](docs/screenshots/paramedics.png)      | ![Paramedics with a stretcher beside the ambulance outside the entrance](docs/screenshots/ambulance.png) |
| **Car park full**                                                                                                 | **Forecourt full**                                                                                       |
| ![The 'Car park full' sign lit, with traffic marshals waving cars on](docs/screenshots/traffic-marshal.png)       | ![Cones across the forecourt entrance while drivers carry on past](docs/screenshots/forecourt-full.png)  |

| Power cut                                                                                                 | Card payments down                                                                                 |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| ![The store in darkness during a power cut, with the doors shut](docs/screenshots/incident-power-cut.png) | ![Self-checkouts out of use while only cash is taken](docs/screenshots/incident-card-payments.png) |

![The frozen aisle taped off after a freezer failure](docs/screenshots/incident-freezer-failure.png)

## Example results

Averages of 6 full trading days, 07:00 to 22:00, with up to 10 customers a minute at the busiest
times:

| Checkouts                      | Average queue | Net profit | Left without buying | Sales lost to walk-outs | Would not come back |
| ------------------------------ | ------------- | ---------- | ------------------- | ----------------------- | ------------------- |
| All manned                     | 9 s           | £6,931     | 20                  | £204                    | 0.2%                |
| Half self-service, 3 guardians | 22 s          | £7,660     | 21                  | £303                    | 1.4%                |
| Half self-service, 1 guardian  | 27 s          | £7,513     | 86                  | £997                    | 2.9%                |
| All self-service, 3 guardians  | 73 s          | −£2,433    | 1,280               | £19,607                 | 20.4%               |

Half self-service does as well as manned tills, as long as guardians are not also run off their feet
with other jobs. Without manned tills, the busy hours undo it: customers walk out rather than wait,
and the fixed costs of running the store — other staff, rent, rates, energy and distribution —
turn the day into a loss. The customers who will not come back after one day of all-self-service
trading would have spent about £1.5 million over the next year.

Wages, cost prices, margins, error rates, behaviour and how often customers return are illustrative
assumptions, not retailer data. They are all in [`src/config/`](src/config), grouped by subject;
replace them with your own figures before drawing conclusions.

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

  `Store` coordinates; each department (shelves, back of house, order desk, security, staffing and so
  on) is its own class in `src/sim/store/`, and everything outside the doors is in `CarPark` and
  `src/sim/carPark/`.

- `src/ui/` draws the isometric view on a canvas and runs the control panel.
- `src/config/` holds every assumption and default setting, by subject; `src/data.ts` re-exports them.
- No file may exceed 500 lines of code (blank lines and comments not counted). ESLint enforces this,
  so a file that grows past it must be split by responsibility.

There are no runtime dependencies. Every push to `main` that passes CI is deployed to GitHub Pages.
