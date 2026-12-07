"use client";

import { useState } from "react";
import { isInitialLoadDone } from "@/components/initialLoad";
import "./intro.css";

const SEEN_KEY = "intro-seen";

// Runs while the HTML is parsed, before first paint: if the intro already
// played in this tab, hide it (CSS keys off data-intro-seen) so a refresh
// never flashes it; otherwise record that it's playing now.
const skipScript = `try{if(sessionStorage.getItem("${SEEN_KEY}"))document.documentElement.setAttribute("data-intro-seen","");else sessionStorage.setItem("${SEEN_KEY}","1")}catch(e){}`;

export default function Intro() {
  // Only on a server load of a v2 page: arriving from /v1 by client-side
  // navigation already has the page transition.
  const [show, setShow] = useState(() => !isInitialLoadDone());
  if (!show) return null;

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: skipScript }} />
      <div
        className="intro"
        aria-hidden
        onAnimationEnd={(e) => {
          if (e.animationName === "intro-out") setShow(false);
        }}
      >
        <div className="intro-floor" />
        <div className="intro-ball" />
        <div className="intro-burst" />
      </div>
    </>
  );
}
