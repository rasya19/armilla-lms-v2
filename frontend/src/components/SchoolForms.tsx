import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useGlassConfirm } from "./GlassConfirm";
import { TableSkeleton } from "./DashboardUI";
import { describeFetchError, fetchWithTimeout, isCallerAborted } from "./fetchWithTimeout";
import { useSchoolSubjectOptions } from "./subjectDefaults";
import { TeacherSubjectMultiSelect } from "./TeacherSubjectMultiSelect";

const fieldClass = "mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-normal";
const buttonClass = "rounded-xl bg-[#0c192d] px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
async function postJson(url: string, value: unknown): Promise<void> {
  const response = await fetchWithTimeout(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
  if (!response.ok) {
    let message = `Permintaan gagal (status ${response.status}).`;
    if (response.headers.get("content-type")?.includes("application/json")) {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") message = body.error;
    }
    throw new Error(message);
  }
}

export function TeacherForm({ onSaved, onBusyChange }: { onSaved: () => void; onBusyChange: (busy: boolean) => void }) {
  const { subjects, loading: subjectsLoading } = useSchoolSubjectOptions("/api/sekolah/akademik");
  const [form, setForm] = useState({ nama: "", nuptk: "", mapelUtama: "", email: "", telepon: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); onBusyChange(true); setError("");
    try {
      await postJson("/api/sekolah/guru", form);
      setForm({ nama: "", nuptk: "", mapelUtama: "", email: "", telepon: "" });
      onSaved();
    } catch (failure) {
      setError(describeFetchError(failure, "Gagal menyimpan guru."));
    } finally { setBusy(false); onBusyChange(false); }
  }
  return <form onSubmit={submit} className="mt-5 space-y-3">
    <label className="block text-sm font-semibold">Nama<input className={fieldClass} required minLength={2} maxLength={200} value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} /></label>
    <label className="block text-sm font-semibold">NUPTK (opsional, 16 angka)<input className={fieldClass} inputMode="numeric" pattern="[0-9]{16}" maxLength={16} value={form.nuptk} onChange={(e) => setForm({ ...form, nuptk: e.target.value })} /></label>
    <TeacherSubjectMultiSelect
      value={form.mapelUtama}
      onChange={(nextValue) => setForm({ ...form, mapelUtama: nextValue })}
      subjects={subjects}
      loading={subjectsLoading}
      selectClassName={fieldClass}
    />
    <label className="block text-sm font-semibold">Email<input className={fieldClass} type="email" required maxLength={254} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
    <label className="block text-sm font-semibold">No. HP / Telepon (opsional)<input className={fieldClass} type="tel" maxLength={30} placeholder="Contoh: 081234567890" value={form.telepon} onChange={(e) => setForm({ ...form, telepon: e.target.value })} /></label>
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    <button disabled={busy} className="master-primary w-full disabled:opacity-50">{busy ? "Menyimpan..." : "Simpan guru"}</button>
  </form>;
}

