"use client";

import { useState } from "react";
import Link from "next/link";

interface ForgotPasswordFormProps {
  title: string;
  subtitle: string;
  emailLabel: string;
  emailPlaceholder: string;
  minPasswordLength: number;
  forgotEndpoint: string;
  resetEndpoint: string;
  backHref: string;
  backLabel: string;
  darkAccent?: boolean;
}

export default function ForgotPasswordForm({
  title,
  subtitle,
  emailLabel,
  emailPlaceholder,
  minPasswordLength,
  forgotEndpoint,
  resetEndpoint,
  backHref,
  backLabel,
  darkAccent = false,
}: ForgotPasswordFormProps) {
  const [step, setStep] = useState<"request" | "verify" | "done">("request");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoMessage, setInfoMessage] = useState("");

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setInfoMessage("");

    try {
      const res = await fetch(forgotEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMaskedPhone(data.maskedPhone ?? "");
        setInfoMessage(data.message || "Reset code sent via SMS.");
        setStep("verify");
      } else {
        setError(data.error || "Could not send reset code.");
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (newPassword.length < minPasswordLength) {
      setError(`Password must be at least ${minPasswordLength} characters long.`);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(resetEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, newPassword }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setInfoMessage(data.message || "Password reset successful.");
        setStep("done");
      } else {
        setError(data.error || "Failed to reset password.");
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const buttonClass = darkAccent
    ? "bg-slate-900 hover:bg-slate-800"
    : "bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-500/25";

  return (
    <div className="min-h-[75vh] flex flex-col justify-center items-center py-10 px-4 overflow-x-hidden">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div
            className={`w-12 h-12 mx-auto rounded-2xl text-white flex items-center justify-center font-bold text-xl shadow-lg ${
              darkAccent ? "bg-slate-900" : "bg-blue-600 shadow-blue-500/30"
            }`}
          >
            🔑
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">{title}</h1>
          <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">{subtitle}</p>
        </div>

        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-200 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl font-semibold">
              {error}
            </div>
          )}

          {infoMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-2xl font-semibold">
              {infoMessage}
            </div>
          )}

          {step === "request" && (
            <form onSubmit={handleRequestCode} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  {emailLabel}
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={emailPlaceholder}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border border-slate-300 text-base sm:text-sm font-semibold focus:outline-none focus:border-blue-600 bg-slate-50/50"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className={`w-full min-h-[48px] ${buttonClass} active:scale-95 text-white font-extrabold text-sm rounded-2xl flex items-center justify-center gap-2 transition-all disabled:opacity-50`}
              >
                {loading ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span>Send SMS Reset Code</span>
                )}
              </button>
            </form>
          )}

          {step === "verify" && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              {maskedPhone && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  Enter the 6-digit SMS code sent to <strong>{maskedPhone}</strong>.
                </p>
              )}

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  6-Digit SMS Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  placeholder="123456"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border border-slate-300 text-base sm:text-sm font-mono font-bold tracking-widest focus:outline-none focus:border-blue-600 bg-slate-50/50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  New Password (min {minPasswordLength} characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={minPasswordLength}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border border-slate-300 text-base sm:text-sm font-semibold focus:outline-none focus:border-blue-600 bg-slate-50/50"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Confirm New Password
                </label>
                <input
                  type="password"
                  required
                  minLength={minPasswordLength}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border border-slate-300 text-base sm:text-sm font-semibold focus:outline-none focus:border-blue-600 bg-slate-50/50"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className={`w-full min-h-[48px] ${buttonClass} active:scale-95 text-white font-extrabold text-sm rounded-2xl flex items-center justify-center gap-2 transition-all disabled:opacity-50`}
              >
                {loading ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span>Update Password</span>
                )}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setStep("request");
                  setCode("");
                  setError("");
                }}
                className="w-full min-h-[44px] text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors"
              >
                Resend or use a different email
              </button>
            </form>
          )}

          {step === "done" && (
            <div className="space-y-4 text-center">
              <Link
                href={backHref}
                className={`w-full min-h-[48px] inline-flex items-center justify-center ${buttonClass} text-white font-extrabold text-sm rounded-2xl`}
              >
                Continue to Sign In
              </Link>
            </div>
          )}

          <div className="pt-3 text-center border-t border-slate-100">
            <Link
              href={backHref}
              className="min-h-[44px] inline-flex items-center text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors"
            >
              {backLabel}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
