// Small, unobtrusive launch feedback: a sync line in the sidebar and an update banner above the page.
import { useEffect, useState } from "react";
import { launchStatus, onLaunchStatus } from "../services/launch";
import { installUpdate, onUpdateState, updateState } from "../services/updates";
import { timeAgo } from "../services/format";
import { Icon } from "../components/Icon";

export function SyncStatus() {
  const [s, setS] = useState(launchStatus());
  useEffect(() => onLaunchStatus(setS), []);
  if (!s.text) return null;
  return (
    <div className="sync-status" title={s.at ? `Last update ${timeAgo(s.at)}` : undefined}>
      {s.busy ? <span className="spinner spinner--sm" /> : <Icon name="check" size={13} />}
      <span>{s.text}</span>
    </div>
  );
}

export function UpdateBanner() {
  const [s, setS] = useState(updateState());
  const [hidden, setHidden] = useState(false);
  useEffect(() => onUpdateState(setS), []);
  if (hidden || (s.status !== "available" && s.status !== "downloading")) return null;
  return (
    <div className="update-banner">
      <Icon name="refresh" size={16} />
      {s.status === "available" ? (
        <>
          <span><strong>DotsSkinSync {s.version}</strong> is available.</span>
          <button className="btn btn--primary" onClick={() => installUpdate()}>Update now</button>
          <button className="btn btn--ghost" onClick={() => setHidden(true)}>Later</button>
        </>
      ) : (
        <span>Downloading DotsSkinSync {s.version}{s.percent !== null ? ` · ${s.percent}%` : "…"} The app restarts when it is installed.</span>
      )}
    </div>
  );
}
