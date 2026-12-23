import { signInAction } from "@/app/actions";

export default async function Login({ searchParams }: { searchParams: Promise<{ wrong?: string }> }) {
  const { wrong } = await searchParams;
  return (
    <form action={signInAction} style={{ maxWidth: "20rem", margin: "4rem auto", display: "grid", gap: "0.75rem" }}>
      <h1>Studio Hours</h1>
      {wrong ? <p role="alert" className="error">That password was not right.</p> : null}
      <label>
        Password
        <input type="password" name="password" required autoFocus />
      </label>
      <button className="primary">Sign in</button>
    </form>
  );
}
