import type { ReactNode } from 'react';

// Only the "not found" page is rendered by React for now; the approved pages are served as finished HTML.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="day">
      <body>{children}</body>
    </html>
  );
}
