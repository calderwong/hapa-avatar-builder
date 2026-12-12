import { memo, useEffect, useState } from "react";
import { Activity, Download, Droplets, RefreshCw } from "lucide-react";
import { palette, percentages, profile } from "../../packages/card-mana/index.js";
import { publicBuildWeekDemoRequested } from "../domain/public-demo-runtime.js";
import "./CardManaPanel.css";

const apiRoot = globalThis.window?.hapaAvatarBuilder?.apiBase ||
  (["5177", "5178"].includes(globalThis.location?.port) ? "http://127.0.0.1:8787" : "");
const demo = publicBuildWeekDemoRequested({ forced: import.meta.env?.VITE_PUBLIC_BUILD_WEEK_DEMO === "1" });
const saved = new EventTarget();
const waits = [1000, 2000, 4000];
const captions = {
  loading: "Reading…", ready: "Measured", pending: "Queued", unavailable: "Unavailable",
  error: "Needs attention", stale: "Outdated", offline: "Offline"
};
const reasons = {
  "no-still": "This card has no still artwork to measure.",
  "file-missing": "The saved artwork could not be found.",
  "not-indexed": "This card has no indexed profile yet.",
  "recipe-changed": "The artwork needs a new measurement.",
  "no-local-art": "A local copy of the artwork is required.",
  "external-unmounted": "The artwork’s storage drive is offline.",
  "outside-media-roots": "This artwork is outside the local media library.",
  "image-decode-failed": "Builder could not decode this image.",
  "size-limit": "The artwork exceeds the analysis size limit.",
  "source-changed": "The artwork changed during analysis."
};
const number = n => Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString() : "—";
const timestamp = value => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : "—";
const label = id => id[0].toUpperCase() + id.slice(1);

// Local UI invalidation only. The owner queues analysis independently of this view.
export function notifyManaSaved(...kinds) {
  for (const kind of kinds) saved.dispatchEvent(new Event(kind));
}

function share(measurement, formatted, id) {
  const n = measurement.weights[id];
  if (n === 0) return "0%";
  if (n === measurement.denominator) return "100%";
  const value = formatted[id];
  const decimals = value.length - value.indexOf(".") - 1;
  if (Number(value) === 0) return "<0." + "0".repeat(decimals - 1) + "1%";
  if (Number(value) === 100) return ">99." + "9".repeat(decimals) + "%";
  return value + "%";
}

function Spectrum({ measurement }) {
  const pct = percentages(measurement, 3);
  return <>
    <div className="cm-spectrum" aria-hidden="true">
      {palette.map(({ id, hex }) => (
        <i key={id} style={{ width: measurement.ratios[id] * 100 + "%", background: hex }} />
      ))}
    </div>
    <div className="cm-mix">
      {palette.map(({ id, hex, dao }) => (
        <div key={id} className="cm-channel" title={label(id) + " · " + dao + " · " + hex}>
          <i style={{ background: hex }} aria-hidden="true" />
          <span>{label(id)}</span><b>{share(measurement, pct, id)}</b>
        </div>
      ))}
    </div>
  </>;
}

function Receipt({ result, cardId, kind }) {
  const { profile: p, digest, durationMs, analyzedAt, telemetry: t } = result;
  const pct = p && percentages(p, 10);
  return <details className="cm-receipt">
    <summary>
      <span>{p ? "Exact ratios & run" : "Run details"}</span>
      {t && <span><Activity size={12} /> {t.running ? "Running · " : ""}{number(t.ready)} / {number(t.total)} ready</span>}
    </summary>
    {p && <>
      <div className="cm-copy">Each weight divided by {p.denominator} gives its exact share. Applications choose their own units.</div>
      <div className="cm-table" role="table" aria-label="Exact mana ratios">
        <div role="row"><span role="columnheader">Color</span><span role="columnheader">Share</span><span role="columnheader">Weight</span></div>
        {palette.map(({ id }) => (
          <div key={id} role="row">
            <span role="rowheader">{label(id)}</span>
            <span role="cell">{share(p, pct, id)}</span>
            <span role="cell">{p.weights[id]}</span>
          </div>
        ))}
      </div>
      <div className="cm-facts">
        <div>{p.width} × {p.height} · {number(p.visible)} visible pixels</div>
        <div>{p.recipe}{p.format && " · " + p.format.toUpperCase()}</div>
        {digest && <div className="cm-hash">SHA-256 {digest}</div>}
        <div>{timestamp(analyzedAt)}{Number.isFinite(durationMs) && " · " + durationMs.toLocaleString() + " ms"}</div>
      </div>
      <a className="cm-download"
        href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify({kind, cardId, digest, analyzedAt, profile:p}, null, 2))}
        download={"mana-" + String(cardId).replace(/[^\w.-]/g, "-").slice(0,80) + ".json"}>
        <Download size={13} /> Save exact profile
      </a>
    </>}
    {t && <div className="cm-facts" aria-label="Card mana library telemetry">
      <b>Library · {number(t.uniqueImages)} distinct images</b>
      <div>{number(t.pending)} pending · {number(t.unavailable)} unavailable · {number(t.error)} errors{t.stale > 0 && " · " + number(t.stale) + " outdated"}</div>
      {t.run && <>
        <b>Run {t.run.id} · {t.run.state}</b>
        <div>{number(t.run.checked)} / {number(t.run.planned)} checked · {number(t.run.measured)} measured · {number(t.run.reused)} reused</div>
      </>}
      <div>Updated {timestamp(t.updatedAt)}</div>
    </div>}
  </details>;
}

