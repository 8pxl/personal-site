import { WORK, type Work } from "../data";

// Prototype data: the four real things plus six stand-ins (reusing the real
// clips) to see how each layout holds ten.
export const ITEMS: Work[] = [
  ...WORK,
  ...Array.from({ length: 6 }, (_, k) => ({
    title: `placeholder ${k + 5}`,
    video: WORK[k % WORK.length].video,
    description: "a stand-in for a future thing (reusing one of the clips), to see how the layout holds more.",
  })),
];
