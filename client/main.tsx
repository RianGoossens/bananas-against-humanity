import "@fontsource/titan-one/latin-400.css";
import "@fontsource-variable/nunito";
import { createRoot } from "react-dom/client";
import { Phone } from "./phone.tsx";
import { Screen } from "./screen.tsx";

const onLaptop = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
if (location.pathname !== "/speel" && !onLaptop) {
  location.replace("/speel"); // phones that typed the bare address
} else {
  createRoot(document.getElementById("root")!).render(location.pathname === "/speel" ? <Phone /> : <Screen />);
}