export function SchoolPersonEditor({ id, onSaved, onBusyChange }: { id: string; onSaved: () => void; onBusyChange: (busy: boolean) => void }) {
  const { subjects, loading: subjectsLoading } = useSchoolSubjectOptions("/api/sekolah/akademik");
  const [form, setForm] = useState<{ nama: string; identitas: string; email: string; telepon: string; mapelUtama: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetchWithTimeout(`/api/sekolah/guru/${encodeURIComponent(id)}`, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Detail data belum dapat dimuat.");
      const data: unknown = await response.json();
      if (typeof data !== "object" || data === null || !("nama" in data) || typeof data.nama !== "string" || !("email" in data) || (typeof data.email !== "string" && data.email !== null) || !("telepon" in data) || (typeof data.telepon !== "string" && data.telepon !== null)) throw new Error("Respons detail tidak valid.");
      if (!("nuptk" in data) || (typeof data.nuptk !== "string" && data.nuptk !== null) || !("mapelUtama" in data) || typeof data.mapelUtama !== "string") throw new Error("Respons guru tidak valid.");
      setForm({ nama: data.nama, email: typeof data.email === "string" ? data.email : "", telepon: typeof data.telepon === "string" ? data.telepon : "", identitas: typeof data.nuptk === "string" ? data.nuptk : "", mapelUtama: data.mapelUtama });
    }).catch((failure: unknown) => { if (!isCallerAborted(failure, controller.signal)) { setError(describeFetchError(failure, "Detail belum dapat dimuat.")); } });
    return () => controller.abort();
  }, [id]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setBusy(true); onBusyChange(true); setError("");
    try {
      const body = { nama: form.nama, nuptk: form.identitas, email: form.email, telepon: form.telepon, mapelUtama: form.mapelUtama };
      const response = await fetchWithTimeout(`/api/sekolah/guru/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) {
        const result: unknown = await response.json();
        throw new Error(typeof result === "object" && result !== null && "error" in result && typeof result.error === "string" ? result.error : "Data belum dapat diperbarui.");
      }
      onSaved();
    } catch (failure) {
      setError(describeFetchError(failure, "Data belum dapat diperbarui."));
    } finally { setBusy(false); onBusyChange(false); }
  }
  return <form onSubmit={submit} className="mt-4 space-y-3">
    {form ? <>
      <label className="block text-sm font-semibold">Nama<input className={fieldClass} required minLength={2} maxLength={200} value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} /></label>
      <label className="block text-sm font-semibold">NUPTK (opsional, 16 angka)<input className={fieldClass} inputMode="numeric" pattern="[0-9]{16}" maxLength={16} value={form.identitas} onChange={(e) => setForm({ ...form, identitas: e.target.value })} /></label>
      <TeacherSubjectMultiSelect
        value={form.mapelUtama}
        onChange={(nextValue) => setForm({ ...form, mapelUtama: nextValue })}
        subjects={subjects}
        loading={subjectsLoading}
        selectClassName={fieldClass}
      />
      <label className="block text-sm font-semibold">Email<input type="email" required maxLength={254} className={fieldClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
      <label className="block text-sm font-semibold">No. HP / Telepon (opsional)<input type="tel" maxLength={30} placeholder="Contoh: 081234567890" className={fieldClass} value={form.telepon} onChange={(e) => setForm({ ...form, telepon: e.target.value })} /></label>
      <button disabled={busy} className="master-primary w-full disabled:opacity-50">{busy ? "Menyimpan..." : "Simpan perubahan"}</button>
    </> : !error && <TableSkeleton rows={4} columns={2} />}
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
  </form>;
}

export function PublicPPDB() {
  const { slug = "" } = useParams();
  const [school, setSchool] = useState("");
  const [form, setForm] = useState({ nama: "", email: "", telepon: "", alamat: "", jenjang: "" });
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setSchool(""); setError("");
    fetchWithTimeout(`/api/ppdb/${encodeURIComponent(slug)}`, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error(response.status === 404 ? "Sekolah tidak ditemukan." : "PPDB belum dapat dimuat.");
      const data: unknown = await response.json();
      if (typeof data !== "object" || data === null || !("nama" in data) || typeof data.nama !== "string") throw new Error("Respons sekolah tidak valid.");
      setSchool(data.nama);
    }).catch((failure: unknown) => { if (!isCallerAborted(failure, controller.signal)) { setError(describeFetchError(failure, "PPDB belum dapat dimuat.")); } });
    return () => controller.abort();
  }, [slug]);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      await postJson(`/api/ppdb/${encodeURIComponent(slug)}`, form);
      setForm({ nama: "", email: "", telepon: "", alamat: "", jenjang: "" });
      setMessage("Pendaftaran disimpan dan menunggu pemeriksaan admin sekolah. Akun siswa belum tersedia.");
    } catch (failure) {
      setError(describeFetchError(failure, "Pendaftaran gagal."));
    } finally { setBusy(false); }
  }
  return <main className="glass-shell glass-area min-h-screen px-5 py-12"><div className="glass-panel mx-auto max-w-xl rounded-3xl p-6 sm:p-8"><h1 className="text-2xl font-bold">PPDB {school}</h1><p className="mt-3 text-sm text-slate-600">Penerimaan dicatat oleh sekolah; akun siswa dan pemberitahuan belum dibuat secara otomatis.</p>
    {error && <p role="alert" className="mt-4 text-sm text-rose-700">{error}</p>}{message && <p role="status" className="mt-4 text-sm text-green-700">{message}</p>}
    {school && !message && <form onSubmit={submit} className="mt-6 space-y-3">
      <label className="block text-sm font-semibold">Nama calon siswa<input className={fieldClass} required minLength={2} maxLength={200} value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} /></label>
      <label className="block text-sm font-semibold">Email<input className={fieldClass} type="email" required maxLength={254} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
      <label className="block text-sm font-semibold">Telepon<input className={fieldClass} type="tel" required minLength={6} maxLength={30} value={form.telepon} onChange={(e) => setForm({ ...form, telepon: e.target.value })} /></label>
      <label className="block text-sm font-semibold">Alamat<textarea className={fieldClass} required minLength={3} maxLength={500} value={form.alamat} onChange={(e) => setForm({ ...form, alamat: e.target.value })} /></label>
      <label className="block text-sm font-semibold">Jenjang<input className={fieldClass} required minLength={2} maxLength={100} value={form.jenjang} onChange={(e) => setForm({ ...form, jenjang: e.target.value })} /></label>
      <button disabled={busy} className={buttonClass}>{busy ? "Mengirim..." : "Kirim pendaftaran"}</button>
    </form>}<Link className="mt-6 inline-block text-sm text-[#80643a] underline" to="/">Kembali ke beranda</Link></div></main>;
}

export function ReviewPPDB({ id, nama, onSaved }: { id: string; nama: string; onSaved: () => void }) {
  const confirm = useGlassConfirm();
  const [catatan, setCatatan] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function review(keputusan: "Diterima" | "Ditolak") {
    if (keputusan === "Ditolak" && !catatan.trim()) { setError("Isi catatan penolakan."); return; }
    if (!await confirm(`${keputusan === "Diterima" ? "Terima" : "Tolak"} pendaftaran ${nama}? Keputusan belum membuat akun siswa.`)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await postJson(`/api/sekolah/ppdb/${encodeURIComponent(id)}/tinjau`, { keputusan, catatan });
      setMessage("Keputusan disimpan. Data siswa dan akun belum dibuat."); onSaved();
    } catch (failure) {
      setError(describeFetchError(failure, "Gagal menyimpan keputusan."));
    } finally { setBusy(false); }
  }
  return <div className="mt-3"><label className="block text-sm font-semibold">Catatan internal untuk {nama} (wajib saat menolak)<textarea className={fieldClass} maxLength={500} value={catatan} onChange={(e) => setCatatan(e.target.value)} /></label><div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={() => review("Diterima")} className={buttonClass}>Terima</button><button type="button" disabled={busy} onClick={() => review("Ditolak")} className="rounded-xl border border-rose-300 px-4 py-2 text-sm font-bold text-rose-700 disabled:opacity-50">Tolak</button></div>{error && <p role="alert" className="mt-2 text-sm text-rose-700">{error}</p>}{message && <p role="status" className="mt-2 text-sm text-green-700">{message}</p>}</div>;
}
