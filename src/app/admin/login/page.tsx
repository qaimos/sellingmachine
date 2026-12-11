import { login } from "@/lib/admin/actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="admin">
      <form action={login} className="wrap stack" style={{ maxWidth: 420, padding: "64px 0" }}>
        <h1>Admin</h1>
        <p>Use the ADMIN_PASSWORD from the environment. There is no default password.</p>
        {error ? <p className="notice">That password did not match.</p> : null}
        {!process.env.ADMIN_PASSWORD ? <p className="notice">ADMIN_PASSWORD is not set yet. Add it in .env.local or /setup, then restart.</p> : null}
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button className="btn" type="submit">Sign in</button>
      </form>
    </main>
  );
}
