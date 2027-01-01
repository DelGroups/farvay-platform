import type { CityContent } from './types';

/**
 * Baku's content for the shared city page (ADR 0053 step 5). Words, prices and pictures only: the page itself is the
 * template in lib/city-page/template.ts. Prices and opening times are samples, as on the approved design.
 */
export const baku: CityContent = {
  country: 'Azerbaijan',
  currencyName: 'Azerbaijani manat',
  lead: 'A private transfer from Baku airport to the city centre costs from 28 AZN and takes about 30 minutes.',
  geo: { lat: 40.3777, lng: 49.892 },
  sun: { lat: '40.37', lng: '49.87' },
  rates: '{USD:.588,EUR:.5,GBP:.44,TRY:25,RUB:47,AED:2.16}',
  // The moving scene: the approved design's own layers, pins and roads (designs/baku.html).
  scene: null,
  panel: {
    from: 'Heydar Aliyev Airport',
    to: 'Fairmont Baku',
    pickup: '2027-01-02T18:10',
    area: 'Baku, near the sea',
    checkIn: '2027-01-02',
    guests: '2 people, 1 room',
    ticket: { id: 'bay-cruise', when: 'Tonight', what: 'Evening bay cruise, 60 min', leaves: '19:30, city pier' },
  },
  roads: [
  {
    "fromId": "gyd",
    "fromName": "Baku airport (GYD)",
    "fromLabel": "From Baku airport (GYD)",
    "toId": "city-centre",
    "to": "City centre",
    "km": 23,
    "time": "30 min",
    "sedan": 28,
    "van": 45
  },
  {
    "fromId": "gyd",
    "fromName": "Baku airport (GYD)",
    "fromLabel": "From Baku airport (GYD)",
    "toId": "sea-breeze",
    "to": "Sea Breeze resort",
    "km": 34,
    "time": "40 min",
    "sedan": 38,
    "van": 58
  },
  {
    "fromId": "city-centre",
    "fromName": "City centre",
    "fromLabel": "From city centre",
    "toId": "gobustan",
    "to": "Gobustan and the mud volcanoes",
    "km": 62,
    "time": "1 h 10 min",
    "sedan": 62,
    "van": 95
  },
  {
    "fromId": "city-centre",
    "fromName": "City centre",
    "fromLabel": "From city centre",
    "toId": "gabala",
    "to": "Gabala, in the mountains",
    "km": 210,
    "time": "3 h 15 min",
    "sedan": 190,
    "van": 270
  },
  {
    "fromId": "city-centre",
    "fromName": "City centre",
    "fromLabel": "From city centre",
    "toId": "shahdag",
    "to": "Shahdag ski resort",
    "km": 212,
    "time": "3 h 45 min",
    "sedan": 200,
    "van": 285
  }
],
  places: [
  {
    "id": "maiden-tower",
    "img": "/assets/baku/p/maiden-tower",
    "alt": "The round stone Maiden Tower with trees and visitors at its foot",
    "svg": "<svg viewBox=\"0 0 1200 800\" aria-hidden=\"true\" class=\"\"><path class=\"u\" pathLength=\"1\" d=\"M486 40H514M500 40V706M486 706H514\"/><path pathLength=\"1\" d=\"M486 40H514M500 40V706M486 706H514\"/></svg>",
    "caption": {
      "cls": "r",
      "style": "left:40%;top:22%",
      "text": "29.5 m high"
    },
    "name": "Maiden Tower",
    "about": "Climb eight floors for a view over the Old City and the bay.",
    "hours": "Open daily, 10:00 to 19:00",
    "price": 19
  },
  {
    "id": "shirvanshahs-palace",
    "img": "/assets/baku/p/shirvanshahs-palace",
    "alt": "Domes and the minaret of the palace under a blue sky",
    "svg": "<svg viewBox=\"0 0 1200 800\" aria-hidden=\"true\" class=\"\"><path class=\"u\" pathLength=\"1\" d=\"M826 74H854M840 74V520M826 520H854\"/><path pathLength=\"1\" d=\"M826 74H854M840 74V520M826 520H854\"/></svg>",
    "caption": {
      "cls": "l",
      "style": "left:71.5%;top:26%",
      "text": "Minaret, 22 m high"
    },
    "name": "Palace of the Shirvanshahs",
    "about": "A royal home of the 15th century: courtyards, domes and a tomb with carved stone lace.",
    "hours": "Open daily, 10:00 to 19:00",
    "price": 24
  },
  {
    "id": "aliyev-center",
    "img": "/assets/baku/p/aliyev-center",
    "alt": "The white curved Heydar Aliyev Center on a green hill",
    "svg": "<svg viewBox=\"0 0 1200 800\" aria-hidden=\"true\" class=\"bold\"><path class=\"u\" pathLength=\"1\" d=\"M154 560C154 547 149 502 154 480C159 458 171 437 185 425C199 413 218 408 240 406C262 404 286 409 320 410C354 411 408 414 443 412C478 410 500 406 529 396C558 386 588 369 615 351C642 333 664 308 689 289C714 270 737 247 763 234C789 221 820 208 843 209C866 210 885 222 898 240C911 258 916 286 923 320C930 354 936 407 938 443C940 479 936 520 935 535\"/><path pathLength=\"1\" d=\"M154 560C154 547 149 502 154 480C159 458 171 437 185 425C199 413 218 408 240 406C262 404 286 409 320 410C354 411 408 414 443 412C478 410 500 406 529 396C558 386 588 369 615 351C642 333 664 308 689 289C714 270 737 247 763 234C789 221 820 208 843 209C866 210 885 222 898 240C911 258 916 286 923 320C930 354 936 407 938 443C940 479 936 520 935 535\"/></svg>",
    "caption": {
      "cls": "r",
      "style": "left:50%;top:20%",
      "text": "One line, ground to roof and back"
    },
    "name": "Heydar Aliyev Center",
    "about": "Zaha Hadid’s building without a straight edge, with exhibitions inside.",
    "hours": "Open Tuesday to Sunday, from 11:00",
    "price": 15
  },
  {
    "id": "bay-cruise",
    "img": "/assets/baku/p/bay-cruise",
    "alt": "Baku bay from above, with the promenade, the pier and yachts",
    "svg": "<svg viewBox=\"0 0 1200 800\" aria-hidden=\"true\" class=\"way\"><path class=\"u\" pathLength=\"1\" d=\"M905 487C888 482 838 468 800 458C762 448 723 434 680 430C637 426 580 440 540 436C500 432 443 418 440 405C437 392 477 370 520 360C563 350 637 346 700 342C763 338 842 335 900 336C958 337 1015 340 1050 350C1085 360 1110 380 1110 395C1110 410 1075 428 1050 440C1025 452 975 465 960 470\"/><path pathLength=\"1\" d=\"M905 487C888 482 838 468 800 458C762 448 723 434 680 430C637 426 580 440 540 436C500 432 443 418 440 405C437 392 477 370 520 360C563 350 637 346 700 342C763 338 842 335 900 336C958 337 1015 340 1050 350C1085 360 1110 380 1110 395C1110 410 1075 428 1050 440C1025 452 975 465 960 470\"/></svg>",
    "caption": {
      "cls": "c",
      "style": "left:64%;top:61%",
      "text": "60 min on the water"
    },
    "name": "Evening bay cruise",
    "about": "One hour on the water as the lights come on.",
    "hours": "Every evening at 16:30, 18:00 and 19:30",
    "price": 25,
    "product": true
  }
],
  stay: {
  "heading": "Four good places to stay",
  "map": {
    "img": "/assets/baku/p/map",
    "width": 1600,
    "height": 1140,
    "alt": "Map of Baku with the airport in the north east and the Old City, seafront, Nizami Street and White City around the bay",
    "svg": "<svg viewBox=\"0 0 1600 1140\" aria-hidden=\"true\"><g data-way=\"old-city\" class=\"on\"><path class=\"u\" pathLength=\"1\" d=\"M1445 173L1457 194L1460 244L1459 254L1448 290L1434 302L1377 343L1340 364L1326 369L1306 370L1290 365L1188 312L1167 307L1131 313L1087 330L1058 344L1042 348L1023 347L992 335L976 333L928 342L829 336L797 343L785 348L770 362L695 473L568 551L412 674L406 691L400 697L377 698L317 763L313 754L309 751L304 761L284 768L311 836L261 861L260 867L241 882L238 893L227 903L222 900L225 896L222 893L224 891L222 888L217 890\"/><path pathLength=\"1\" d=\"M1445 173L1457 194L1460 244L1459 254L1448 290L1434 302L1377 343L1340 364L1326 369L1306 370L1290 365L1188 312L1167 307L1131 313L1087 330L1058 344L1042 348L1023 347L992 335L976 333L928 342L829 336L797 343L785 348L770 362L695 473L568 551L412 674L406 691L400 697L377 698L317 763L313 754L309 751L304 761L284 768L311 836L261 861L260 867L241 882L238 893L227 903L222 900L225 896L222 893L224 891L222 888L217 890\"/></g><g data-way=\"seafront\" class=\"\"><path class=\"u\" pathLength=\"1\" d=\"M1445 173L1457 194L1460 244L1459 254L1448 290L1434 302L1377 343L1340 364L1326 369L1306 370L1290 365L1188 312L1167 307L1131 313L1087 330L1058 344L1042 348L1023 347L992 335L976 333L928 342L829 336L797 343L785 348L770 362L695 473L568 551L412 674L406 691L400 697L377 698L317 763L313 754L309 751L304 761L284 768L311 836L272 855L273 858\"/><path pathLength=\"1\" d=\"M1445 173L1457 194L1460 244L1459 254L1448 290L1434 302L1377 343L1340 364L1326 369L1306 370L1290 365L1188 312L1167 307L1131 313L1087 330L1058 344L1042 348L1023 347L992 335L976 333L928 342L829 336L797 343L785 348L770 362L695 473L568 551L412 674L406 691L400 697L377 698L317 763L313 754L309 751L304 761L284 768L311 836L272 855L273 858\"/></g><g data-way=\"nizami\" class=\"\"><path class=\"u\" pathLength=\"1\" d=\"M1445 173L1457 194L1460 244L1459 254L1448 290L1434 302L1377 343L1340 364L1326 369L1306 370L1290 365L1188 312L1167 307L1131 313L1087 330L1058 344L1042 348L1023 347L992 335L976 333L928 342L829 336L802 341L788 346L779 352L770 362L695 473L568 551L412 674L406 691L400 697L377 698L317 763L313 754L309 751L304 761L284 768L296 802L299 801\"/><path pathLength=\"1\" d=\"M1445 173L1457 194L1460 244L1459 254L1448 290L1434 302L1377 343L1340 364L1326 369L1306 370L1290 365L1188 312L1167 307L1131 313L1087 330L1058 344L1042 348L1023 347L992 335L976 333L928 342L829 336L802 341L788 346L779 352L770 362L695 473L568 551L412 674L406 691L400 697L377 698L317 763L313 754L309 751L304 761L284 768L296 802L299 801\"/></g><g data-way=\"white-city\" class=\"\"><path class=\"u\" pathLength=\"1\" d=\"M1445 173L1457 194L1460 244L1459 254L1448 290L1434 302L1377 343L1340 364L1326 369L1306 370L1290 365L1188 312L1167 307L1131 313L1087 330L1058 344L1042 348L1023 347L992 335L976 333L928 342L829 336L797 343L783 349L770 362L696 472L568 551L410 676L405 691L401 697L402 719L406 721L429 719L473 722L476 745L474 750L477 754L483 780L482 774L484 773L511 776L510 789L507 791L508 787L506 786\"/><path pathLength=\"1\" d=\"M1445 173L1457 194L1460 244L1459 254L1448 290L1434 302L1377 343L1340 364L1326 369L1306 370L1290 365L1188 312L1167 307L1131 313L1087 330L1058 344L1042 348L1023 347L992 335L976 333L928 342L829 336L797 343L783 349L770 362L696 472L568 551L410 676L405 691L401 697L402 719L406 721L429 719L473 722L476 745L474 750L477 754L483 780L482 774L484 773L511 776L510 789L507 791L508 787L506 786\"/></g></svg>",
    "airport": {
      "style": "left:90.4%;top:15.1%",
      "label": "Baku airport"
    }
  },
  "areas": [
    {
      "id": "old-city",
      "name": "Old City",
      "about": "Quiet stone lanes inside the walls, everything on foot.",
      "minutes": 35,
      "price": 90,
      "pin": "left:13.6%;top:78.1%"
    },
    {
      "id": "seafront",
      "name": "Seafront",
      "about": "Big hotels on the promenade, the water across the road.",
      "minutes": 30,
      "price": 160,
      "pin": "left:17.1%;top:75.3%"
    },
    {
      "id": "nizami",
      "name": "Nizami Street",
      "about": "Shops, cafés and late evenings, close to the metro.",
      "minutes": 30,
      "price": 70,
      "pin": "left:18.7%;top:70.3%"
    },
    {
      "id": "white-city",
      "name": "White City",
      "about": "New buildings and wide streets, nearer to the airport.",
      "minutes": 30,
      "price": 120,
      "pin": "left:31.6%;top:68.9%"
    }
  ]
},
  weather: {
  "heading": "May, June and September are the easiest months",
  "months": [
    {
      "lo": 1,
      "hi": 7,
      "sea": 8,
      "rain": 6
    },
    {
      "lo": 1,
      "hi": 6,
      "sea": 7,
      "rain": 6
    },
    {
      "lo": 3,
      "hi": 10,
      "sea": 7,
      "rain": 7
    },
    {
      "lo": 8,
      "hi": 17,
      "sea": 10,
      "rain": 4
    },
    {
      "lo": 13,
      "hi": 22,
      "sea": 16,
      "rain": 4,
      "best": true
    },
    {
      "lo": 18,
      "hi": 27,
      "sea": 21,
      "rain": 2,
      "best": true
    },
    {
      "lo": 22,
      "hi": 30,
      "sea": 24,
      "rain": 1
    },
    {
      "lo": 21,
      "hi": 30,
      "sea": 26,
      "rain": 2
    },
    {
      "lo": 18,
      "hi": 26,
      "sea": 23,
      "rain": 3,
      "best": true
    },
    {
      "lo": 12,
      "hi": 19,
      "sea": 19,
      "rain": 6
    },
    {
      "lo": 8,
      "hi": 14,
      "sea": 14,
      "rain": 6
    },
    {
      "lo": 3,
      "hi": 9,
      "sea": 10,
      "rain": 6
    }
  ],
  "events": [
    {
      "month": 3,
      "name": "Novruz",
      "text": "The spring holiday, 20 to 24 March 2027. Many offices close.",
        "md": "Novruz, 20 to 24 March 2027."
    },
    {
      "month": 9,
      "name": "Formula 1 Grand Prix",
      "text": "Races through the centre, 24 to 26 September 2027. Book rooms early.",
        "md": "Formula 1 Azerbaijan Grand Prix, 24 to 26 September 2027."
    }
  ]
},
  planExample: 'Quiet hotel, one day in Gobustan',
  faq: [
  {
    "q": "How do I get from Baku airport to the city centre?",
    "a": "Baku airport (GYD) is 23 km from the centre, about 30 minutes by car. A private transfer on Farvay costs from 28 AZN for the whole car. The public airport bus goes to 28 May metro station in 40 to 50 minutes and costs less than 2 AZN."
  },
  {
    "q": "Do I need a visa for Azerbaijan?",
    "a": "Many visitors do. The standard e-visa is ready within 3 working days and is good for one stay of up to 30 days. Check your passport and apply on the government site, evisa.gov.az."
  },
  {
    "q": "Which money do I use?",
    "a": "The Azerbaijani manat, AZN. One US dollar is about 1.70 AZN. Hotels and restaurants take cards. Keep some cash for markets and small shops."
  },
  {
    "q": "What if my flight is late?",
    "a": "Your driver follows the flight and waits for you. The price stays the same."
  },
  {
    "q": "Can I cancel?",
    "a": "Yes. Every offer shows its own free cancellation date before you pay."
  },
  {
    "q": "Which language do people speak?",
    "a": "Azerbaijani. Many people also speak Russian, and in hotels and at the main sights you can use English."
  },
  {
    "q": "Which plug do I need?",
    "a": "Types C and F, 220 volts, as in most of Europe."
  }
],
  credits: "Photos: Zulfugar Karimov and isgandar Ganbarov (Pexels); Sefer azeri (CC BY-SA 4.0), cropped, via Wikimedia Commons. Map and roads: © OpenStreetMap contributors. Weather: average years, weather2travel.com.",
};
