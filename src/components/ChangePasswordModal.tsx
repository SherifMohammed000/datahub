"use client";

import { useState, useEffect } from "react";

interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  endpoint: string;
  minPasswordLength: number;
  includeRecoveryPhone?: boolean;
}

export default function ChangePasswordModal({
  isOpen,
  onClose,
  title,
  endpoint,
  minPasswordLength,
  includeRecoveryPhone = false,
}: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recoveryPhone, setRecoveryPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setError("");
    setSuccessMsg("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");

    if (includeRecoveryPhone) {
      fetch(endpoint)
        .then((res) => res.json())
        .then((data) => {
          if (data.success && typeof data.recoveryPhone === "string") {
            setRecoveryPhone(data.recoveryPhone);
          }
        })
        .catch(() => {});
    }
  }, [isOpen, includeRecoveryPhone, endpoint]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    if (newPassword.length < minPasswordLength) {
      setError(`New password must be at least ${minPasswordLength} characters long.`);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, string> = {
        currentPassword,
        newPassword,
      };
      if (includeRecoveryPhone && recoveryPhone.trim()) {
        payload.recoveryPhone = recoveryPhone.trim();
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSuccessMsg(data.message || "Password updated successfully.");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        setError(data.error || "Could not update password.");
      }
    } catch {
      setError("Network error updating password.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-extrabold text-slate-900 text-base">{title}</h3>
            <p className="text-xs text-slate-500">
              Minimum {minPasswordLength} characters
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl font-semibold">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-2xl font-semibold">
            {successMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Current Password
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border border-slate-300 text-base sm:text-sm font-semibold focus:outline-none focus:border-blue-600 bg-slate-50/50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              New Password
            </label>
            <input
              type="password"
              required
              minLength={minPasswordLength}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••"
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
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border border-slate-300 text-base sm:text-sm font-semibold focus:outline-none focus:border-blue-600 bg-slate-50/50"
            />
          </div>

          {includeRecoveryPhone && (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                SMS Recovery Phone (Ghana 10-digit, optional)
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={recoveryPhone}
                onChange={(e) => setRecoveryPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="0244123456"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border border-slate-300 text-base sm:text-sm font-semibold focus:outline-none focus:border-blue-600 bg-slate-50/50"
              />
            </div>
          )}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] flex-1 px-4 py-2.5 rounded-2xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] flex-1 px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-md disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Password"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
