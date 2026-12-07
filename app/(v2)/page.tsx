import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-screen">
      <Link href="/v1" className="absolute top-4 left-6 text-accent underline">v1</Link>
      {/* v1's hero copy, unstyled for now: gives the particle filter's range
          sensors some text to bounce off. */}
      <div className="flex justify-center pt-60 pb-40">
        <div className="flex w-[84vw] flex-col text-left">
          <div className="mb-4 text-base italic md:text-lg lg:text-xl">Hello, my name is</div>
          <div className="font-serif text-5xl font-bold md:text-7xl lg:text-8xl">Keijay Huang.</div>
          <div className="font-serif text-xl font-bold md:text-2xl lg:text-3xl">I design and program robots.</div>
          <div className="mt-4 mr-20 italic">
            I am a computer engineer at Georgia Tech, passionate about combining hardware and software to create
            exciting robots!
          </div>
        </div>
      </div>
    </div>
  );
}
