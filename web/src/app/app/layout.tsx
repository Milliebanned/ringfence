import type { ReactNode } from "react";
import { Header } from "@/components/Header";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell">
      <Header />
      {children}
    </div>
  );
}
