import Link from "next/link";

export default function NotFound() {
  return (
    <main className="wrap" style={{ padding: "48px 0" }}>
      <h1>That page is not in the catalog.</h1>
      <p><Link href="/">Back to the store</Link></p>
    </main>
  );
}
