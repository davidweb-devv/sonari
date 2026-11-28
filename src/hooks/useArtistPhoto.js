import { useEffect, useState } from "react";
import { getArtistPhoto } from "../services/musicService";

export function useArtistPhoto(name, fallback = "") {
  const [photo, setPhoto] = useState("");

  useEffect(() => {
    let active = true;

    setPhoto("");
    if (!name) return;

    getArtistPhoto(name).then((url) => {
      if (active) setPhoto(url);
    });

    // If the card unmounts before the answer arrives, ignore it.
    return () => {
      active = false;
    };
  }, [name]);

  return photo || fallback;
}