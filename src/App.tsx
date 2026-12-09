import { MobileRuntime } from "./mobile";
import Prototype, { Studio } from "./Prototype";

function isSimulatorMode(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("sim") === "1";
}

export default function App() {
  if (isSimulatorMode()) {
    return (
      <MobileRuntime>
        <Prototype />
      </MobileRuntime>
    );
  }

  return <Studio />;
}
