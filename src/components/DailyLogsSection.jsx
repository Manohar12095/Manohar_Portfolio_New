import { Link } from "react-router-dom";
import { CalendarDays, ArrowRight, Sparkles } from "lucide-react";

export default function DailyLogsSection() {
  return (
    <section id="dailylogs" className="section container dailylogs-section">
      <div className="dailylogs-cta-card">
        <div className="dailylogs-cta-copy">
          <span className="dailylogs-kicker">
            <CalendarDays size={15} aria-hidden="true" /> Daily Progress &amp; In-Net Calendar
          </span>
          <h2>Daily Logs</h2>
          <p className="body">
            Follow my day-to-day engineering work, milestones, achievements, uploaded photos &amp;
            videos, and scheduled events synced directly with In-Net Calendar.
          </p>
        </div>

        <div className="dailylogs-cta-actions">
          <Link to="/dailylog" className="btn btn-primary dailylogs-cta-btn">
            <Sparkles size={17} aria-hidden="true" />
            View My Daily Logs
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
