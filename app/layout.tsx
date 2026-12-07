import type { Metadata } from "next";
import "./globals.css";
import Providers from "@/components/providers";

// The share preview (iMessage, Slack, X...) is app/opengraph-image.jpg, a
// shot of the home page. metadataBase makes its URL absolute; without it
// Next falls back to localhost off Vercel and previews come up blank.
export const metadata: Metadata = {
  metadataBase: new URL("https://www.keijay.me"),
  title: "keijay.me",
  description: "keijay huangs website!",
  openGraph: {
    title: "keijay.me",
    description: "keijay huangs website!",
    url: "/",
    siteName: "keijay.me",
    type: "website",
  },
  twitter: { card: "summary_large_image" },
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
    // suppressHydrationWarning: v2's boot script may set data-theme on <html>
    // before React hydrates it.
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
