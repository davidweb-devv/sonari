import sonariSparkle from "../assets/sonari-sparkle.png";

export default function SparkleLoader({
  size = 48,
  label = "Loading",
  fullscreen = false,
}) {
  return (
    <div
      className={`sparkle-loader${fullscreen ? " sparkle-loader--full" : ""}`}
      role="status"
      aria-live="polite"
    >
      <img
        className="sparkle-loader__mark"
        src={sonariSparkle}
        width={size}
        height={size}
        alt=""
      />
      <span className="sparkle-loader__label">{label}</span>
    </div>
  );
}