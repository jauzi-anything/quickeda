"use client";

import dynamic from "next/dynamic";
import { Landing } from "../components/upload/Landing";
import { Loading } from "../components/upload/Loading";
import { SheetPicker } from "../components/upload/SheetPicker";
import { useApp } from "../stores/app";

// The dashboard pulls in ECharts. Load it only once a file is being analysed, so
// the landing page stays light; the import starts as soon as loading begins.
const Dashboard = dynamic(() => import("../components/Dashboard").then((m) => m.Dashboard), {
  ssr: false,
  loading: () => <Loading />,
});
const preloadDashboard = () => void import("../components/Dashboard");

export default function Page() {
  const status = useApp((s) => s.status);
  if (status === "loading") {
    preloadDashboard();
    return <Loading />;
  }
  if (status === "sheets") return <SheetPicker />;
  if (status === "ready") return <Dashboard />;
  return <Landing />;
}
