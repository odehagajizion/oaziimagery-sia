import type { Metadata } from "next";
import { MarkTile } from "@/components/Mark";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="min-h-screen grid lg:grid-cols-2">
      <section className="bg-blue text-white flex flex-col justify-between gap-10 p-8 lg:p-16">
        <div className="flex items-center gap-3">
          <MarkTile size={48} />
          <div className="leading-tight">
            <div className="font-bold text-lg">OAZI IMAGERY SIA</div>
            <div className="text-sm text-blue-tint">Service Intelligence Architecture</div>
          </div>
        </div>
        <div className="max-w-md">
          <h1 className="text-4xl lg:text-5xl font-bold tracking-tight leading-[1.05]">
            Your project,
            <br />
            in one place.
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-blue-tint">
            Agreements, payments, schedules, messages and every delivery link, from first call to final impact report.
          </p>
        </div>
        <p className="text-sm text-blue-tint">For OAZI clients and partners. Access is by invitation only.</p>
      </section>
      <section className="flex items-center justify-center p-6 lg:p-16">
        <SignInForm />
      </section>
    </main>
  );
}
