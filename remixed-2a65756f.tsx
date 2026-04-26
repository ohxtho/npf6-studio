import { useState, useEffect } from "react";

const SUPABASE_URL = "https://grcrswsphjteshzvuhyr.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdyY3Jzd3NwaGp0ZXNoenZ1aHlyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzcyMTI3NTksImV4cCI6MjA5Mjc4ODc1OX0.m1YFm6o-DuAcHmDJ2RbDEIKQKOPrjMdwk5HDvfMTvZQ";

async function sbFetch(path, options = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      "apikey": SUPABASE_KEY,
      "Authorization": `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      "Prefer": options.prefer || "return=representation",
      ...options.headers,
    },
    ...options,
  });
  if (!res.ok) return null;
  try { return await res.json(); } catch { return null; }
}

const OPEN_HOUR = 10;
const CLOSE_HOUR = 26;
const MAX_DURATION = 4;
const ADMIN_PASSWORD = "npf6admin";
const DAYS = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
const MONTHS = ["Jan", "Fév", "Mar", "Avr", "Mai", "Jun", "Jul", "Aoû", "Sep", "Oct", "Nov", "Déc"];
const TARIFS = { studio: { 1: 30, 2: 60, 3: 85, 4: 110 }, mix: 35, mastering: 15, pack: 100 };

function dk(date) { return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`; }
function fh(h) { return `${String(h % 24).padStart(2, "0")}h`; }
function isTaken(resas, date, hour) {
  const k = dk(date);
  return resas.some(r => r.date_key === k && hour >= r.start_hour && hour < r.start_hour + r.duration);
}
function canBook(resas, date, startHour, duration) {
  for (let h = startHour; h < startHour + duration; h++) if (isTaken(resas, date, h)) return false;
  return true;
}
function maxDur(resas, date, startHour) {
  let m = 0;
  for (let d = 1; d <= MAX_DURATION; d++) {
    if (startHour + d - 1 >= CLOSE_HOUR) break;
    if (d > 1 && isTaken(resas, date, startHour + d - 1)) break;
    m = d;
  }
  return m;
}
function getPrice(dur, mix, master) {
  if (dur >= 2 && mix && master) return TARIFS.pack + (dur - 2) * 30;
  let t = TARIFS.studio[dur] || dur * 30;
  if (mix) t += TARIFS.mix;
  if (master) t += TARIFS.mastering;
  return t;
}

const C = {
  bg: "#080808", surface: "#101010", surfaceAlt: "#141414", border: "#1e1e1e",
  accent: "#ff2a00", text: "#f0ece4", textDim: "#555", textMid: "#888",
  taken: "#180a0a", availHover: "#111a0f", green: "#22c55e", greenDim: "#0f2a1a",
};

