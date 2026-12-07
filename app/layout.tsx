import type { Metadata } from "next";
import "./globals.css";
import Providers from "@/components/providers";

export const metadata: Metadata = {
  title: "keijay.me",
  description: "keijay huangs website!",
};

// Shared by every version of the site: just the page-transition router.
// Each version (app/(v2), app/v1) brings its own layout, scroll wrapper and
// styles.
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    // suppressHydrationWarning: the v2 intro's inline script may set
    // data-intro-seen on <html> before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
