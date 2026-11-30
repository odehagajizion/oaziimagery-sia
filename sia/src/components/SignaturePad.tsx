"use client";

import { useEffect, useRef, useState } from "react";

// Draw with a finger, pen or mouse. The signature is kept as SVG path data
// in a fixed 600 x 200 space, so it is sharp in the PDF and small to store.
const W = 600, H = 200;

export function SignaturePad({ onChange, label }: { onChange: (path: string) => void; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<[number, number][][]>([]);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  const toPath = () =>
    strokes.current
      .filter((s) => s.length > 1)
      .map((s) => s.map(([x, y], i) => `${i ? "L" : "M"}${Math.round(x)} ${Math.round(y)}`).join(" "))
      .join(" ");

  const redraw = () => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#2B2D2F";
    for (const s of strokes.current) {
      ctx.beginPath();
      s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  };

  useEffect(redraw, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };

  return (
    <div>
      <div className="relative rounded-2xl border-2 border-dashed border-blue bg-white">
        <canvas
          ref={canvas}
          width={W}
          height={H}
          aria-label={label}
          role="img"
          className="block h-40 w-full touch-none sm:h-44"
          onPointerDown={(e) => {
            // Keeps the stroke going if the finger leaves the box. Some
            // browsers refuse this for certain pointers; drawing still works.
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {}
            drawing.current = true;
            strokes.current.push([point(e)]);
          }}
          onPointerMove={(e) => {
            if (!drawing.current) return;
            strokes.current[strokes.current.length - 1]!.push(point(e));
            redraw();
          }}
          onPointerUp={() => {
            drawing.current = false;
            const path = toPath();
            setEmpty(!path);
            onChange(path);
          }}
        />
        {empty && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-muted">Draw your signature here</span>}
      </div>
      <button
        type="button"
        onClick={() => {
          strokes.current = [];
          redraw();
          setEmpty(true);
          onChange("");
        }}
        className="mt-2 text-sm text-blue underline"
      >
        Clear signature
      </button>
    </div>
  );
}