export default function App() {
  const [resas, setResas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState("book");
  const [booking, setBooking] = useState({ date: new Date(), startHour: OPEN_HOUR, duration: 1, mix: false, master: false });
  const [form, setForm] = useState({ name: "", contact: "", note: "" });
  const [adminPass, setAdminPass] = useState("");
  const [adminOk, setAdminOk] = useState(false);
  const [adminErr, setAdminErr] = useState("");
  const [toast, setToast] = useState(null);
  const [showTarifs, setShowTarifs] = useState(false);

  const today = new Date();
  const hours = Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, i) => OPEN_HOUR + i);

  // Charger les réservations depuis Supabase
  async function loadResas() {
    setLoading(true);
    const data = await sbFetch("reservations?select=*&order=date_key,start_hour");
    if (data) setResas(data);
    setLoading(false);
  }

  useEffect(() => { loadResas(); }, []);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 3000); return () => clearTimeout(t); } }, [toast]);

  async function submitBooking() {
    if (!form.name.trim()) return;
    if (!booking.date) return;
    if (!canBook(resas, booking.date, booking.startHour, booking.duration)) {
      setToast({ type: "error", msg: "Créneau indisponible." }); return;
    }
    const prix = getPrice(booking.duration, booking.mix, booking.master);
    const services = ["Enregistrement"];
    if (booking.mix) services.push("Mix");
    if (booking.master) services.push("Mastering");

    const newResa = {
      name: form.name.trim(),
      contact: form.contact.trim(),
      note: form.note.trim(),
      date_key: dk(booking.date),
      date_label: `${DAYS[booking.date.getDay()]} ${booking.date.getDate()} ${MONTHS[booking.date.getMonth()]}`,
      start_hour: booking.startHour,
      duration: booking.duration,
      mix: booking.mix,
      master: booking.master,
      prix,
      services: services.join(" + "),
      status: "pending",
    };

    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/reservations`, {
        method: "POST",
        headers: {
          "apikey": SUPABASE_KEY,
          "Authorization": `Bearer ${SUPABASE_KEY}`,
          "Content-Type": "application/json",
          "Prefer": "return=representation",
        },
        body: JSON.stringify(newResa),
      });
      const text = await res.text();
      if (res.ok) {
        setToast({ type: "success", msg: `Réservation envoyée — ${prix}€ ✓` });
        setForm({ name: "", contact: "", note: "" });
        loadResas();
      } else {
        setToast({ type: "error", msg: `Erreur: ${text}` });
      }
    } catch(e) {
      setToast({ type: "error", msg: `Erreur: ${e.message}` });
    }
  }

  async function confirmResa(id) {
    await sbFetch(`reservations?id=eq.${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: "confirmed" }),
      prefer: "return=minimal",
    });
    loadResas();
  }

  async function deleteResa(id) {
    await sbFetch(`reservations?id=eq.${id}`, {
      method: "DELETE",
      prefer: "return=minimal",
    });
    loadResas();
  }

  const price = getPrice(booking.duration, booking.mix, booking.master);
  const mDur = booking.date ? maxDur(resas, booking.date, booking.startHour) : 4;

  const btn = (active, label, onClick) => (
    <button onClick={onClick} style={{
      padding: "5px 12px", fontSize: "10px", letterSpacing: "0.1em", textTransform: "uppercase",
      background: active ? C.accent : "transparent", color: active ? "#fff" : C.textMid,
      border: `1px solid ${active ? C.accent : C.border}`, borderRadius: "2px", cursor: "pointer", fontFamily: "inherit"
    }}>{label}</button>
  );

  const inp = (ph, val, onChange, type = "text") => (
    <input type={type} style={{
      width: "100%", padding: "11px 13px", background: C.surface, border: `1px solid ${C.border}`,
      color: C.text, fontSize: "13px", fontFamily: "inherit", borderRadius: "2px", marginBottom: "10px",
      boxSizing: "border-box", outline: "none"
    }} placeholder={ph} value={val} onChange={onChange} />
  );

  return (
    <div style={{ minHeight: "100vh", background: C.bg, color: C.text, fontFamily: "'DM Mono', 'Courier New', monospace" }}>
      <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&display=swap" rel="stylesheet" />

      {/* HEADER */}
      <header style={{ borderBottom: `1px solid ${C.border}`, padding: "14px 20px", background: C.bg, display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: "16px", fontWeight: "700", color: C.text, letterSpacing: "0.08em" }}>NPF6</span>
          <span style={{ fontSize: "10px", color: C.textMid, letterSpacing: "0.2em", textTransform: "uppercase" }}>Studio</span>
        </div>
        <div style={{ display: "flex", justifyContent: "center" }}>
          <video src="https://i.imgur.com/Huqc676.mp4" autoPlay loop muted playsInline
            style={{ height: "70px", width: "auto", objectFit: "contain" }}
            onError={e => { e.target.style.display = "none"; e.target.nextSibling.style.display = "block"; }} />
          <img src="https://i.imgur.com/gLdPMeT.gif" alt="NPF6" style={{ height: "70px", width: "auto", objectFit: "contain", display: "none" }} />
        </div>
        <nav style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
          {btn(showTarifs, "Tarifs", () => { setShowTarifs(!showTarifs); })}
          {btn(view === "book" && !showTarifs, "Réservations", () => { setView("book"); setShowTarifs(false); })}
          {btn(view === "admin" && !showTarifs, "Admin", () => { setView("admin"); setShowTarifs(false); })}
        </nav>
      </header>

      <main style={{ padding: "20px", maxWidth: "1200px", margin: "0 auto" }}>

        {/* TARIFS */}
        {showTarifs && (
          <div style={{ maxWidth: "480px" }}>
            <div style={{ fontSize: "11px", color: C.textDim, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: "20px" }}>— Nos tarifs</div>
            {[
              { label: "Enregistrement", detail: "1h", price: "30€" },
              { label: "Enregistrement", detail: "2h", price: "60€" },
              { label: "Enregistrement", detail: "3h", price: "85€" },
              { label: "Enregistrement", detail: "4h", price: "110€" },
              { label: "Mix", detail: "par titre", price: "35€" },
              { label: "Mastering", detail: "par titre", price: "15€" },
              { label: "Pack Complet", detail: "Rec + Mix + Master (min 2h)", price: "100€", hi: true },
            ].map((t, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 16px", marginBottom: "6px", background: t.hi ? C.taken : C.surface, border: `1px solid ${t.hi ? C.accent : C.border}`, borderLeft: `3px solid ${t.hi ? C.accent : C.border}`, borderRadius: "2px" }}>
                <div>
                  <div style={{ fontWeight: "600", fontSize: "13px" }}>{t.label}</div>
                  <div style={{ fontSize: "11px", color: C.textMid, marginTop: "2px" }}>{t.detail}</div>
                </div>
                <div style={{ fontSize: "18px", fontWeight: "700", color: t.hi ? C.accent : C.text }}>{t.price}</div>
              </div>
            ))}
            <div style={{ marginTop: "14px", padding: "10px 14px", background: C.surfaceAlt, border: `1px solid ${C.border}`, borderRadius: "2px", fontSize: "11px", color: C.textMid }}>
              + Clip / Cover sur demande · Mix/Master disponible à distance
            </div>
          </div>
        )}

        {/* RÉSERVATION */}
        {!showTarifs && view === "book" && (
          <div style={{ maxWidth: "460px", margin: "0 auto" }}>
            <div style={{ fontSize: "11px", color: C.textDim, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: "24px" }}>— Nouvelle réservation</div>

            <div style={{ fontSize: "11px", color: C.textDim, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "8px" }}>Date</div>
            <input type="date"
              min={`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`}
              value={booking.date ? `${booking.date.getFullYear()}-${String(booking.date.getMonth()+1).padStart(2,"0")}-${String(booking.date.getDate()).padStart(2,"0")}` : ""}
              onChange={e => { const d = new Date(e.target.value + "T12:00:00"); setBooking(b => ({ ...b, date: d })); }}
              style={{ width: "100%", padding: "11px 13px", background: C.surface, border: `1px solid ${C.border}`, color: C.text, fontSize: "13px", fontFamily: "inherit", borderRadius: "2px", marginBottom: "16px", boxSizing: "border-box", outline: "none", colorScheme: "dark" }} />

            <div style={{ fontSize: "11px", color: C.textDim, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "8px" }}>Heure de début</div>
            <select value={booking.startHour} onChange={e => setBooking(b => ({ ...b, startHour: Number(e.target.value) }))}
              style={{ width: "100%", padding: "11px 13px", background: C.surface, border: `1px solid ${C.border}`, color: C.text, fontSize: "13px", fontFamily: "inherit", borderRadius: "2px", marginBottom: "20px", boxSizing: "border-box", outline: "none" }}>
              {hours.map(h => <option key={h} value={h}>{fh(h)}</option>)}
            </select>

            <div style={{ fontSize: "11px", color: C.textDim, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "8px" }}>Durée</div>
            <div style={{ display: "flex", gap: "6px", marginBottom: "20px" }}>
              {Array.from({ length: 4 }, (_, i) => i + 1).map(d => (
                <button key={d} onClick={() => setBooking(b => ({ ...b, duration: d }))} style={{ flex: 1, padding: "11px", background: booking.duration === d ? C.accent : C.surface, border: `1px solid ${booking.duration === d ? C.accent : C.border}`, color: booking.duration === d ? "#fff" : C.textMid, fontSize: "12px", cursor: "pointer", borderRadius: "2px", fontFamily: "inherit" }}>{d}h — {TARIFS.studio[d]}€</button>
              ))}
            </div>

            <div style={{ fontSize: "11px", color: C.textDim, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "8px" }}>Services additionnels</div>
            <div style={{ display: "flex", gap: "8px", marginBottom: "20px" }}>
              {[{ k: "mix", l: "Mix", p: 35 }, { k: "master", l: "Mastering", p: 15 }].map(s => (
                <button key={s.k} onClick={() => setBooking(b => ({ ...b, [s.k]: !b[s.k] }))} style={{ flex: 1, padding: "11px", background: booking[s.k] ? C.greenDim : C.surface, border: `1px solid ${booking[s.k] ? C.green : C.border}`, color: booking[s.k] ? C.green : C.textMid, fontSize: "12px", cursor: "pointer", borderRadius: "2px", fontFamily: "inherit" }}>
                  {booking[s.k] ? "✓ " : ""}{s.l} +{s.p}€
                </button>
              ))}
            </div>

            {booking.duration >= 2 && booking.mix && booking.master && (
              <div style={{ background: C.taken, border: `1px solid ${C.accent}`, borderRadius: "2px", padding: "9px 13px", marginBottom: "16px", fontSize: "11px", color: C.accent }}>
                Pack appliqué — Rec + Mix + Master = {TARIFS.pack + (booking.duration - 2) * 30}€
              </div>
            )}

            <div style={{ fontSize: "11px", color: C.textDim, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "8px" }}>Vos infos</div>
            {inp("Nom / Artiste *", form.name, e => setForm(f => ({ ...f, name: e.target.value })))}
            {inp("Contact (Instagram, WhatsApp...)", form.contact, e => setForm(f => ({ ...f, contact: e.target.value })))}
            {inp("Note (optionnel)", form.note, e => setForm(f => ({ ...f, note: e.target.value })))}

            <button onClick={submitBooking} style={{ width: "100%", padding: "14px", background: form.name.trim() ? C.accent : C.border, color: "#fff", border: "none", fontSize: "12px", letterSpacing: "0.15em", textTransform: "uppercase", cursor: form.name.trim() ? "pointer" : "default", borderRadius: "2px", fontFamily: "inherit", fontWeight: "700", marginTop: "4px" }}>
              Confirmer — {price}€
            </button>
          </div>
        )}

        {/* ADMIN */}
        {!showTarifs && view === "admin" && (
          !adminOk ? (
            <div style={{ maxWidth: "340px", margin: "0 auto", paddingTop: "40px" }}>
              <div style={{ fontSize: "11px", color: C.textDim, letterSpacing: "0.15em", textTransform: "uppercase", marginBottom: "20px" }}>— Accès admin</div>
              {inp("Mot de passe", adminPass, e => setAdminPass(e.target.value), "password")}
              {adminErr && <div style={{ color: "#c96f6f", fontSize: "12px", marginBottom: "8px" }}>{adminErr}</div>}
              <button onClick={() => { if (adminPass === ADMIN_PASSWORD) { setAdminOk(true); setAdminErr(""); loadResas(); } else setAdminErr("Mot de passe incorrect"); }}
                style={{ width: "100%", padding: "13px", background: C.accent, color: "#fff", border: "none", fontSize: "12px", letterSpacing: "0.15em", textTransform: "uppercase", cursor: "pointer", borderRadius: "2px", fontFamily: "inherit", fontWeight: "700" }}>Accéder</button>
              <div style={{ fontSize: "10px", color: C.textDim, marginTop: "14px" }}>Mot de passe par défaut : npf6admin</div>
            </div>
          ) : (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
                <div style={{ fontSize: "11px", color: C.textDim, letterSpacing: "0.15em", textTransform: "uppercase" }}>— {resas.length} réservation{resas.length !== 1 ? "s" : ""}</div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button onClick={loadResas} style={{ background: "transparent", border: `1px solid ${C.border}`, color: C.textMid, padding: "5px 12px", fontSize: "10px", letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer", borderRadius: "2px", fontFamily: "inherit" }}>↻ Rafraîchir</button>
                  <button onClick={() => setAdminOk(false)} style={{ background: "transparent", border: `1px solid ${C.border}`, color: C.textMid, padding: "5px 12px", fontSize: "10px", letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer", borderRadius: "2px", fontFamily: "inherit" }}>Déconnexion</button>
                </div>
              </div>
              {loading && <div style={{ color: C.textDim, fontSize: "13px" }}>Chargement...</div>}
              {!loading && resas.length === 0 && <div style={{ color: C.textDim, fontSize: "13px" }}>Aucune réservation.</div>}
              {[...resas].sort((a, b) => a.date_key < b.date_key ? -1 : a.date_key > b.date_key ? 1 : a.start_hour - b.start_hour).map(r => (
                <div key={r.id} style={{ background: C.surface, border: `1px solid ${C.border}`, borderLeft: `3px solid ${r.status === "confirmed" ? C.green : C.accent}`, padding: "13px 16px", marginBottom: "8px", borderRadius: "2px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: "700", marginBottom: "3px" }}>{r.name}</div>
                    <div style={{ fontSize: "11px", color: C.textMid }}>{r.date_label} · {fh(r.start_hour)} → {fh(r.start_hour + r.duration)} ({r.duration}h)</div>
                    <div style={{ fontSize: "11px", color: C.textDim, marginTop: "2px" }}>{r.services} — <span style={{ color: C.accent, fontWeight: "600" }}>{r.prix}€</span></div>
                    {r.contact && <div style={{ fontSize: "11px", color: C.textMid, marginTop: "2px" }}>📱 {r.contact}</div>}
                    {r.note && <div style={{ fontSize: "10px", color: C.textDim, marginTop: "2px" }}>{r.note}</div>}
                  </div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    {r.status !== "confirmed" && <button onClick={() => confirmResa(r.id)} style={{ padding: "5px 10px", fontSize: "10px", background: C.greenDim, border: `1px solid ${C.green}`, color: C.green, cursor: "pointer", borderRadius: "2px", fontFamily: "inherit", textTransform: "uppercase" }}>✓</button>}
                    {r.status === "confirmed" && <span style={{ fontSize: "10px", color: C.green, padding: "5px 4px", letterSpacing: "0.06em" }}>CONF.</span>}
                    <button onClick={() => deleteResa(r.id)} style={{ padding: "5px 10px", fontSize: "10px", background: "transparent", border: `1px solid ${C.border}`, color: C.textDim, cursor: "pointer", borderRadius: "2px", fontFamily: "inherit", textTransform: "uppercase" }}>✕</button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}
      </main>

      {toast && (
        <div style={{ position: "fixed", bottom: "22px", right: "22px", padding: "11px 18px", background: toast.type === "success" ? C.greenDim : "#2a0f0f", border: `1px solid ${toast.type === "success" ? C.green : "#5c2a2a"}`, color: toast.type === "success" ? C.green : "#c96f6f", fontSize: "12px", letterSpacing: "0.08em", borderRadius: "2px", zIndex: 100 }}>
          {toast.msg}
        </div>
      )}
    </div>
  );
}
