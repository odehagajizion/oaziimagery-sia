"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { sendCode, verifyCode } from "./actions";
import { Icons } from "@/components/icons";

const RESEND_AFTER = 60;

export function SignInForm() {
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState<string[]>(Array(6).fill(""));
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const [pending, start] = useTransition();
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const requestCode = () =>
    start(async () => {
      setError("");
      const r = await sendCode(email);
      if (!r.ok) {
        setError(r.error ?? "Something went wrong.");
        return;
      }
      setDigits(Array(6).fill(""));
      setStep(2);
      setWait(RESEND_AFTER);
      setTimeout(() => boxes.current[0]?.focus(), 50);
    });

  const submitCode = (code: string) =>
    start(async () => {
      setError("");
      const r = await verifyCode(email, code);
      if (r && !r.ok) {
        setError(r.error ?? "Something went wrong.");
        setDigits(Array(6).fill(""));
        boxes.current[0]?.focus();
      }
    });

  const setDigit = (i: number, v: string) => {
    const only = v.replace(/\D/g, "");
    if (only.length > 1) {
      // A pasted or autofilled code.
      const next = only.slice(0, 6).split("");
      setDigits(Array.from({ length: 6 }, (_, k) => next[k] ?? ""));
      boxes.current[Math.min(next.length, 5)]?.focus();
      if (next.length === 6) submitCode(next.join(""));
      return;
    }
    const next = [...digits];
    next[i] = only;
    setDigits(next);
    if (only && i < 5) boxes.current[i + 1]?.focus();
    if (next.every((d) => d)) submitCode(next.join(""));
  };

  const mmss = `${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, "0")}`;

  return (
    <div className="w-full max-w-[420px]">
      <p className="text-xs font-bold tracking-[0.12em] text-blue">STEP {step} OF 2</p>

      {step === 1 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            requestCode();
          }}
          className="mt-3 flex flex-col gap-4"
        >
          <h2 className="text-3xl font-bold tracking-tight">Sign in to SIA</h2>
          <p className="text-muted leading-relaxed">
            Enter the email address your invitation was sent to. We&apos;ll email you a 6-digit code.
          </p>
          <label className="flex flex-col gap-2 text-sm font-semibold">
            Email address
            <input
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-12 rounded-xl border border-line-2 bg-white px-4 font-normal outline-none focus:border-blue"
              placeholder="you@organisation.org"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red">
              {error}
            </p>
          )}
          <button disabled={pending} className="h-12 rounded-xl bg-blue text-white font-semibold disabled:opacity-60">
            {pending ? "Sending…" : "Email me a code"}
          </button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitCode(digits.join(""));
          }}
          className="mt-3 flex flex-col gap-4"
        >
          <h2 className="text-3xl font-bold tracking-tight">Enter your 6-digit code</h2>
          <p className="text-muted leading-relaxed">
            If <strong className="text-body font-semibold">{email}</strong> has been invited, a code is on its way. It
            expires in 10 minutes.
          </p>
          <div className="flex gap-2 sm:gap-3" role="group" aria-label="6-digit code">
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  boxes.current[i] = el;
                }}
                value={d}
                onChange={(e) => setDigit(i, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
                }}
                inputMode="numeric"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                maxLength={6}
                aria-label={`Digit ${i + 1}`}
                className="h-14 w-full min-w-0 rounded-xl border border-line bg-white text-center text-2xl font-bold outline-none focus:border-2 focus:border-blue"
              />
            ))}
          </div>
          {error && (
            <p role="alert" className="text-sm text-red">
              {error}
            </p>
          )}
          <button disabled={pending} className="h-12 rounded-xl bg-blue text-white font-semibold disabled:opacity-60">
            {pending ? "Checking…" : "Verify and continue"}
          </button>
          <div className="flex justify-between gap-3 text-sm">
            <button
              type="button"
              disabled={wait > 0 || pending}
              onClick={requestCode}
              className="text-blue underline disabled:text-muted disabled:no-underline"
            >
              {wait > 0 ? `Resend code in ${mmss}` : "Resend code"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setError("");
              }}
              className="text-blue underline"
            >
              Use a different email
            </button>
          </div>
          <p className="flex gap-2 rounded-xl bg-blue-tint p-3 text-sm text-blue-deep">
            <Icons.lock width={16} height={16} className="mt-0.5 shrink-0" />
            Unknown emails see the same message as invited ones, so nobody can test which addresses have accounts.
          </p>
        </form>
      )}
    </div>
  );
}
