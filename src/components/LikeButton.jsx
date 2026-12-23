import { useState } from "react";
import { Heart } from "lucide-react";
import { useToast } from "../store/toastStore";

export default function LikeButton({ liked, onToggle, size = 22 }) {
  const [pop, setPop] = useState(false);
  const showToast = useToast((s) => s.show);

  function handleClick(e) {
    e.stopPropagation();
    if (!liked) {
      setPop(true);
      navigator.vibrate?.(10);
    }
    showToast(liked ? "Removed from Liked Songs" : "Added to Liked Songs");
    onToggle();
  }

  function handleAnimationEnd(e) {
    if (e.animationName === "like-ring") setPop(false);
  }

  return (
    <button
      type="button"
      className={`like-btn${liked ? " is-liked" : ""}${pop ? " is-popping" : ""}`}
      onClick={handleClick}
      onAnimationEnd={handleAnimationEnd}
      aria-pressed={liked}
      aria-label={liked ? "Remove from liked songs" : "Add to liked songs"}
    >
      <Heart size={size} fill={liked ? "currentColor" : "none"} />
    </button>
  );
}