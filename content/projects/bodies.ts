import type { ComponentType } from "react";
import type { MDXComponents } from "mdx/types";
import type { ProjectSlug } from ".";
import vex from "./vex.mdx";
import mars from "./mars.mdx";
import keejlib from "./keejlib.mdx";

// Each project's write-up as an MDX component. Pass `components` to restyle
// it or rewrite its links for the site version rendering it.
export const projectBodies: Record<ProjectSlug, ComponentType<{ components?: MDXComponents }>> = {
  vex,
  mars,
  keejlib,
};
