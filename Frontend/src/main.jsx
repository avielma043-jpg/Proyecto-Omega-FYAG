
import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";


import "./styles.css";
import "./react-overrides.css";
import "./nielsen-quickfix.css";
import "./omega-visual-v2.css";   //version 2 de lo visual
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>
);
