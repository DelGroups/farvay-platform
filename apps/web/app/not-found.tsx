import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Not here yet | Ride2Room', robots: { index: false } };

const css = `
@font-face{font-family:Onest;src:url(/assets/fonts/onest.woff2) format("woff2");font-weight:100 900;font-display:swap}
body{margin:0;font-family:Onest,system-ui,sans-serif;color:#0B1B3F;background:#fff;min-height:100dvh;display:grid;place-items:center}
main{max-width:34rem;padding:2rem 1.5rem}
h1{font-size:2rem;line-height:1.15;margin:0 0 .75rem;font-weight:650}
p{color:#4C5A78;line-height:1.5;margin:0 0 1.5rem}
ul{list-style:none;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:.75rem}
a{display:inline-flex;align-items:center;min-height:44px;padding:0 1.25rem;border-radius:999px;border:1px solid #DDE3EC;color:#0B1B3F;text-decoration:none;font-weight:550}
a.main{background:#0B1B3F;color:#fff;border-color:#0B1B3F}
a:focus-visible{outline:3px solid #1F5FD0;outline-offset:2px}`;

export default function NotFound() {
  return (
    <main>
      <style>{css}</style>
      <h1>This page is not here yet</h1>
      <p>We are still building this part of Ride2Room. You can book a transfer or a hotel in Baku now.</p>
      <ul>
        <li>
          <a className="main" href="/">
            Ride2Room home
          </a>
        </li>
        <li>
          <a href="/baku/transfers">Transfers in Baku</a>
        </li>
        <li>
          <a href="/baku/hotels">Hotels in Baku</a>
        </li>
      </ul>
    </main>
  );
}
