import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App.tsx";
import { AppErrorBoundary } from "./components/errors/app-error-boundary.tsx";
import { Provider } from "./provider.tsx";
import "@/styles/global.css";

const themeKey = "heroui-theme";

try {
  localStorage.setItem(themeKey, "dark");
} catch {
  // Ignore storage failures; theme class still applies.
}

document.documentElement.classList.remove("light");
document.documentElement.classList.add("dark");

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <Provider>
        <App />
      </Provider>
    </AppErrorBoundary>
  </React.StrictMode>,
);
