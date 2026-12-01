import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import Resume from "./pages/Resume";
import Blog from "./pages/Blog";
import Post from "./pages/Post";
import Tag from "./pages/Tag";
import Studio from "./pages/Studio";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/resume" element={<Resume />} />
        <Route path="/blog" element={<Blog />} />
        <Route path="/blog/tag/:tag" element={<Tag />} />
        <Route path="/blog/:slug" element={<Post />} />
        <Route path="/studio" element={<Studio />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>
);
