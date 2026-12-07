import type { NextConfig } from "next";
import createMDX from "@next/mdx";

/** @type {import('next').NextConfig} */
const nextConfig: NextConfig = {
  // Configure `pageExtensions` to include markdown and MDX files
  pageExtensions: ['js', 'jsx', 'md', 'mdx', 'ts', 'tsx'],
  // The old site moved under /v1, but /resume is out in the world (on
  // applications, profiles): keep serving the resume page there. A rewrite,
  // not a redirect, so the address stays /resume.
  async rewrites() {
    return [{ source: "/resume", destination: "/v1/resume" }];
  },
}

const withMDX = createMDX({
  options: {
    // Turbopack requires plugin names (strings) + serializable options.
    // See: https://nextjs.org/docs/app/guides/mdx#using-plugins-with-turbopack
    remarkPlugins: ["remark-gfm"],
    rehypePlugins: [
      [
        "rehype-pretty-code",
        {
          // Site is effectively dark; keep output simple + high contrast.
          theme: "github-dark",
          keepBackground: false,
        },
      ],
    ],
  },
})

// Merge MDX config with Next.js config
export default withMDX(nextConfig);
