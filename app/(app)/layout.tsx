/**
 * Developer: Zakaria Tejjani
 * Email: zakaria.tejjani@gmail.com
 * Phone: +31682057991
 */

import { Suspense } from "react";
import { Backdrop } from "@/components/Backdrop";
import { SidebarView } from "@/components/Sidebar";
import { SidebarLoader } from "@/components/SidebarLoader";
import { Toaster } from "@/components/Toaster";

/** App shell: map backdrop, fixed sidebar, scrolling content column. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div
      className="app"
      style={{ position: "relative", height: "100vh", overflow: "hidden", background: "var(--bg)", color: "var(--text)" }}
    >
      <Backdrop soft />
      <div className="shell" style={{ position: "relative", height: "100%", display: "flex", gap: 16, padding: 16 }}>
        <Suspense fallback={<SidebarView pathname={null} />}>
          <SidebarLoader />
        </Suspense>
        <main
          style={{
            flex: "1 1 auto",
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            gap: 16,
            overflow: "auto",
            padding: "0 4px 8px 0",
          }}
        >
          {children}
        </main>
      </div>
      <Toaster />
    </div>
  );
}
