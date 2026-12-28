
"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";

const API_URL = "http://127.0.0.1:8000";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) return;

    setError("");
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          data?.detail || data?.message || "Login failed."
        );
      }

      if (!data?.user) {
        throw new Error("Login response did not contain user information.");
      }

      // Verify that the backend session is available.
      const meResponse = await fetch(
        `${API_URL}/api/auth/me`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      if (!meResponse.ok) {
        throw new Error(
          "Login succeeded, but the session could not be verified. Check the session cookie."
        );
      }

      window.location.href = "/";

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to connect to the server."
      );
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">

        <div className="login-brand">
          <div className="login-logo">W</div>
          <div>
            <h1>WIP Preview</h1>
            <p>Workbook Management System</p>
          </div>
        </div>

        <div className="login-heading">
          <span className="login-eyebrow">ADMINISTRATOR PORTAL</span>
          <h2>Welcome back</h2>
          <p>Sign in to access your WIP Import Preview dashboard.</p>
        </div>

        <form onSubmit={handleLogin} className="login-form">

          <div className="login-field">
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              type="email"
              placeholder="Enter your email address"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              required
              disabled={loading}
            />
          </div>

          <div className="login-field">
            <label htmlFor="password">Password</label>

            <div className="password-wrapper">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
                disabled={loading}
              />

              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                disabled={loading}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>

          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="login-submit"
            disabled={loading}
          >
            {loading ? "Signing in..." : "Sign in"}
          </button>

        </form>

        <div className="register-login-link">
          Don't have an account?{" "}
          <Link href="/register">Create an account</Link>
        </div>

        <div className="login-footer">
          <span>WIP Import Preview</span>
          <span>Secure administrator access</span>
        </div>

      </section>

      <p className="login-copyright">
        © {new Date().getFullYear()} WIP Import Preview. All rights reserved.
      </p>
    </main>
  );
}
