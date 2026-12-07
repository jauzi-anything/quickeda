"use client";

import { Dashboard } from "../components/Dashboard";
import { Landing } from "../components/upload/Landing";
import { Loading } from "../components/upload/Loading";
import { SheetPicker } from "../components/upload/SheetPicker";
import { useApp } from "../stores/app";

export default function Page() {
  const status = useApp((s) => s.status);
  if (status === "loading") return <Loading />;
  if (status === "sheets") return <SheetPicker />;
  if (status === "ready") return <Dashboard />;
  return <Landing />;
}
