"use client";

import { useState, useTransition } from "react";
import { generateAgreement, type Result } from "../../agreements/actions";

export function PrepareAgreement({ projectId }: { projectId: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[15px] text-body">The client accepted the proposal. Prepare the service agreement from the clause templates, check it, then sign and send.</p>
      <button
        onClick={() => start(async () => setResult(await generateAgreement(projectId)))}
        disabled={pending}
        className="self-start rounded-xl bg-blue px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? "Preparing…" : "Prepare agreement"}
      </button>
      {result && !result.ok && <p role="alert" className="text-sm text-red">{result.message}</p>}
    </div>
  );
}
