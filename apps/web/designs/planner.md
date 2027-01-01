# Trip planner for Azerbaijan

Say how many days you have. Chista, our assistant, drafts a trip with real roads, nights and costs. Then you change what you like. Free, no account. Prices in Azerbaijani manat (AZN). “Fixed” is the price at the gate; “about” is a sample of the usual price until real offers arrive.

## Make a plan by its address

`#plan--<first day>--<adults>a<children>k--<stops>`, for example `#plan--2027-03-12--2a0k--baku2-gabala1-sheki1-baku1`. A stop is the town and the nights (0 = a few hours on the way). Up to 7 people. `#shared--…` opens the same plan read only.

Or by the form: `/trip-planner?day=YYYY-MM-DD&days=6&adults=2&see=all`, see is one of all (Everything), m (Mountains), o (Old towns), s (The sea and the south), b (Only Baku).

## Towns

| Town | Id | What it is | A comfortable room for two, one night | What to see |
|---|---|---|---|---|
| Baku | baku | The old walled city, the sea front and the Flame Towers | about 140 | Palace of the Shirvanshahs (fixed 24); Maiden Tower (fixed 19); Heydar Aliyev Center (fixed 15); Ateshgah fire temple (fixed 15); Mud volcanoes, Gobustan (fixed 15); Bay cruise (fixed 25); Carpet Museum (fixed 10); Highland Park and the Flame Towers (free); Yanardag, the burning hill (fixed 15); Boulevard and Little Venice (free) |
| Shamakhi | shamakhi | The first big mosque of the Caucasus, on the way to the mountains | about 120 | Friday Mosque (free); Diri Baba tomb in Maraza (about 4); Pirgulu observatory (about 10); Yeddi Gumbaz tombs (free); Wine tasting in Meysari (about 35) |
| Lahij | lahij | A stone village of coppersmiths in a mountain gorge | about 70 | Coppersmiths’ street (free); Lahij museum (about 3); Walk to the old fortress with a guide (about 25); Make a copper piece with a smith (about 20) |
| Gabala | gabala | Forest, cable cars and lakes under the high Caucasus | about 150 | Tufandag cable cars (about 20); Nohur lake (free); Seven Beauties waterfall (about 3); Old Gabala, the ruined city (about 3); Udi church in Nij (free); Gabaland park (about 15) |
| Sheki | sheki | The Khan’s painted palace and a caravanserai you can sleep in | about 90 | Khan’s Palace (fixed 15); Caravanserai courtyard (free); Old church of Kish (about 5); Halva and tea in the old town (about 8); Shekikhanovs’ House (about 5); Shebeke glass workshop (free) |
| Ganja | ganja | The second city, with the lake Goygol in the hills above it | about 90 | Goygol lake park (about 5); Nizami’s tomb (free); Javad Khan street (free); Bottle House (free); Shah Abbas Mosque and the old bath (free); Imamzadeh (free) |
| Quba | quba | Apple gardens, deep gorges and the road up to Khinalig | about 110 | Khinalig village by off-road car (about, for one car 120); Tengi gorge (free); Museum in the Red Town (about 5); Friday Mosque (free); Qechresh forest (free); Carpet weavers’ workshop (free) |
| Lankaran | lankaran | Tea gardens and the green Talysh hills by the Caspian | about 80 | Tea garden and a tasting (about 10); Hirkan forest park (about 5); Beach by the Caspian (free); Round tower and the lighthouse (free); Khan’s House (about 3); Istisu hot springs (about 10) |

## Days inside a town

Every stop opens day by day: `#days--<stop>.<day>--<the plan>`, for example `#days--1.2--2027-03-12--2a0k--baku3ma` is the second day of the first stop. Each day lists its places in order, with the clock time, the visit time, the price, and the minutes on foot or by car between them. A stay of N nights has N+1 days: the day you arrive, the full days, the morning you leave.

