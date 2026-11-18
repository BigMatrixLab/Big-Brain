"use client";

import { usePageTitle } from "@/shell/page-header";
import { NoAccess } from "@/shell/states";

export default function NoAccessPage() {
  usePageTitle("No access");
  return <NoAccess />;
}
