import type { ReactNode } from "react";

export function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#1f2a24] px-4 py-8">
      <div className="w-full max-w-md rounded-lg bg-[#f4f1ea] p-6 shadow-xl">
        <p className="text-xs uppercase tracking-[0.2em] text-teal-800">Infra Management Practice</p>
        <h1 className="mt-1 text-2xl font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}
