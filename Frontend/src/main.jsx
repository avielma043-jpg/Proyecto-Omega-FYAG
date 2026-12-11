
import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, matchPath, useLocation } from "react-router-dom";
import App from "./App.jsx";
import PortalPublico from "./PortalPublico.jsx";

function Entrada() {
  const { pathname } = useLocation();
  return pathname === "/" || matchPath("/solicitar", pathname) ? <PortalPublico /> : <App />;
}


import "./styles.css";
import "./react-overrides.css";
import "./nielsen-quickfix.css";
import "./omega-visual-v2.css";   //version 2 de lo visual
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <Entrada />
  </BrowserRouter>
);
