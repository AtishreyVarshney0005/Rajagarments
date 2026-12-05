import React from "react";
import { createRoot } from "react-dom/client";
import logo from "./assets/logo.jpeg";
import App from "./App.jsx";

document.querySelector('link[rel="icon"]').href = logo;

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
