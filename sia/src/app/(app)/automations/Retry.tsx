"use client";

import { useState, useTransition } from "react";
import { retryEmail } from "./actions";

export function Retry({ id }: { id: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      <button
        disabled={pending}
        onClick={() => start(async () => setError((await retryEmail(id)).ok ? null : "Couldn't resend."))}
        className="text-sm font-semibold text-blue hover:underline disabled:opacity-50"
      >
        {pending ? "Resending…" : "Send again"}
      </button>
      {error && <span role="alert" className="text-sm text-red">{error}</span>}
    </span>
  );
}
