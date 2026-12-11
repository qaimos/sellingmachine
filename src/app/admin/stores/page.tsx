import { redirect } from "next/navigation";

export default function StoresRedirect() {
  redirect("/admin/settings");
}