function Measurement({ kind, cardId, artwork, apiBase }) {
  const [result, setResult] = useState({status:"loading"});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer, timeout;
    const refresh = () => setVersion(n => n+1);
    const params = new URLSearchParams({kind, id:cardId});
    const url = apiBase.replace(/\/+$/, "") + "/api/card-mana?" + params;
    async function read(attempt) {
      if (attempt && document.hidden) return;
      timeout = setTimeout(() => controller.abort("timeout"), 15000);
      try {
        const response = await fetch(url, { signal:controller.signal, cache:"no-store" });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!Object.hasOwn(captions, data?.status) || (!response.ok && data.status === "ready")) throw Error();
        const measurement = data.status === "ready"
          ? {...profile(data.profile), format:data.profile.format, decoder:data.profile.decoder} : null;
        setResult({...data, profile:measurement});
        if (data.status === "pending" && attempt < waits.length) {
          timer = setTimeout(() => read(attempt + 1), waits[attempt]);
        }
      } catch {
        if (!controller.signal.aborted || controller.signal.reason === "timeout") {
          setResult({status:"offline", reason:"The mana profile could not be read. Refresh when Builder is ready."});
        }
      } finally { clearTimeout(timeout); }
    }
    setResult({status:"loading"});
    saved.addEventListener(kind, refresh);
    read(0);
    return () => {
      saved.removeEventListener(kind, refresh);
      clearTimeout(timer);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [kind, cardId, artwork, apiBase, version]);

  return <Readout kind={kind} cardId={cardId} result={result} refresh={() => setVersion(n => n + 1)} />;
}

function Readout({kind, cardId, result, refresh}) {
  const {status, reason, profile:p, telemetry} = result;
  return <div className="card-mana" data-status={status} data-kind={kind} role="group" aria-label="Artwork mana">
    <div className="cm-head">
      <b><Droplets size={14} /> Artwork mana</b>
      <span role="status">{captions[status]}</span>
      {refresh && <button type="button" disabled={status === "loading"} title="Refresh mana profile" aria-label="Refresh mana profile"
        onClick={refresh}><RefreshCw size={13} /></button>}
    </div>
    {p && <Spectrum measurement={p} />}
    {!p && status !== "loading" && <div className="cm-copy">
      {status === "pending" ? "Waiting for the artwork to be measured." :
        reasons[reason] || reason?.replaceAll("-", " ") || "No measured artwork yet."}
    </div>}
    {(p || telemetry) && <Receipt result={result} cardId={cardId} kind={kind} />}
  </div>;
}

const CardManaPanel = memo(function CardManaPanel({kind, cardId, artwork, apiBase = apiRoot, snapshot}) {
  if (demo || !kind || !cardId) return null;
  // Local exports pass a validated snapshot. No network effect or refresh timer is mounted.
  if (snapshot) return <Readout kind={kind} cardId={cardId} result={snapshot} />;
  return <Measurement key={kind + ":" + cardId} kind={kind} cardId={cardId} artwork={artwork} apiBase={apiBase} />;
});
export default CardManaPanel;

// Draw wraps several independent catalogs. Item cards also have tarot subtypes,
// so use the original source and ID, never just the visible card type.
export function DrawCardMana({ card, apiBase }) {
  const { id, sourceKind } = card;
  if (!id || ["camera", "roomlet-participant", "webcam-invite", "phone", "dropped-media", "webcam-capture"].includes(sourceKind)) return null;
  let kind = "item", cardId = id;
  if (["tarot-library", "tarot-draw-forge", "tarot-draw-scene", "tarot-krea2-image-edit", "tarot-stargate-context"].includes(sourceKind)) {
    kind = "tarot";
  } else if (sourceKind === "avatar" && id.startsWith("avatar-tarot-")) {
    kind = "avatar-tarot";
    cardId = id.slice("avatar-tarot-".length);
  } else if (sourceKind === "song" && (card.sourceSongId || id.startsWith("song-card-"))) {
    kind = "song";
    cardId = card.sourceSongId || id.slice("song-card-".length);
  } else if (sourceKind === "echo-reference-atlas") {
    kind = "reference";
    cardId = card.referenceCardId || id.replace(/^tarot-reference:/, "");
  }
  return <CardManaPanel kind={kind} cardId={cardId} apiBase={apiBase}
    artwork={card.highResImageUri || card.imageUri || card.posterUri} />;
}
