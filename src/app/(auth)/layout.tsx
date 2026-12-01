import Image from "next/image";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-5 pb-10 pt-12">
        <div className="mb-8 flex flex-col items-center gap-3">
          <Image
            src="/brand/isotipo.svg"
            alt="Salud Vital"
            width={56}
            height={56}
            priority
          />
          <div className="text-center">
            <p className="font-display text-[20px] font-bold text-navy">Salud Vital</p>
            <p className="sv-label text-muted">Unidad de atención médica</p>
          </div>
        </div>
        {children}
      </main>
      <footer className="pb-6 text-center text-[11px] text-muted">
        Tus datos de salud están protegidos conforme a la LFPDPPP.
      </footer>
    </div>
  );
}
