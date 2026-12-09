# Checkout Simulator

Understanding the dynamics of supermarket customer flow.

**This project is a joke.** It is a supermarket simulation taken much too seriously. Please do not run a
supermarket with it.

A browser simulation of a supermarket, from the road outside to the stockroom. Shoppers arrive, park,
fill a basket, queue and pay on an isometric tile map drawn entirely in code. Change the mix of
checkouts, the staffing, the weather, the season or the mood of the public, and the panel shows what
happens to queues, labour, losses and profit.

## What it simulates

**Customers and checkouts**

- **Customers** come in four profiles (Lunch, Regular, Bulk, Alcohol) with different baskets,
  patience, walking speed and willingness to use a self-checkout. They walk out if they queue for
  too long.
- **Pace** changes during a visit. Lunch shoppers rush, everybody hurries at Christmas, a full
  trolley slows its owner down, running out of patience speeds people up, and crowds slow everyone.
- **Manned lanes** scan quickly, check ID on the spot and cost a cashier's wage.
- **Self-checkouts** are cheap but slower. They lock on bagging errors, on forgotten scans that the
  machine notices, and on alcohol. Forgotten scans that nobody notices become shrinkage.
- **Thought bubbles** show why somebody is stuck at a locked machine and for how long. They turn red
  after 30 seconds, and from 1.6× zoom they spell the thought out.
- **Guardians** unlock self-checkouts and hand over app orders. In between they clean machines, tidy
  and help shoppers. With none on shift, a manager turns up after about two minutes.
- **The receipt barrier** makes self-checkout customers scan a receipt to get out. It can be
  switched off.
- **Food to go** puts lunch items in one area by the door. Switch it off and the same lunch shoppers
  have to collect the same baskets from around the store.

**Stock and staff**

- Shelves open part-full and empty as people buy. Cashiers leave their tills to restock them, which
  closes lanes and blocks aisles. With no manned lanes, guardians do it.
- The stockroom and freezer are finite. Lorries refill them, and a warehouse team unloads pallets,
  makes up cages, cleans and mops up spills.
- Cashiers take breaks in the staff restaurant.

**Disruption**

- **Thieves** pocket things or run for the door with a trolley. Security tries to head them off.
- **The police** are called whenever security catches a thief, and to some suspected thefts at
  self-checkouts. The guard is tied up until they finish, so other thieves have an easier time.
- **Alarm** spreads when officers stop somebody at a checkout. Some shoppers nearby walk out and others
  cut their shopping short. The panel shows the sales lost.
- **Suspected theft** at a self-checkout takes a guardian and security away from everything else,
  and the suspect may have done nothing wrong.
- **Tempers** fray with waiting, empty shelves and wrong accusations. Rows hold up a lane, and staff
  sometimes have to walk away for a while.
- **Couriers** collect delivery-app orders and need a guardian's help to do it.

**Wheelchairs, scooters and pushchairs**

About one shopper in nine uses a wheelchair, is pushed in one by a carer, rides a mobility scooter or
pushes a pushchair. They move more slowly, and most prefer a manned till. Self-checkouts are built for
somebody standing with both hands free, so when the tills are busy and they try one, many cannot reach
the scanner or fit the buggy in. They either give up and queue for a till, or wait for a guardian to
scan for them. With no till open, waiting is the only choice. How they get about is decided apart from
everything else, so it changes nobody else's shopping.

**Mood**

Everybody arrives in their own mood, from 0 (furious) to 100, shown as a face over their head. It falls
as irritation builds towards the point at which they snap, and lifts when staff help them or a till is
free straight away. The panel shows the average mood in the store now and on the way out. Anybody who
leaves below 25, loses their temper or is wrongly accused of theft is counted as not coming back.

**Weather and season**

The weather changes during a run, one spell fading into the next, unless you switch that off. The panel
says what is coming. Rain, snow, cold and heat change how many people come, what they buy and how they
travel. Christmas brings more people, fuller baskets, more thieves and more self-checkout errors. The
page opens in Christmas mode in December.

**Panic buying**

The Covid-19 style event brings more people with fuller baskets and shorter tempers. Many grab toilet
roll they do not need, and the emptier the shelf, the more of them join in. An optional limit of two
per customer rations it.

**Petrol station**

A petrol station stands on the road before the turning into the car park, with eight pumps, a kiosk
and a tanker that comes when the tanks run low. Drivers queue for it on the public road, so its queue
holds up shoppers and buses too, and anybody stuck behind it pulls out and passes once they have waited
a while. Most drivers pay at the kiosk, and its one cashier is usually what limits how many get served.
The fuel margin, less the cashier's pay, counts towards net profit.

The 2021 petrol crisis event brings several times as many drivers, and the longer the queue, the more
join it. The tanks start low and tankers are slow to come, so the station can run dry and send
everybody away. An optional £30 limit per driver, like the toilet roll limit, keeps it open for longer.

**Outside**

Cars, taxis, buses, couriers, lorries, police and pedestrians share one road and can hold each other
up. Nobody is in the store until they reach the door. Drivers queue for a space when the car park is
full, get crosser as they wait, and go home if it takes too long. Lorries can be late too.

People get on and off buses one at a time, and into and out of taxis, which wait for them while the
traffic waits behind. A bus that has stood too long leaves the rest of the queue for the next one. More
people ride home when it is wet.

