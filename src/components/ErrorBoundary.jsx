import { Component } from "react";

/**
 * Reusable React Error Boundary so unexpected runtime errors inside a route
 * or admin tab show a recoverable UI instead of an empty blank screen.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error, info) {
    console.error("UI ErrorBoundary caught:", error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: "" });
    if (typeof this.props.onReset === "function") {
      this.props.onReset();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.title || "Something went wrong loading this view";
    return (
      <div
        role="alert"
        style={{
          margin: "24px auto",
          maxWidth: 640,
          padding: "28px 24px",
          borderRadius: 16,
          background: "rgba(255, 255, 255, 0.94)",
          color: "#0f172a",
          border: "1px solid rgba(239, 68, 68, 0.35)",
          boxShadow: "0 18px 45px rgba(15, 23, 42, 0.14)",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <h3 style={{ margin: "0 0 8px", fontSize: "1.15rem", color: "#b91c1c" }}>{title}</h3>
        <p style={{ margin: "0 0 16px", fontSize: "0.94rem", color: "#334155", wordBreak: "break-word" }}>
          {this.state.message}
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={this.handleReset}
            style={{
              padding: "9px 16px",
              borderRadius: 999,
              border: 0,
              background: "#2563eb",
              color: "#fff",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try Again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: "9px 16px",
              borderRadius: 999,
              border: "1px solid #cbd5e1",
              background: "#fff",
              color: "#0f172a",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Reload Page
          </button>
        </div>
      </div>
    );
  }
}
