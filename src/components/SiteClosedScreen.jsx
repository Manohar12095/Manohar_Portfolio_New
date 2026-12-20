import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useContent } from "../context/ContentContext";

const BALL_COUNT = 5;
const TARGET_BALL_INDEX = 4;
const REQUIRED_TAPS = 5;

export default function SiteClosedScreen() {
  const navigate = useNavigate();
  const { content } = useContent();
  const ball4TapsRef = useRef(0);
  const [activeBall, setActiveBall] = useState(null);
  const bounceTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (bounceTimerRef.current) clearTimeout(bounceTimerRef.current);
    };
  }, []);

  const headline =
    (content?.settings?.closedMessage || "").trim() || "The website is under working";

  const handleBallTap = (ballIndex) => {
    setActiveBall(ballIndex);
    if (bounceTimerRef.current) clearTimeout(bounceTimerRef.current);
    bounceTimerRef.current = setTimeout(() => setActiveBall(null), 320);

    if (ballIndex === TARGET_BALL_INDEX) {
      const nextTaps = ball4TapsRef.current + 1;
      if (nextTaps >= REQUIRED_TAPS) {
        ball4TapsRef.current = 0;
        navigate("/admin");
      } else {
        ball4TapsRef.current = nextTaps;
      }
    } else {
      ball4TapsRef.current = 0;
    }
  };

  return (
    <main className="site-closed-root" aria-live="polite">
      <div className="site-closed-aurora" aria-hidden="true" />

      <section className="site-closed-card">
        {/* Rich CSS 3D Orbiting & Prism Centerpiece */}
        <div className="site-closed-3d-stage" aria-hidden="true">
          <div className="site-closed-orbit orbit-outer">
            <span className="orbit-sat sat-1" />
          </div>
          <div className="site-closed-orbit orbit-mid">
            <span className="orbit-sat sat-2" />
          </div>
          <div className="site-closed-orbit orbit-inner" />
          <div className="site-closed-cube">
            <span className="cube-face face-front" />
            <span className="cube-face face-back" />
            <span className="cube-face face-left" />
            <span className="cube-face face-right" />
            <span className="cube-face face-top" />
            <span className="cube-face face-bottom" />
          </div>
        </div>

        <div className="site-closed-status-pill">
          <span className="site-closed-status-dot" aria-hidden="true" />
          <span>Scheduled Maintenance</span>
        </div>

        <h1 className="site-closed-title">{headline}</h1>
        <p className="site-closed-sub">
          {content?.site?.name || "S. Manohar"}&apos;s portfolio is currently being updated with new
          work and enhancements. Please check back shortly.
        </p>

        {/* 5 Interactive 3D Balls */}
        <div className="site-closed-balls" role="group" aria-label="Interactive orbs">
          {Array.from({ length: BALL_COUNT }, (_, i) => {
            const ballNumber = i + 1;
            const isBouncing = activeBall === ballNumber;
            return (
              <button
                key={ballNumber}
                type="button"
                data-ball-index={ballNumber}
                aria-label={`Interactive orb ${ballNumber}`}
                className={`site-closed-ball ball-${ballNumber}${isBouncing ? " is-tapped" : ""}`}
                onClick={() => handleBallTap(ballNumber)}
              >
                <span className="site-closed-ball-shine" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}
