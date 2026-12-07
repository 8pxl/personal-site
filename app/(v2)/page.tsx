import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-screen">
      <Link href="/v1" className="absolute top-4 left-6 text-accent underline">v1</Link>
    </div>
  );
}
