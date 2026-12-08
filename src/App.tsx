import { useEffect, useState } from "react";
import { MobileRuntime } from "./mobile";
import Prototype, { Studio } from "./Prototype";

const MOBILE_UA_RE =
  /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|MicroMessenger|QQ\//i;

function shouldRenderFullscreen(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  if (params.get("sim") === "1") return false;

  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const uaDataMobile = Boolean(
    typeof navigator !== "undefined" &&
      (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile,
  );
  const isMobileBrowser = MOBILE_UA_RE.test(ua) || uaDataMobile;
  const isNarrowViewport =
    window.innerWidth < 768 || window.matchMedia("(max-width: 767.98px)").matches;

  return isMobileBrowser || isNarrowViewport;
}

export default function App() {
  const [fullscreen, setFullscreen] = useState<boolean>(() => shouldRenderFullscreen());

  useEffect(() => {
    const update = () => setFullscreen(shouldRenderFullscreen());
    update();

    const mql = window.matchMedia("(max-width: 767.98px)");
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    mql.addEventListener("change", update);

    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      mql.removeEventListener("change", update);
    };
  }, []);

  if (fullscreen) {
    return <Studio />;
  }

  return (
    <MobileRuntime>
      <Prototype />
    </MobileRuntime>
  );
}
