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
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
