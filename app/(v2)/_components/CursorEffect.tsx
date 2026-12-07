"use client";

import { useLayoutEffect, useState } from "react";
import ParticleFilter from "./particle-filter/ParticleFilter";
import RobotFilter from "./robot/RobotFilter";

// Which cursor effect runs: the robot by default; ?mode=cursor for the
// original particle filter on the cursor (prototype comparison).
export default function CursorEffect() {
  const [mode, setMode] = useState<"robot" | "cursor" | null>(null);
  useLayoutEffect(() => {
    setMode(new URLSearchParams(location.search).get("mode") === "cursor" ? "cursor" : "robot");
  }, []);
  if (mode === "cursor") return <ParticleFilter />;
  if (mode === "robot") return <RobotFilter />;
  return null;
}
