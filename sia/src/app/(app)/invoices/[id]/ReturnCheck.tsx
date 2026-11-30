"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { confirmReturn } from "../actions";

// Back from Paystack: ask Paystack to confirm, a few times if needed.
export function ReturnCheck({ id, reference }: { id: string; reference: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("Confirming your payment with Paystack…");
  const tries = useRef(0);

  useEffect(() => {
    let stop = false;
    const check = async () => {
      const r = await confirmReturn(id, reference);
      if (stop) return;
      if (r.ok) {
        setMessage(r.message);
        router.replace(`/invoices/${id}`);
        router.refresh();
      } else if (++tries.current < 5) {
        setTimeout(check, 3000);
      } else {
        setMessage(r.message);
      }
    };
    check();
    return () => {
      stop = true;
    };
  }, [id, reference, router]);

  return (
    <p role="status" className="rounded-2xl bg-blue-tint px-5 py-4 font-medium text-blue-deep">
      {message}
    </p>
  );
}
