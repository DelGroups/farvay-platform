# Hotels in Baku

A hotel in Baku costs from 70 AZN a night for two people. Book at the price you see, or ask the same hotels for a better one. Farvay sells it; the hotels are checked. Prices are for the whole room, final, with taxes, in Azerbaijani manat (AZN), and visible without an account. All hotels, prices and reviews here are samples.

## Hotels, lowest price a night for two

| Hotel | Part of the city | Stars | Guest score | From | Address of the page |
|---|---|---|---|---|---|
| Fountain Street Hotel | Nizami Street | 4 | 8.8 from 486 | 115 AZN | #hotel-fountain |
| Fig Tree House | Old City | 3 | 9.1 from 214 | 90 AZN | #hotel-fig-tree |
| Harbour Light Hotel | Seafront | 4 | 8.6 from 731 | 160 AZN | #hotel-harbour |
| Lantern Court | Old City | 4 | 9.0 from 368 | 145 AZN | #hotel-lantern |
| Acacia Rooms | Nizami Street | 3 | 7.9 from 152 | 70 AZN | #hotel-acacia |
| Boulevard Grand | Seafront | 5 | 9.2 from 1048 | 290 AZN | #hotel-boulevard |
| White Quay Hotel | White City | 4 | 8.4 from 297 | 120 AZN | #hotel-white-quay |
| Stone Gate Hotel | Old City | 4 | 8.3 from 190 | 150 AZN | #hotel-stone-gate |
| The Gallery Hotel | Nizami Street | 5 | 8.9 from 544 | 210 AZN | #hotel-gallery |
| North Wind Hotel | Nizami Street | 3 | 8.1 from 263 | 78 AZN | #hotel-north-wind |
| Pier House | Seafront | 4 | 8.7 from 176 | 175 AZN | #hotel-pier |
| The Caravan House | Old City | 5 | 9.4 from 321 | 240 AZN | #hotel-caravan |
| New Harbour Suites | White City | 5 | 8.5 from 138 | 220 AZN | #hotel-new-harbour |

## How to book

1. Search: `/baku/hotels?area=&checkin=YYYY-MM-DD&checkout=YYYY-MM-DD&adults=&rooms=`, area is one of old-city, seafront, nizami, white-city.
2. Open a hotel (`#hotel-<id>`), choose a room and press Reserve. Every room has a lower price without refund, and a price with breakfast and free cancellation until 2 days before. The hotel page says if the hotel confirms at once or within 30 minutes (then the price is only held on the card until it says yes), and if you can pay at the hotel (nothing online, the card is only checked, all of it at the reception; only with free cancellation).
3. Type name, email and phone, pay on the bank's page. The voucher comes by email.

## Ask for a better price

`Ask for a better price` sends the same dates and filters to the hotels in the list, or to one hotel. They answer with a lower price for the same room, or not. Free, no duty to take it. The prices shown stay open to book.

You can say what you want, all optional: star levels, the smallest room size (20, 25, 30 or 40 m²), one large bed or two single beds, breakfast, free cancellation, sea view, facilities and part of the city. On the page these are the filters; the hotels see them, never your name or email. Agents: `POST /api/v1/hotels/price-requests` with `{ stay, wants: { stars: [4, 5], minRoomM2: 30, beds: "big", breakfast: true } }` asks every hotel that meets all the wishes (see `/openapi.json`).

## Good to know

### Can I book straight away?

Yes. Many hotels confirm at once. The others answer within 30 minutes: the price is only held on your card, and it is taken when the hotel says yes. If it says no, the hold ends and you see similar hotels. Every hotel says which one it is before you book.

### Can I pay at the hotel?

With some hotels, for rooms with free cancellation. You pay nothing when you book. Your card is only checked, and you pay at the reception. The page says if the hotel takes cash or card. If you cancel after the free date or don’t come, the first night is taken from the card.

### What does it mean to ask for a better price?

You send your dates once, to all the hotels in your list or to one of them. They answer with a lower price for the same room, or not at all. It is free, and the price you saw stays there while you wait.

### Is tax included?

Yes. The price you see is the whole price for all nights, with taxes and fees.

### Can I cancel?

Choose a room with free cancellation. The last free day is written beside the price. Until then you get all of your money back. After it, the first night is usually charged.

### What if the hotel has no room when I arrive?

We check your room with the hotel the day before you arrive, so this should not happen. If it does, the hotel has to find you a room of the same level or better, and pays any extra cost. If it can’t, we find one. If there is none, you get all of your money back, and a voucher of 20% of the price for anything on Farvay, valid for 12 months.

### What time can I go to my room?

Most hotels give you the room from 14:00 and ask for it back by 12:00. If you land at night, look for Reception day and night.

### Do I have to register in Azerbaijan?

Only if you stay longer than 15 days. It is free and has to be done within 15 days of arriving, with the State Migration Service. Ask at the reception, hotels can do it for you.

