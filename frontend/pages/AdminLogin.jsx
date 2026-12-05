import { useEffect, useState } from "react";
import { AlertCircle, LockKeyhole } from "lucide-react";
import logo from "../assets/logo.jpeg";

export default function AdminLogin({ onLogin, initialError = "" }) {
  const [error, setError] = useState(initialError);
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => setError(initialError), [initialError]);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    const form = new FormData(event.currentTarget);
    try {
      await onLogin({
        userId: String(form.get("userId") || "").trim(),
        password: String(form.get("password") || ""),
      });
    } catch (loginError) {
      setError(loginError.message || "Sign-in failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="admin-login-screen">
      <section className="admin-login-card">
        <img className="admin-login-logo" src={logo} alt="Raja Garments" />
        <span className="admin-overline">STORE OWNER</span>
        <h1>Admin sign in</h1>
        <p>Sign in with the owner credentials configured for this store.</p>
        <form className="admin-login-form" onSubmit={submit}>
          <label>
            User ID
            <input name="userId" autoComplete="username" required placeholder="Owner user ID" />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required placeholder="Enter your password" />
          </label>
          {error && <p className="admin-form-error" role="alert"><AlertCircle size={16} /> {error}</p>}
          <button type="submit" className="admin-primary-button" disabled={submitting}><LockKeyhole size={18} /> {submitting ? "Signing in..." : "Sign in securely"}</button>
        </form>
        <div className="admin-login-warning">
          <LockKeyhole size={18} />
          <span>Owner access is verified by the Raja Garments backend.</span>
        </div>
      </section>
    </main>
  );
}
