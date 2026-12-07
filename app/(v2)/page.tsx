import Link from "next/link";

export default function Home() {
  return (
    <div className="min-h-screen p-8">
      <p>v2</p>
      <Link href="/v1" className="text-accent underline">v1</Link>
    </div>
  );
}
