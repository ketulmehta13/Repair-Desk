import Link from "next/link";
import { LogOut, Wrench } from "lucide-react";
import { logout } from "@/app/(auth)/actions";
import { UserAvatar } from "@/components/common/user-avatar";
import { homePathFor } from "@/lib/access";
import type { CurrentUser } from "@/lib/authz";
import { SidebarNav } from "./sidebar-nav";

export function Logo({ href }: { href: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 px-1">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-card">
        <Wrench className="size-4" aria-hidden />
      </span>
      <span className="text-lg font-semibold tracking-tight text-foreground">RepairDesk</span>
    </Link>
  );
}

/** Sidebar body, shared by the desktop rail and the mobile drawer. */
export function SidebarContent({ user }: { user: CurrentUser }) {
  return (
    <div className="flex h-full flex-col gap-6 px-4 py-6">
      <Logo href={homePathFor(user.role)} />
      <div className="flex-1 overflow-y-auto">
        <SidebarNav role={user.role} />
      </div>
      <div className="flex items-center gap-3 border-t pt-5">
        <UserAvatar name={user.name} src={user.avatarUrl} className="size-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
          <p className="truncate text-sm text-muted-foreground">{user.role === "ADMIN" ? "Admin" : "Technician"}</p>
        </div>
        <form action={logout}>
          <button
            type="submit"
            aria-label="Log out"
            title="Log out"
            className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <LogOut className="size-5" aria-hidden />
          </button>
        </form>
      </div>
    </div>
  );
}
