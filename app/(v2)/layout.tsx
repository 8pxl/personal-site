import "./v2.css";
import ScrollWrapper from "@/components/scrollWrapper";
import Intro from "./_components/intro";
import ParticleFilter from "./_components/particle-filter/ParticleFilter";
import { Inter } from "next/font/google";

// Main text face: Inter as a variable font (weight and optical size axes),
// self-hosted by next/font at build time.
const inter = Inter({ subsets: ["latin"], axes: ["opsz"] });

// v2: a blank slate on the shared plumbing (page transitions from the root
// layout, smooth scrolling and scroll restoration from ScrollWrapper).
export default function V2Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`v2 ${inter.className}`}>
      <Intro />
      <ScrollWrapper moving={<>{children}</>} />
      <ParticleFilter />
    </div>
  );
}
