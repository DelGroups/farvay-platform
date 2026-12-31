# ADR 0019: Photos and papers, kept behind one storage interface

Status: accepted, 2026-12-31. Del: "build everything; keys and APIs are added later". The storage account (Cloudflare R2, ADR 0001) is not open yet, so this works on a stand-in.

## Decision

- **One interface** (`server/storage`): put, get, remove by key. Today's stand-in keeps the bytes in Postgres (`stored_file`), enough for tests and the first few hundred photos. When Del opens R2, an R2 adapter takes its place with `STORAGE=r2` and its keys; nothing else changes. A wrong setting fails with 503, never silently.
- **Files are never public.** No public bucket links: the server checks who asks and streams the file with `cache-control: private`, `nosniff` and a `default-src 'none'` policy.
- **Every photo is made again on the server** (sharp): turned upright, at most 1600 px, WebP. Nothing else from the phone is kept: no place, no phone make or model. Files that are not JPEG, PNG, WebP or AVIF are refused, and so are pictures under 480 x 360 (screenshots) and bodies over 4 MB or without a length. The page makes each photo smaller on the phone first (at most 2000 px, JPEG, about 0.5 MB), because hosting refuses bodies over about 4.5 MB; that also turns iPhone HEIC into JPEG.
- **Car check** (the partner panel's ten photos): the company's owner and office staff send them from the camera step; anyone on the company sees them, except the car's papers, which drivers do not see. A new photo of a shot is a new row; the newest counts. The team (owners and support) asks for a photo again with a note the company sees, or marks the car ready once every needed photo is in (the child seat only if the company has one). Marking ready asks for a fresh device check. Every step is an event with the person's name. A ready car is a car automatic prices may send (ADR 0012). A new photo of a ready car goes to the team again; if they ask for it again, the car goes back to checking and gets no requests until it is checked.
- **Papers are personal data** (a name or ID on the registration): when a car is taken off the list, its papers' files are deleted; the rows stay as history with no file. When a company leaves, its cars are removed the same way.
- The stand-in database is small (the free plan holds about 0.5 GB, around 2 MB per car): move to R2 before real fleets send photos.

- **The team's page** (coordinator's call, 2026-12-31): Partners gets a third tab, "Car photos", and each car opens at `#partner-car.<id>`, made only from the approved admin panel's own parts (list, badges, buttons, dialog). It is new and not yet reviewed by Del.

## Not yet

- Bag photos at pickup, review photos and hotel photos use the same interface once their pages are built (bag photos need the passenger's written consent and auto-delete, per the luggage legal review).
- Paper end dates (insurance, licence) and reminders before they end.
