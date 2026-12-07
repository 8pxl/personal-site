// Work items: descriptions carried over from the v1 site.
export type Work = {
  title: string;
  kind: string;
  video: string;
  description: string;
  link?: { label: string; href: string };
};

export const WORK: Work[] = [
  {
    title: "VEX Robotics",
    kind: "competition robotics",
    video: "/assets/r1.mp4",
    description:
      "Designed, built, programmed, and drove competition robots for VRC. Ranked #6 in the world in 2024 and achieved the #1 World Driver Skills in 2023.",
    link: { label: "youtube", href: "https://www.youtube.com/watch?v=dGqBq1Zsa4k" },
  },
  {
    title: "mars",
    kind: "rust · simulator",
    video: "/assets/mars.mp4",
    description:
      "mars (monkey assisted robot simulator) is an open source Rust app simulating the physical behavior of a differential drive wheeled robot. Used to develop and test movement algorithms and 2D motion-profiling. Bezier and linear path planning capabilities assisted in programming real-life robots.",
    link: { label: "github", href: "https://github.com/8pxl/mars-rs" },
  },
  {
    title: "KeejLib",
    kind: "c++ · library",
    video: "/assets/keejlib.mp4",
    description:
      "KeejLib is an open-source PROS library for VEX competition robots. It has algorithms for moving robots using Pure Pursuit, motion profiling, and PID control. It is a beginner friendly yet powerful system for developing autonomous routines.",
    link: { label: "github", href: "https://github.com/8pxl/keejLib" },
  },
  {
    title: "art of bouldering",
    kind: "film",
    video: "/assets/artofbouldering.mp4",
    // Placeholder: v1 had no description for this one.
    description: "A short film about climbing esoteric rocks: shot, cut and graded by me.",
  },
];
