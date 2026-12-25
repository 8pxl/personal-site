import { getProject, projects } from "@/content/projects";
import { notFound } from "next/navigation";
import { projectBodies } from "@/content/projects/bodies";
import type { MDXComponents } from "mdx/types";

// The write-ups link to other pages by their site paths (e.g. /projects/x);
// inside v1 those pages live under /v1. File links (/assets/x.mp4) stay.
const v1Href = (href?: string) =>
  href?.startsWith("/") && !href.startsWith("/v1") && !/\.[a-z0-9]+$/i.test(href) ? `/v1${href}` : href;

const components: MDXComponents = {
  a: ({ href, ...props }) => (
    <a {...props} href={v1Href(href)} className="underline hover:text-[#78A1BB] duration-200" />
  ),
};

export function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

// Every project is listed above, so an unknown slug is a 404 from the router
// instead of an on-demand render that answers 200 and gets cached.
export const dynamicParams = false;

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const project = getProject(slug);
  if (!project) notFound();

  const Body = projectBodies[project.slug];

  return (
    <div className="font-js leading-relaxed">
      <Body components={components} />
    </div>
  );
}
