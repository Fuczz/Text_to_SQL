import type { ReactNode } from "react";

export default function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="card grid overflow-hidden lg:min-h-150 lg:grid-cols-2">
      <div className="relative hidden bg-[#c9051b] lg:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=1100&q=80&auto=format&fit=crop"
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full object-cover"
        />
      </div>
      <div className="mx-auto w-full max-w-110 self-center p-5 py-8 sm:p-8">
        <h1 className="mb-5 text-2xl font-bold">{title}</h1>
        {children}
      </div>
    </div>
  );
}
