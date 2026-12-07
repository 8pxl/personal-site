import Image from "next/image";

// Photos as physical prints: a white border, a faint edge on the photo, and
// a two-part shadow (tight contact + soft ambient) so each sits on the page.
// Slightly overlapping and turned at different angles; on hover a print
// straightens and lifts (transform only, strong ease-out, ~250ms). Hover only
// applies on devices that can hover; reduced motion drops the movement.
const PRINTS = [
  { src: "/assets/about1.jpeg", alt: "Keijay taking a photo on a plane", rotate: "-rotate-[4deg]", position: "50% 50%", z: "z-0" },
  { src: "/assets/aboutv2.jpeg", alt: "Keijay in sunglasses by a waterfall", rotate: "rotate-[2deg]", position: "38% 50%", z: "z-10" },
  { src: "/assets/about3.jpeg", alt: "Keijay sitting on a train", rotate: "-rotate-[1.5deg]", position: "50% 50%", z: "z-0" },
];

export default function PhotoPrints() {
  return (
    <section aria-label="Photos of me" className="mt-24 flex justify-center">
      {PRINTS.map((p, i) => (
        <figure
          key={p.src}
          className={`${p.rotate} ${p.z} ${i > 0 ? "-ml-6" : ""} relative w-[30%] max-w-56 shrink-0 bg-white p-2 pb-2.5 shadow-[0_1px_2px_rgba(27,25,23,0.12),0_10px_28px_rgba(27,25,23,0.16)] transition-[rotate,translate,scale] duration-[250ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:z-20 hover:-translate-y-1 hover:scale-[1.03] hover:rotate-0 motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:hover:scale-100`}
        >
          <div className="relative aspect-[3/4] overflow-hidden">
            <Image
              src={p.src}
              alt={p.alt}
              fill
              sizes="(min-width: 640px) 224px, 30vw"
              className="object-cover"
              style={{ objectPosition: p.position }}
            />
            {/* Faint edge where the photo meets the white border. */}
            <span aria-hidden className="pointer-events-none absolute inset-0 shadow-[inset_0_0_0_1px_rgba(27,25,23,0.08)]" />
          </div>
        </figure>
      ))}
    </section>
  );
}
