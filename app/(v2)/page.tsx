import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-screen px-6 sm:px-[15vw] lg:px-[27vw]">
      <Link href="/v1" className="absolute top-4 left-6 text-accent underline">v1</Link>
      <header className="pt-32">
        <h1 className="text-sm">keijay</h1>
      </header>
    </div>
  );
}