There are always 16 checkout positions. The self-checkout ratio sets how many are self-service.
Manned lanes have a queue each. Self-checkouts stand in two facing rows and share a single queue.

The same seed plans the same customers with the same baskets, so after changing a setting and pressing
Reset, you are comparing like with like. Traffic then decides when they get in, and whether they do,
so results from one seed are noisy. Average several before drawing conclusions. (Changing customers
per minute changes the planned arrival times.)

### How the money works

`net profit = revenue × gross margin − labour − equipment − shrinkage − delivery commission`

- Labour covers cashiers, guardians, security and the warehouse team for the whole run, including idle
  time. Each role has its own rate: shop-floor work is paid least and the warehouse most. Time that
  till staff or guardians spend filling shelves is paid at the shop-floor rate. The per-customer
  `laborCost` and `guardianCost` cover only time spent on that customer, so they add up to less.
- Shrinkage is the cost price of goods that left unpaid, including what escaped thieves took. Stock is
  recovered from thieves who are caught.
- Delivery commission is what the apps keep of their orders.
- Rent, energy, installation and the cost of wasted food are not included.

**Everything in `src/data.ts` is an illustrative assumption, not retailer data:** wages, margin, error
rates, theft, tempers, weather and Christmas effects, and police response times (4 to 10 minutes,
which is optimistic).
Replace them with your own before drawing conclusions.

## Prerequisites

Node 22.12 or later (22, 24 or 26+). Vitest 5 does not support Node 20.

## Installation and development

```sh
npm ci
npm run dev
```

Scroll to zoom, drag to pan, click the mini-map to jump, and hover over people or checkouts for
details. Store settings apply when you press Reset. Speed, zoom and sound apply straight away.

A tile is about a metre and 1× is real time. Use the 5×, 20× and 60× buttons or the slider (up to
120×) to speed up. The first eight minutes are simulated before the page opens, so that the store is
not empty.

## Running tests

```sh
npm test
npm run test:coverage   # fails below 80% on src/sim
npm run test:e2e        # browser smoke test (first: npx playwright install chromium)
npm run lint
npm run typecheck
```

## Building for production

```sh
npm run build
npm run preview
```

The static site is written to `dist/`. Asset paths are relative, so it works from any sub-path.

## Deployment

Live at [milesburton.com/checkout-simulator](https://milesburton.com/checkout-simulator/). Every push to
`main` that passes the checks is deployed to GitHub Pages. The repository is private, but the site is
public.

## Configuration

Everything is in `src/data.ts`:

| Constant                           | Controls                                                 |
| ---------------------------------- | -------------------------------------------------------- |
| `DEFAULT_CONFIG`                   | Every setting on the panel, and the seed                 |
| `DEFAULT_SPEED`, `WARM_UP_SECONDS` | Starting speed, and time simulated before the page opens |
| `ECONOMICS`                        | Margin, wages, equipment cost and delivery commission    |
| `TIMING`, `ERRORS`, `GATE`         | Help and payment times, error rates, receipt barrier     |
| `PROFILES`, `PACE`                 | Customer mix, baskets, patience and walking speed        |
| `STOCK`, `STAFF`, `WAREHOUSE`      | Shelves, breaks, stockroom, freezer, lorries and spills  |
| `THEFT`, `POLICE`, `ANGER`         | Thieves, security, police response and tempers           |
| `DELIVERY`, `OUTSIDE`              | App orders, traffic and how people travel                |
| `WEATHERS`, `SEASONS`, `EVENTS`    | What weather, Christmas and panic buying change          |
| `FORECAST`                         | How long spells of weather last, and what can follow     |
| `PANIC`, `ALARM`                   | Hoarding and rationing, and how police unsettle shoppers |
| `DISRUPTION`                       | How much incidents slow down people nearby               |
| `MOBILITY`, `MOOD`                 | Wheelchairs, scooters and pushchairs, and customer mood  |
| `FUEL`, `FUEL_CRISIS`              | The petrol station, its tankers, and the petrol crisis   |

## Extending

- **Items:** add a line to `CATALOG` in `src/data.ts`. Anything in the Alcohol category needs an age
  check.
- **Tiles:** add a `TileType` in `src/sim/types.ts`, then its colour and, if people can walk on it,
  its `WALKABLE` entry in `src/tileMap.ts`. Place it in `TileMap.createStore` and draw it in
  `src/ui/storeArt.ts`, using the solid shapes in `src/ui/iso.ts`.
- **Layout:** aisles, wall cabinets and produce tables are listed in `LAYOUT` in `src/tileMap.ts`.
- **Thoughts:** the wording is in `src/sim/thoughts.ts` and the icons are in `src/ui/peopleArt.ts`.
- **Customer behaviour:** add a `CustomerProfile` and its `PROFILES` entry, plus a colour in
  `src/ui/Renderer.ts`. New states go in `Customer.update`.
- **Checkout types:** extend `Checkout` in `src/sim/Checkout.ts` and create it in `Store.reset`.

The simulation in `src/sim/` never touches the DOM, so it can run headless:

```ts
const store = new Store({ selfCheckoutRatio: 0.75, guardians: 2 });
store.advance(3600);
console.log(store.getStats());
```

## Libraries

Vite bundles, Vitest tests, ESLint and Prettier keep the code tidy. There are no runtime
dependencies: the fixtures and surroundings are painted once and cached, so Canvas 2D
handles the moving parts comfortably, and the A\* search needs per-tile
costs that the `pathfinding` package does not offer.
