import { useAuth } from "./store/authStore";
import { useEffect, useLayoutEffect } from "react";
import {
  Routes,
  Route,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { Settings as SettingsIcon } from "lucide-react";
import sonariSparkle from "./assets/sonari-sparkle.png";

import Navigation from "./components/Navigation";
import Home from "./components/Home";
import Search from "./components/Search";
import Library from "./components/Library";
import You from "./components/You";
import Settings from "./components/Settings";
import ComingSoon from "./components/ComingSoon";
import MiniPlayer from "./components/MiniPlayer";
import FullPlayer from "./components/FullPlayer";
import AudioEngine from "./components/AudioEngine";
import AiPage from "./components/AiPage";
import Artist from "./pages/Artist";
import { usePlayer } from "./store/playerStore";
import SparkleLoader from "./components/SparkleLoader";

function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return null;
}

function App() {
  const initAuth = useAuth((state) => state.initAuth);
  const authLoading = useAuth((state) => state.loading);

  useEffect(() => {
    if (typeof initAuth === "function") {
      initAuth();
    }
  }, [initAuth]);

  const navigate = useNavigate();
  const location = useLocation();
  const closeFull = usePlayer((state) => state.closeFull);
  const isFullPlayerOpen = usePlayer(
    (state) => state.isFullPlayerOpen
  );

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = "dark";
  }, []);

  function navigateTo(page) {
    closeFull();

    const paths = {
      home: "/",
      search: "/search",
      ai: "/ai",
      library: "/library",
      you: "/you",
      settings: "/settings",
    };

    navigate(paths[page] || "/");
  }

  const activePage =
    location.pathname.startsWith("/artist/")
      ? "search"
      : location.pathname === "/"
        ? "home"
        : location.pathname.split("/")[1];

  const hasMainNavigation = [
    "/",
    "/search",
    "/ai",
    "/library",
    "/you",
  ].includes(location.pathname);

  return (
    <div className="app">
      <ScrollToTop />

      {authLoading && <SparkleLoader fullscreen label="Loading Sonari" />}

      <div className="app-shell">
        <Navigation
          activePage={activePage}
          setActivePage={navigateTo}
        />

        <div className="app-main">
          {hasMainNavigation && (
            <header className="app-header">
              <img
                className="app-logo"
                src={sonariSparkle}
                alt="Sonari"
              />

              <div className="header-actions">
                <button
                  className="theme-toggle"
                  type="button"
                  onClick={() => navigateTo("settings")}
                  aria-label="Settings"
                  title="Settings"
                >
                  <SettingsIcon size={18} />
                </button>
              </div>
            </header>
          )}

          <div
            className={`page-transition${
  location.pathname.startsWith("/artist/")
    ? " artist-route"
    : ""
}`}
          >
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/search" element={<Search />} />
              <Route
                path="/artist/:artistId"
                element={<Artist />}
              />
              <Route path="/library" element={<Library />} />
              <Route path="/you" element={<You />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/ai" element={<AiPage />} />
              <Route
                path="*"
                element={<ComingSoon title="Page not found" />}
              />
            </Routes>
          </div>

          {!isFullPlayerOpen && <MiniPlayer />}
        </div>
      </div>

      <AudioEngine />
      {isFullPlayerOpen && <FullPlayer />}
    </div>
  );
}

export default App;