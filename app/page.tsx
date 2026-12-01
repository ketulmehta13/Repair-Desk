import { redirect } from "next/navigation";
import { homePathFor } from "@/lib/access";
import { getCurrentUser } from "@/lib/authz";

// "/" has no UI of its own: send each role to its home, or to login.
export default async function RootPage() {
  const user = await getCurrentUser();
  redirect(user ? homePathFor(user.role) : "/login");
}
