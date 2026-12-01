import { homePathFor } from "@/lib/access";
import type { CurrentUser } from "@/lib/authz";
import { MobileNav } from "./mobile-nav";
import { Logo, SidebarContent } from "./sidebar";

export function AppShell({ user, children }: { user: CurrentUser; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r bg-sidebar lg:block">
        <SidebarContent user={user} />
      </aside>

      <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b bg-card px-4 lg:hidden">
        <Logo href={homePathFor(user.role)} />
        <MobileNav>
          <SidebarContent user={user} />
        </MobileNav>
      </header>

      <main className="lg:pl-60">
        <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</div>
      </main>
    </div>
  );
}
