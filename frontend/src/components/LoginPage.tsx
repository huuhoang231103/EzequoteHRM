import React, { useState } from "react";
import { Lock, LogIn, User } from "lucide-react";
import { loginApi, LoginApiError } from "../api/chamcong";
import type { LoginResponse } from "../types/attendance";
import { type Lang, translations } from "../i18n";

interface LoginPageProps {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  onSuccess: (data: LoginResponse) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  lang,
  onLangChange,
  onSuccess,
}) => {
  const t = translations[lang];
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [rawError, setRawError] = useState<string | null>(null);

  const errorMessage = errorCode
    ? errorCode === "INVALID_CREDENTIALS"
      ? t.errInvalidCredentials
      : errorCode === "ACCOUNT_DISABLED"
      ? t.errAccountDisabled
      : errorCode === "MISSING_FIELDS"
      ? t.errMissingFields
      : t.errAuthSystem
    : rawError;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorCode(null);
    setRawError(null);
    setSubmitting(true);
    try {
      const data = await loginApi(username, password);
      onSuccess(data);
    } catch (err) {
      if (err instanceof LoginApiError) {
        setErrorCode(err.code ?? null);
        setRawError(err.message);
      } else {
        setRawError(err instanceof Error ? err.message : t.errAuthSystem);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F5F7FC]">
      {/* Left Brand Panel */}
      <div className="hidden w-[420px] flex-col justify-between bg-[#0B1640] p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <img
            src="/ezequote-logo.png"
            alt="Ezequote"
            className="h-10 w-10 rounded-full bg-white object-contain p-0.5 shadow-sm"
          />
          <div>
            <div className="font-kpi text-lg font-bold tracking-wide leading-none">
              EZEQUOTE
            </div>
            <div className="mt-1 text-[10px] font-medium tracking-[0.14em] text-[#8FA6FF] uppercase">
              {t.brandSub}
            </div>
          </div>
        </div>

        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-[#FFC93C]">
            {t.loginBadge}
          </span>
          <h2 className="font-kpi mt-4 text-3xl font-bold leading-snug">
            {t.loginHeroTitle}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#BDC7FF]">
            {t.loginHeroDesc}
          </p>
        </div>

        <div className="text-xs text-[#8FA6FF]">
          © {new Date().getFullYear()} Ezequote People Operations
        </div>
      </div>

      {/* Right Login Form */}
      <div className="relative flex flex-1 items-center justify-center p-6">
        <div className="absolute right-6 top-6 inline-flex items-center rounded-xl border border-[#E4E7F0] bg-white p-0.5 text-xs font-semibold shadow-sm">
          <button
            type="button"
            onClick={() => onLangChange("vi")}
            className={`rounded-lg px-2.5 py-1 transition ${
              lang === "vi"
                ? "bg-[#0B1640] text-white"
                : "text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            VI
          </button>
          <button
            type="button"
            onClick={() => onLangChange("en")}
            className={`rounded-lg px-2.5 py-1 transition ${
              lang === "en"
                ? "bg-[#0B1640] text-white"
                : "text-[#5A6178] hover:text-[#111528]"
            }`}
          >
            EN
          </button>
        </div>

        <div className="w-full max-w-md rounded-2xl border border-[#E4E7F0] bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-5 flex items-center gap-2.5 lg:hidden">
            <img
              src="/ezequote-logo.png"
              alt="Ezequote"
              className="h-8 w-8 rounded-full border border-[#E4E7F0] object-contain p-0.5"
            />
            <span className="font-kpi text-base font-bold tracking-wide text-[#0B1640]">
              EZEQUOTE
            </span>
          </div>
          <div className="mb-6">
            <h1 className="font-kpi text-2xl font-bold text-[#111528]">
              {t.loginTitle}
            </h1>
            <p className="mt-1 text-sm text-[#5A6178]">{t.loginSub}</p>
          </div>

          {errorMessage && (
            <div className="mb-4 rounded-xl border border-[#FF5C7A]/30 bg-[#FF5C7A]/10 px-3.5 py-2.5 text-xs font-medium text-[#C42B49]">
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#111528]">
                {t.loginUsername}
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9AA0B4]" />
                <input
                  type="text"
                  required
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t.loginUsernamePlaceholder}
                  className="w-full rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] py-2.5 pl-10 pr-4 text-sm text-[#111528] outline-none transition focus:border-[#2F5BFF] focus:bg-white focus:ring-2 focus:ring-[#2F5BFF]/15"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#111528]">
                {t.loginPassword}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9AA0B4]" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#E4E7F0] bg-[#F5F7FC] py-2.5 pl-10 pr-4 text-sm text-[#111528] outline-none transition focus:border-[#2F5BFF] focus:bg-white focus:ring-2 focus:ring-[#2F5BFF]/15"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2F5BFF] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#284CD9] disabled:opacity-60"
            >
              <LogIn className="h-4 w-4" />
              {submitting ? t.loginSubmitting : t.loginSubmit}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
