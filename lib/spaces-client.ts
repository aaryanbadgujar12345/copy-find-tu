"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { ScenePoint } from "@/data/types";
import { inScene, sceneOf, useNav } from "./navigation";

// --- Favourites, kept on this device

const FAV_KEY = "find-tu:favourite-spaces";
let favourites: Set<string> | null = null;
const favListeners = new Set<() => void>();
const EMPTY = new Set<string>();

function readFavourites(): Set<string> {
  if (favourites) return favourites;
  try {
    favourites = new Set(JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]"));
  } catch {
    favourites = new Set();
  }
  return favourites;
}

export function toggleFavourite(id: string) {
  const next = new Set(readFavourites());
  if (next.has(id)) next.delete(id);
  else next.add(id);
  favourites = next;
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify([...next]));
  } catch {}
  favListeners.forEach((l) => l());
}

export function useFavourites(): Set<string> {
  return useSyncExternalStore(
    (l) => {
      favListeners.add(l);
      return () => favListeners.delete(l);
    },
    readFavourites,
    () => EMPTY,
  );
}

// --- Where the student is, for distances

export function useYou() {
  const navPosition = useNav((nav) => nav.position);
  const [fix, setFix] = useState<ScenePoint | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "off">("idle");
  const raw = navPosition ? sceneOf(navPosition) : fix;
  const you = raw && inScene(raw) ? raw : null;
  // Use a fix the browser already allows, without asking.
  useEffect(() => {
    let live = true;
    void navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((p) => {
        if (p.state === "granted" && live) locate();
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  function locate() {
    if (!("geolocation" in navigator)) return setState("off");
    setState("busy");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setFix(sceneOf({ lat: p.coords.latitude, lon: p.coords.longitude }));
        setState("idle");
      },
      () => setState("off"),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  }
  return { you, locate, state };
}
