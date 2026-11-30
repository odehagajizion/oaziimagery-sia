"use client";

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="inline-flex h-10 items-center rounded-xl border border-line-2 bg-white px-4 text-sm font-semibold hover:border-ink print:hidden">
      Print or save as PDF
    </button>
  );
}
