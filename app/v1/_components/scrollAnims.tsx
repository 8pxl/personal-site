"use client"
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { usePathname } from "next/navigation";
import { AnimSelector } from "@/app/v1/_util/anims";

// v1's scroll-driven animations. Rendered right after the shared
// ScrollWrapper, so on every route it runs after the scroll has been reset
// and before the wrapper's deferred ScrollTrigger.refresh().
export default function ScrollAnims() {
  const pathname = usePathname();

  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger);

    // `[data-gsap] { visibility: hidden; }` in CSS prevents flashes before
    // hydration; un-hide everywhere (fixed chrome lives outside #smooth-content).
    const dataGsapTargets = gsap.utils.toArray<HTMLElement>("[data-gsap]");
    if (dataGsapTargets.length > 0) {
      gsap.set(dataGsapTargets, { visibility: "inherit" });
    }

    const mm = gsap.matchMedia();

    // Browser detection for performance optimization
    const isSafariOrFirefox = /^((?!chrome|android).)*safari|firefox/i.test(navigator.userAgent);

    mm.add("(max-width: 767px)", () => {
      gsap.utils.toArray<HTMLElement>(AnimSelector.FadeUpScroll).forEach((elem) => {
        gsap.from(elem, {
          scrollTrigger: {
            trigger: elem,
            start: "top 70%",       // slightly later start on mobile
            end: "+=300",           // shorter distance for smaller screens
            scrub: true,
            invalidateOnRefresh: true,
          },
          autoAlpha: 0,
          opacity: 0,
          rotate: 0,
          ...(isSafariOrFirefox ? {} : { filter: "blur(2px)" }),
          y: 50,
          duration: 1.5,
        });
      });
    });
    mm.add("(min-width: 768px)", () => {
      gsap.utils.toArray<HTMLElement>(AnimSelector.FadeUpScroll).forEach((elem) => {
        gsap.from(elem, {
          scrollTrigger: {
            trigger: elem,
            start: "top 75%",
            end: "+=450",
            scrub: true,
            invalidateOnRefresh: true,
          },
          autoAlpha: 0,
          opacity: 0,
          ...(isSafariOrFirefox ? {} : { filter: "blur(2px)" }),
          y: 50,
          rotate: 0,
          duration: 2,
        });
      });
    });

    const dividers = gsap.utils.toArray<HTMLElement>('.animLine')
    dividers.forEach((divider: HTMLElement) => {
      gsap.from(
        divider,
        {
          scrollTrigger: {
            trigger: divider,
            start: "top bottom",
            end: "+=380",
            scrub: true,
            invalidateOnRefresh: true,
            // markers: true
          },
          width: 0,
        }
      )
    });

    const aboutImages = gsap.utils.toArray<HTMLElement>('.aboutImage');
    const aboutImageWrapper = document.querySelector<HTMLElement>('.about-image-wrapper');
    if (aboutImages.length > 0 && aboutImageWrapper) {
      gsap.from(aboutImages, {
        scrollTrigger: {
          trigger: aboutImageWrapper,
          start: "top 85%",
          end: "+=380",
          // markers: true,
          scrub: true,
          invalidateOnRefresh: true,
        },
        delay: 1,
        // duration:3,
        opacity: 0,
        autoAlpha: 0,
        top: 0,
        // left:0,
        rotateX: 90,
      });
    }

    return () => mm.revert();
  }, { dependencies: [pathname], revertOnUpdate: true });

  // Intro for the fixed chrome (tabbar, socials, email, resume link). Those
  // elements persist across navigations, so this plays exactly once per
  // session instead of replaying behind the transition overlay on every route.
  useGSAP(() => {
    const introDir = 1.5;
    const delayDir = 0.7;

    gsap.utils.toArray<HTMLElement>(AnimSelector.Fade)
      .forEach((elem: HTMLElement) => {
        gsap.from(elem, {
          autoAlpha: 0,
          duration: introDir,
          ease: "power3.inOut",
          opacity: 0,
          delay: delayDir - 0.3,
        })
      });

    const slideDownTargets = gsap.utils.toArray<HTMLElement>(AnimSelector.SlideDown);
    if (slideDownTargets.length > 0) {
      gsap.from(slideDownTargets, {
        delay: delayDir,
        duration: introDir,
        ease: "power3.out",
        y: -150
      });
    }

    const slideUpTargets = gsap.utils.toArray<HTMLElement>(AnimSelector.SlideUp);
    if (slideUpTargets.length > 0) {
      gsap.from(slideUpTargets, {
        duration: introDir,
        delay: delayDir,
        ease: "power3.out",
        y: 150,
      });
    }
  }, [])

  return null;
}
