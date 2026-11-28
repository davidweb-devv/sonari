import { House, Search, Library, User, Settings} from "lucide-react";
import { useRef, useState } from "react";
import { usePlayer } from "../store/playerStore";
import sonariSparkle from "../assets/sonari-sparkle.png";

const NAV_ITEMS = [
  { id: "home", label: "Home", Icon: House },
  { id: "search", label: "Search", Icon: Search },
  { id: "ai", label: "AI", isAi: true },
  { id: "library", label: "Library", Icon: Library },
  { id: "you", label: "You", Icon: User },
];

function Navigation({ activePage, setActivePage }) {
  const [expandedWidth, setExpandedWidth] = useState(224);
  const resizeStart = useRef(null);
  const isFullOpen = usePlayer(
    (state) => state.isFullPlayerOpen
  );

  function startSidebarResize(event) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    resizeStart.current = {
      startX: event.clientX,
      startWidth: expandedWidth,
    };
  }

  function resizeSidebar(event) {
    if (!resizeStart.current) return;

    const nextWidth =
      resizeStart.current.startWidth +
      event.clientX -
      resizeStart.current.startX;

    setExpandedWidth(Math.min(340, Math.max(176, nextWidth)));
  }

  function stopSidebarResize() {
    resizeStart.current = null;
  }

  function handleResizeKeys(event) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      return;
    }

    event.preventDefault();

    const change = event.key === "ArrowRight" ? 16 : -16;

    setExpandedWidth((width) =>
      Math.min(340, Math.max(176, width + change))
    );
  }

  return (
    <>
      <aside
        className={`desktop-sidebar${isFullOpen ? " hidden" : ""}`}
        style={{
          "--sidebar-expanded-width": `${expandedWidth}px`,
        }}
        aria-label="Main navigation"
        inert={isFullOpen}
      >
        <img
          className="sidebar-logo"
          src={sonariSparkle}
          alt="Sonari"
        />

        <nav className="sidebar-links" aria-label="Main">
          {NAV_ITEMS.map(({ id, label, Icon, isAi }) => {
            const classes = [
              "sidebar-link",
              isAi ? "ai-nav" : "",
              activePage === id ? "active" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <button
                key={id}
                type="button"
                className={classes}
                aria-current={
                  activePage === id ? "page" : undefined
                }
                onClick={() => setActivePage(id)}
              >
                {isAi ? (
                  <span
                    className="nav-icon sonari-sparkle"
                    aria-hidden="true"
                  >
                    ✦
                  </span>
                ) : (
                  <Icon
                    className="nav-icon"
                    aria-hidden="true"
                  />
                )}
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <button 
          className= {`sidebar-link ${
            activePage === "settings" ? "active" :""
          }`}
          onClick={() => setActivePage("settings")}
          >
            <Settings className= "nav-icon" />
            <span>Settings</span>
          </button>
        </div>

        <button
          className="sidebar-resize-handle"
          type="button"
          role="separator"
          aria-label="Resize navigation sidebar"
          aria-orientation="vertical"
          aria-valuemin={176}
          aria-valuemax={340}
          aria-valuenow={expandedWidth}
          onPointerDown={startSidebarResize}
          onPointerMove={resizeSidebar}
          onPointerUp={stopSidebarResize}
          onPointerCancel={stopSidebarResize}
          onKeyDown={handleResizeKeys}
        />
      </aside>

      <nav
        className={
          isFullOpen ? "bottom-nav hidden" : "bottom-nav"
        }
        aria-label="Main"
        inert={isFullOpen}
      >
        {NAV_ITEMS.map(({ id, label, Icon, isAi }) => {
          const classes = [
            isAi ? "ai-nav" : "",
            activePage === id ? "active" : "",
          ]
            .filter(Boolean)
            .join(" ");

          return (
            <button
              key={id}
              type="button"
              className={classes || undefined}
              aria-current={
                activePage === id ? "page" : undefined
              }
              onClick={() => setActivePage(id)}
            >
              {isAi ? (
                <span
                  className="nav-icon sonari-sparkle"
                  aria-hidden="true"
                >
                  ✦
                </span>
              ) : (
                <Icon
                  className="nav-icon"
                  aria-hidden="true"
                />
              )}
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

export default Navigation;