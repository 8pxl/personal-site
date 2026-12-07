import "./v2.css";
import ScrollWrapper from "@/components/scrollWrapper";
import Intro from "./_components/intro";
import ParticleFilter from "./_components/particle-filter/ParticleFilter";

// v2: a blank slate on the shared plumbing (page transitions from the root
// layout, smooth scrolling and scroll restoration from ScrollWrapper).
export default function V2Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="v2">
      <Intro />
      <ScrollWrapper moving={<>{children}</>} />
      <ParticleFilter />
    </div>
  );
}