In the plan's address a stop is `<town><nights><hotel l|m|t|o><days>`. Days: `a` = Chista's own order; or the places of each day as digits, days split by a dot, for example `baku2m01.236.` (the digit is the place's number in the table below, from 0; `x` after a day = no driver that day).

Chista's order: places near each other on the same day, none on a day it is closed, an evening place last, the first day from 14:00, other days from 09:30, lunch about 12:30. A day with places out of walking reach counts a driver for the day (a usual price until drivers answer) unless the person chooses their own way.

### Baku, counted from Fountains Square

| No | Place | Visit | Price, AZN an adult | Open | Closed |
|---|---|---|---|---|---|
| 0 | Palace of the Shirvanshahs | 1 h 30 | fixed 24 | 10:00 to 19:00 | never |
| 1 | Maiden Tower | 0 h 45 | fixed 19 | 10:00 to 19:00 | never |
| 2 | Heydar Aliyev Center | 2 h 30 | fixed 15 | 11:00 to 19:00 | Monday |
| 3 | Ateshgah fire temple | 1 h 00 | fixed 15 | 10:00 to 18:00 | never |
| 4 | Mud volcanoes, Gobustan | 1 h 30 | fixed 15 | 10:00 to 19:00 | never |
| 5 | Bay cruise | 1 h 00 | fixed 25 | 16:30 to 21:30 | never |
| 6 | Carpet Museum | 1 h 15 | fixed 10 | 10:00 to 18:00 | Monday |
| 7 | Highland Park and the Flame Towers | 0 h 30 | free | always | never |
| 8 | Yanardag, the burning hill | 1 h 00 | fixed 15 | 10:00 to 19:00 | never |
| 9 | Boulevard and Little Venice | 0 h 45 | free | always | never |

### Shamakhi, counted from the centre

| No | Place | Visit | Price, AZN an adult | Open | Closed |
|---|---|---|---|---|---|
| 0 | Friday Mosque | 0 h 30 | free | always | never |
| 1 | Diri Baba tomb in Maraza | 0 h 40 | about 4 | 09:00 to 18:00 | never |
| 2 | Pirgulu observatory | 1 h 15 | about 10 | 10:00 to 17:00 | Monday |
| 3 | Yeddi Gumbaz tombs | 0 h 30 | free | always | never |
| 4 | Wine tasting in Meysari | 1 h 30 | about 35 | 11:00 to 18:00 | never |

### Lahij, counted from the village square

| No | Place | Visit | Price, AZN an adult | Open | Closed |
|---|---|---|---|---|---|
| 0 | Coppersmiths’ street | 1 h 00 | free | always | never |
| 1 | Lahij museum | 0 h 30 | about 3 | 10:00 to 17:00 | Monday |
| 2 | Walk to the old fortress with a guide | 3 h 00 | about 25 | always | never |
| 3 | Make a copper piece with a smith | 1 h 00 | about 20 | 10:00 to 17:00 | never |

### Gabala, counted from the centre

| No | Place | Visit | Price, AZN an adult | Open | Closed |
|---|---|---|---|---|---|
| 0 | Tufandag cable cars | 2 h 30 | about 20 | 10:00 to 18:00 | never |
| 1 | Nohur lake | 1 h 00 | free | always | never |
| 2 | Seven Beauties waterfall | 1 h 00 | about 3 | 09:00 to 19:00 | never |
| 3 | Old Gabala, the ruined city | 1 h 00 | about 3 | 10:00 to 17:00 | Monday |
| 4 | Udi church in Nij | 0 h 30 | free | 10:00 to 17:00 | never |
| 5 | Gabaland park | 2 h 00 | about 15 | 11:00 to 20:00 | never |

### Sheki, counted from the old town

| No | Place | Visit | Price, AZN an adult | Open | Closed |
|---|---|---|---|---|---|
| 0 | Khan’s Palace | 0 h 45 | fixed 15 | 09:00 to 18:00 | never |
| 1 | Caravanserai courtyard | 0 h 30 | free | always | never |
| 2 | Old church of Kish | 0 h 45 | about 5 | 09:00 to 18:00 | never |
| 3 | Halva and tea in the old town | 0 h 45 | about 8 | always | never |
| 4 | Shekikhanovs’ House | 0 h 30 | about 5 | 09:00 to 18:00 | never |
| 5 | Shebeke glass workshop | 0 h 30 | free | 09:00 to 18:00 | never |

### Ganja, counted from the centre

| No | Place | Visit | Price, AZN an adult | Open | Closed |
|---|---|---|---|---|---|
| 0 | Goygol lake park | 2 h 30 | about 5 | 09:00 to 19:00 | never |
| 1 | Nizami’s tomb | 0 h 30 | free | always | never |
| 2 | Javad Khan street | 0 h 45 | free | always | never |
| 3 | Bottle House | 0 h 15 | free | always | never |
| 4 | Shah Abbas Mosque and the old bath | 0 h 30 | free | always | never |
| 5 | Imamzadeh | 0 h 40 | free | always | never |

### Quba, counted from the centre

| No | Place | Visit | Price, AZN an adult | Open | Closed |
|---|---|---|---|---|---|
| 0 | Khinalig village by off-road car | 7 h 00 | about, for one car 120 | always | never |
| 1 | Tengi gorge | 1 h 30 | free | always | never |
| 2 | Museum in the Red Town | 1 h 00 | about 5 | 10:00 to 18:00 | Saturday |
| 3 | Friday Mosque | 0 h 20 | free | always | never |
| 4 | Qechresh forest | 1 h 30 | free | always | never |
| 5 | Carpet weavers’ workshop | 0 h 30 | free | 10:00 to 17:00 | never |

### Lankaran, counted from the centre

| No | Place | Visit | Price, AZN an adult | Open | Closed |
|---|---|---|---|---|---|
| 0 | Tea garden and a tasting | 1 h 30 | about 10 | 10:00 to 17:00 | never |
| 1 | Hirkan forest park | 2 h 00 | about 5 | always | never |
| 2 | Beach by the Caspian | 1 h 30 | free | always | never |
| 3 | Round tower and the lighthouse | 0 h 30 | free | always | never |
| 4 | Khan’s House | 0 h 30 | about 3 | 10:00 to 17:00 | Monday |
| 5 | Istisu hot springs | 2 h 00 | about 10 | 09:00 to 20:00 | never |

Outside Baku the hours, visit times and prices are samples. Ways and minutes are real roads and paths from OpenStreetMap.

## Roads

| From | To | Km | Time by car |
|---|---|---|---|
| Baku | Shamakhi | 121 | 1 h 45 min |
| Baku | Lahij | 172 | 2 h 50 min |
| Baku | Gabala | 211 | 3 h 5 min |
| Baku | Sheki | 291 | 4 h 10 min |
| Baku | Ganja | 349 | 4 h 50 min |
| Baku | Quba | 169 | 2 h 30 min |
| Baku | Lankaran | 243 | 3 h 20 min |
| Shamakhi | Lahij | 51 | 1 h 5 min |
| Shamakhi | Gabala | 90 | 1 h 25 min |
| Shamakhi | Sheki | 170 | 2 h 30 min |
| Shamakhi | Ganja | 228 | 3 h 10 min |
| Shamakhi | Quba | 249 | 3 h 30 min |
| Shamakhi | Lankaran | 261 | 4 h 10 min |
| Lahij | Gabala | 73 | 1 h 20 min |
| Lahij | Sheki | 153 | 2 h 25 min |
| Lahij | Ganja | 217 | 3 h 25 min |
| Lahij | Quba | 300 | 4 h 35 min |
| Lahij | Lankaran | 312 | 5 h 15 min |
| Gabala | Sheki | 86 | 1 h 10 min |
| Gabala | Ganja | 163 | 2 h 30 min |
| Gabala | Quba | 338 | 4 h 55 min |
| Gabala | Lankaran | 353 | 5 h 20 min |
| Sheki | Ganja | 149 | 2 h 5 min |
| Sheki | Quba | 419 | 6 h 0 min |
| Sheki | Lankaran | 406 | 5 h 40 min |
| Ganja | Quba | 476 | 6 h 40 min |
| Ganja | Lankaran | 403 | 5 h 45 min |
| Quba | Lankaran | 393 | 5 h 25 min |
| Baku airport | Baku | 24 | 0 h 30 min |
| Baku airport | Shamakhi | 140 | 2 h 5 min |
| Baku airport | Lahij | 191 | 3 h 10 min |
| Baku airport | Gabala | 230 | 3 h 25 min |
| Baku airport | Sheki | 310 | 4 h 30 min |
| Baku airport | Ganja | 368 | 5 h 10 min |
| Baku airport | Quba | 188 | 2 h 55 min |
| Baku airport | Lankaran | 266 | 3 h 45 min |

## Ask for offers

Open the plan, press “Get offers for all”. Needed: number and size of the bags (or none), the car class, rooms, name, email. Nothing is paid there.

## Choose the offers

After that the plan page is where offers are chosen. Every ride, every stay and every day with a driver is one part. Addresses:

| Address | What it opens |
|---|---|
| `#choose--r0` | Offers for a ride; the number is the stop it leads to, from 0. The last number is the way home |
| `#choose--h0` | Hotel offers for the stop with that number |
| `#choose--d0.1` | Offers for a driver in town: the stop, a dot, the day of the stay, from 0 |
| `#choose--way` | One company for the whole way, beside the separate rides |
| `#review` | Everything chosen, what is paid now and what is paid at the hotels |

Either one company drives the whole way for one price, or each ride has its own company. Parts can be paid for while others are still open. Each part keeps its own free cancellation: a ride until 24 hours before it, a hotel until its own date. A cancelled ride of the whole way gives back its share of the price.

## Good to know

### Do I need an account?

No. The plan stays in this browser, and its link opens it anywhere. An account keeps it in My trips.

### Are the prices real?

Tickets marked “fixed” are the price at the gate. Cars and hotels show the usual price until drivers and hotels send you their own offers. Then the real price takes its place.

### What happens when I ask for offers?

You check everything on one page, with your bags. We send one request to drivers and one to hotels in each town. You choose in the plan itself, and you pay only for what you choose.

### Can one company drive the whole trip?

Yes. Companies can price one ride, or the whole way at once with the same driver. You see both prices side by side and take the one you like.

### Can I plan the days inside a town?

Yes. Open a town in your plan. Chista puts its sights into days, near ones together, with the time on foot or by car between them. You move, add or drop what you like. Staying only in Baku works the same way.

### Can I add a train or a flight?

Yes. Choose train or flight between two stops and type what it costs. We don’t sell them, but the plan counts them.

### Can other people change my plan?

No. Whoever opens your link sees the plan and can make a copy. Your name, email and bookings are never in the link.

