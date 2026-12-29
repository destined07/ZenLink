import { useEffect } from "react";
import { routeTitle, useRoute } from "./lib/router";
import { LandingPage } from "./pages/LandingPage";
import { SetupPage } from "./pages/SetupPage";
import { EngineeringHome } from "./pages/EngineeringHome";
import { AppShell } from "./components/layout";
import { BenchmarkLab } from "./labs/BenchmarkLab";
import { TraceLab } from "./labs/TraceLab";
import { ProtocolLab } from "./labs/ProtocolLab";

export default function App() {
  const route = useRoute();

  useEffect(() => {
    document.title = routeTitle(route);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [route]);

  if (route === "/") return <LandingPage />;
  if (route === "/setup") return <SetupPage />;
  if (route === "/engineering") return <EngineeringHome route={route} />;
  if (route === "/engineering/benchmarks") {
    return <AppShell route={route} title="Benchmark Lab" hideTitle><BenchmarkLab /></AppShell>;
  }
  if (route === "/engineering/traces") {
    return <AppShell route={route} title="Trace Explorer" hideTitle><TraceLab /></AppShell>;
  }
  if (route === "/engineering/protocol") {
    return <AppShell route={route} title="Protocol Explorer" hideTitle><ProtocolLab /></AppShell>;
  }
  return <LandingPage />;
}
