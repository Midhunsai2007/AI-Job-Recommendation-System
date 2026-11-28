import { useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Video,
} from "lucide-react";

let youtubeApiPromise = null;

function loadYouTubeIframeApi() {
  if (typeof window === "undefined") return Promise.reject(new Error("No window"));
  if (window.YT && typeof window.YT.Player === "function") {
    return Promise.resolve(window.YT);
  }
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevCallback === "function") prevCallback();
      resolve(window.YT);
    };

    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      document.head.appendChild(script);
    } else {
      const poll = setInterval(() => {
        if (window.YT && typeof window.YT.Player === "function") {
          clearInterval(poll);
          resolve(window.YT);
        }
      }, 150);
    }
  });

  return youtubeApiPromise;
}

/**
 * Clean in-page YouTube IFrame Player API wrapper.
 * - Never navigates or opens external YouTube tabs.
 * - Automatically fails over to the next embeddable video on embed errors (101/150/etc.).
 * - Reports playback completion to persist video progress.
 */
export default function YouTubeEmbedPlayer({
  videos = [],
  watchedVideos = [],
  youtubeConfigured = true,
  youtubeStatusMessage = "",
  onVideoWatched,
}) {
  const playerContainerId = useId().replace(/:/g, "_");
  const playerRef = useRef(null);
  const onWatchedRef = useRef(onVideoWatched);
  onWatchedRef.current = onVideoWatched;

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [failedIds, setFailedIds] = useState([]);
  const [playerState, setPlayerState] = useState("idle"); // idle | ready | playing | paused | ended
  const [failoverNotice, setFailoverNotice] = useState("");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const playableVideos = videos.filter((v) => !failedIds.includes(v.video_id));
  const activeVideo =
    playableVideos[Math.min(selectedIndex, Math.max(0, playableVideos.length - 1))] ||
    null;

  // Reset selected index cleanly if video list changes for a new skill/course
  useEffect(() => {
    setSelectedIndex(0);
    setFailedIds([]);
    setFailoverNotice("");
    setPlayerState("idle");
    setCurrentTime(0);
    setDuration(0);
  }, [videos]);

  useEffect(() => {
    if (!activeVideo?.video_id) return undefined;

    let cancelled = false;
    let timer = null;

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;

        if (playerRef.current) {
          try {
            playerRef.current.destroy();
          } catch {
            // ignore teardown races
          }
          playerRef.current = null;
        }

        playerRef.current = new YT.Player(playerContainerId, {
          videoId: activeVideo.video_id,
          width: "100%",
          height: "100%",
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            iv_load_policy: 3,
            fs: 1,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              setPlayerState("ready");
              const totalSec = event?.target?.getDuration?.() || 0;
              if (totalSec > 0) setDuration(totalSec);
            },
            onStateChange: (event) => {
              if (cancelled || !window.YT?.PlayerState) return;
              const st = event.data;
              if (st === window.YT.PlayerState.PLAYING) {
                setPlayerState("playing");
                const totalSec = event?.target?.getDuration?.() || 0;
                if (totalSec > 0) setDuration(totalSec);
              } else if (st === window.YT.PlayerState.PAUSED) {
                setPlayerState("paused");
              } else if (st === window.YT.PlayerState.ENDED) {
                setPlayerState("ended");
                if (onWatchedRef.current && activeVideo.video_id) {
                  onWatchedRef.current(activeVideo.video_id);
                }
              }
            },
            onError: () => {
              if (cancelled) return;
              const badId = activeVideo.video_id;
              setFailedIds((prev) => (prev.includes(badId) ? prev : [...prev, badId]));
              setSelectedIndex(0);
              setFailoverNotice(
                "The previous video did not permit embedding and was automatically replaced with the next verified lesson video."
              );
            },
          },
        });

        timer = setInterval(() => {
          const p = playerRef.current;
          if (!p || typeof p.getCurrentTime !== "function") return;
          try {
            const cur = p.getCurrentTime() || 0;
            const dur = p.getDuration() || 0;
            setCurrentTime(cur);
            if (dur > 0) setDuration(dur);
          } catch {
            // player might be resetting
          }
        }, 1000);
      })
      .catch(() => {
        setFailoverNotice("Could not load embedded player script in this environment.");
      });

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
    };
  }, [activeVideo?.video_id, playerContainerId]);

  const handleTogglePlay = () => {
    const p = playerRef.current;
    if (!p) return;
    if (playerState === "playing") {
      p.pauseVideo?.();
    } else {
      p.playVideo?.();
    }
  };

  const handleRestart = () => {
    const p = playerRef.current;
    if (!p) return;
    p.seekTo?.(0, true);
    p.playVideo?.();
  };

  const handleNextVideo = () => {
    if (playableVideos.length <= 1) return;
    setSelectedIndex((prev) => (prev + 1) % playableVideos.length);
  };

  const formatSeconds = (sec) => {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, "0")}`;
  };

  if (!youtubeConfigured || videos.length === 0) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-6 space-y-2">
        <div className="flex items-start gap-3">
          <Video className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-900">
              No Embeddable Video Lessons Available Right Now
            </h3>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {youtubeStatusMessage ||
                "Could not retrieve embeddable tutorial videos for this topic at the moment. You can study via Text Learning or refresh to retry."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!activeVideo) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center space-y-2">
        <AlertTriangle className="h-6 w-6 text-amber-600 mx-auto" />
        <p className="text-sm font-semibold text-slate-900">
          None of the returned videos permitted in-page embedding
        </p>
        <p className="text-xs text-slate-600">
          Use the Text Learning tab to study this skill and take the quiz, or refresh the course to fetch new embeddable videos.
        </p>
      </div>
    );
  }

  const isWatched = watchedVideos.includes(activeVideo.video_id);

  return (
    <div className="space-y-4">
      {failoverNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{failoverNotice}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Clean Embedded Player Column */}
        <div className="lg:col-span-8 space-y-3">
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950 shadow-sm">
            <div id={playerContainerId} className="w-full h-full" />
          </div>

          {/* Essential Playback Controls & Video Metadata */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                  Topic: {activeVideo.topic_title || activeVideo.topic || "Core Lesson"}
                </span>
                {activeVideo.duration && (
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Clock className="h-3 w-3" />
                    {activeVideo.duration}
                  </span>
                )}
                {activeVideo.channel_title && (
                  <span>By {activeVideo.channel_title}</span>
                )}
              </div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-1 truncate">
                {activeVideo.title}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {playerState === "playing" ? (
                  <>
                    <Pause className="h-3.5 w-3.5" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" /> Play
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restart
              </button>
              {playableVideos.length > 1 && (
                <button
                  type="button"
                  onClick={handleNextVideo}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <SkipForward className="h-3.5 w-3.5" /> Next
                </button>
              )}
              <button
                type="button"
                onClick={() => onVideoWatched && onVideoWatched(activeVideo.video_id)}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  isWatched
                    ? "bg-emerald-50 border border-emerald-200 text-emerald-700"
                    : "border border-slate-200 bg-stone-50 text-slate-700 hover:bg-stone-100"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isWatched ? "Watched" : "Mark Watched"}
              </button>
            </div>
          </div>

          {duration > 0 && (
            <div className="flex items-center justify-between text-xs text-slate-500 px-1">
              <span>In-page playback timer</span>
              <span>
                {formatSeconds(currentTime)} / {formatSeconds(duration)}
              </span>
            </div>
          )}
        </div>

        {/* Topic-organized Playlist (strictly inside Learning Page) */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-stone-50/70 p-4 space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Topic Video Lessons ({playableVideos.length})
          </h4>
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {playableVideos.map((vid, idx) => {
              const isCurrent = vid.video_id === activeVideo.video_id;
              const watched = watchedVideos.includes(vid.video_id);
              return (
                <button
                  key={vid.video_id}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`w-full text-left rounded-xl border p-3 transition-colors ${
                    isCurrent
                      ? "border-slate-900 bg-white shadow-sm"
                      : "border-slate-200/80 bg-white/70 hover:bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      {vid.topic_title || vid.topic || `Lesson ${idx + 1}`}
                    </span>
                    {watched && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs font-semibold text-slate-900 mt-1 line-clamp-2">
                    {vid.title}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mt-1.5">
                    <span>{vid.channel_title || "YouTube Lesson"}</span>
                    {vid.duration && <span>{vid.duration}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
