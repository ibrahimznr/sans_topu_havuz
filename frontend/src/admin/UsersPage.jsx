import { useEffect, useState } from "react";
import { ArrowLeft, Ban, Search, ShieldCheck, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Panel, Label } from "@/components/Panel";
import { confirmAction } from "@/components/ConfirmBar";
import { errorText, fmt } from "@/lib/api";
import { GAME_LABELS, adminApi, useLoad, when } from "@/admin/lib";
import { Badge, Loading } from "@/admin/parts";

const Games = ({ games }) => {
  const on = Object.entries(games).filter(([, n]) => n);
  return on.length ? <span className="flex flex-wrap gap-1.5">{on.map(([g, n]) => <Badge key={g}>{GAME_LABELS[g] || g} · {n}</Badge>)}</span> : <span className="text-xs text-slate-500">Kupon yok</span>;
};
const Status = ({ u }) => <>{u.is_admin && <Badge tone="amber">Yönetici</Badge>}{u.blocked && <Badge tone="red">Engelli</Badge>}</>;

const Section = ({ title, empty, rows }) => (
  <div>
    <Label>{title}</Label>
    {rows.length ? <ul className="mt-2 divide-y divide-slate-800">{rows.map((r, i) => (
      <li key={i} className="py-2 flex justify-between gap-3 text-sm"><span className="min-w-0 break-words text-slate-200">{r[0]}</span><span className="shrink-0 text-xs text-slate-500">{r[1]}</span></li>
    ))}</ul> : <p className="mt-2 text-sm text-slate-500">{empty}</p>}
  </div>
);

const Detail = ({ id, me, onBack }) => {
  const { data: u, reload, failed } = useLoad(`/users/${id}`);
  if (!u) return <Loading failed={failed} onRetry={reload} />;
  const patch = async (body, ask, done) => {
    if (!(await confirmAction(ask))) return;
    try { await adminApi.patch(`/users/${id}`, body); toast.success(done); reload(); } catch (err) { toast.error(errorText(err, "Değişiklik yapılamadı")); }
  };
  const remove = async () => {
    if (!(await confirmAction({ title: `${u.email} silinsin mi?`, message: "Hesap, kuponları, iddaa maçları ve kampanya katılımları kalıcı olarak silinir. Geri alınamaz.", confirmText: "Hesabı Sil" }))) return;
    try { await adminApi.delete(`/users/${id}`); toast.success("Hesap silindi"); onBack(); } catch (err) { toast.error(errorText(err, "Hesap silinemedi")); }
  };
  return (
    <div className="space-y-4" data-testid="admin-user-detail">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm font-semibold text-amber-400"><ArrowLeft className="h-4 w-4" /> Kullanıcılar</button>
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold text-slate-50 break-all">{u.name || u.email}</h2>
            {u.name && <p className="text-sm text-slate-400 break-all">{u.email}</p>}
            <p className="mt-1 text-xs text-slate-500">Kayıt {when(u.created_at)} · Son giriş {when(u.last_login_at)}</p>
            <div className="mt-2 flex flex-wrap gap-1.5"><Status u={u} /></div>
          </div>
          {u.id !== me.id && (
            <div className="flex flex-wrap gap-2">
              {!u.blocked && <button type="button" data-testid="user-admin-toggle" className="btn btn-ghost" onClick={() => patch({ is_admin: !u.is_admin }, u.is_admin
                ? { title: "Yönetici yetkisi kaldırılsın mı?", message: `${u.email} artık yönetim paneline giremez.`, confirmText: "Yetkiyi Kaldır", tone: "warning" }
                : { title: "Yönetici yapılsın mı?", message: `${u.email} panelin tamamını kullanabilir: kullanıcı silme ve metin yayınlama dahil.`, confirmText: "Yönetici Yap", tone: "warning" }, "Yetki güncellendi")}><ShieldCheck className="h-4 w-4" /> {u.is_admin ? "Yetkiyi kaldır" : "Yönetici yap"}</button>}
              {!u.is_admin && <button type="button" data-testid="user-block-toggle" className="btn btn-ghost" onClick={() => patch({ blocked: !u.blocked }, u.blocked
                ? { title: "Engel kaldırılsın mı?", message: `${u.email} yeniden giriş yapabilir.`, confirmText: "Engeli Kaldır", tone: "info" }
                : { title: "Hesap engellensin mi?", message: `${u.email} oturumu kapanır ve giriş yapamaz. Verileri silinmez.`, confirmText: "Engelle", tone: "warning" }, "Hesap güncellendi")}><Ban className="h-4 w-4" /> {u.blocked ? "Engeli kaldır" : "Engelle"}</button>}
              {!u.is_admin && <button type="button" data-testid="user-delete" className="btn btn-danger" onClick={remove}><Trash2 className="h-4 w-4" /> Sil</button>}
            </div>
          )}
        </div>
        <div className="mt-5"><Label>Oynadığı oyunlar</Label><div className="mt-2"><Games games={u.games} /></div></div>
      </Panel>
      <Panel>
        <div className="grid md:grid-cols-2 gap-8">
          <Section title="Şans oyunu kuponları" empty="Kayıtlı kupon yok." rows={u.coupons.map((c) => [`${c.name} · ${GAME_LABELS[c.game]} · ${c.columns} kolon`, when(c.at)])} />
          <Section title={`İddaa kuponları (${u.iddaa_matches} maç girmiş)`} empty="Kayıtlı iddaa kuponu yok." rows={u.iddaa_coupons.map((c) => [`${c.name || "Adsız"} · ${c.selections} maç`, when(c.at)])} />
          <Section title="Katıldığı kampanyalar" empty="Katılım yok." rows={u.campaigns.map((c) => [c.title, when(c.at)])} />
          <Section title="Onayladığı metinler" empty="Kayıtlı onay yok." rows={u.consents.map((c) => [`${c.title} · sürüm ${c.version}`, when(c.at)])} />
        </div>
      </Panel>
    </div>
  );
};

const UsersPage = ({ me }) => {
  const [text, setText] = useState("");
  const [query, setQuery] = useState({ q: "", status: "all", page: 1 });
  const [open, setOpen] = useState(null);
  useEffect(() => { const t = setTimeout(() => setQuery((s) => (s.q === text ? s : { ...s, q: text, page: 1 })), 300); return () => clearTimeout(t); }, [text]);
  const { data, reload, failed } = useLoad(`/users?${new URLSearchParams(query)}`);
  if (open) return <Detail id={open} me={me} onBack={() => { setOpen(null); reload(); }} />;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  return (
    <Panel testId="admin-users" title="Kullanıcılar" icon={Users} desc={data ? `${fmt(data.total)} kayıt` : "Yükleniyor"}>
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" /><input aria-label="Kullanıcı ara" data-testid="user-search" value={text} maxLength={100} onChange={(e) => setText(e.target.value)} placeholder="E-posta ya da ad" className="field w-full !pl-9" /></div>
        <select aria-label="Durum" className="field sm:w-48" value={query.status} onChange={(e) => setQuery((s) => ({ ...s, status: e.target.value, page: 1 }))}>
          <option value="all">Tümü</option><option value="admin">Yöneticiler</option><option value="blocked">Engelliler</option>
        </select>
      </div>
      {!data ? <Loading failed={failed} onRetry={reload} /> : !data.items.length ? <p className="py-8 text-center text-sm text-slate-500">Kullanıcı bulunamadı.</p> : (
        <ul className="divide-y divide-slate-800">
          {data.items.map((u) => (
            <li key={u.id}>
              <button type="button" data-testid="user-row" onClick={() => setOpen(u.id)} className="w-full py-3 grid md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.4fr)_auto] gap-2 md:gap-4 md:items-center text-left hover:bg-slate-800/30 rounded-lg px-2 -mx-2">
                <span className="min-w-0"><span className="flex flex-wrap items-center gap-2"><b className="text-sm text-slate-100 break-all">{u.email}</b><Status u={u} /></span>{u.name && <span className="block text-xs text-slate-400">{u.name}</span>}</span>
                <Games games={u.games} />
                <span className="text-xs text-slate-500 md:text-right">Kayıt {when(u.created_at)}<br />Son giriş {when(u.last_login_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm text-slate-400">
          <button type="button" className="btn btn-ghost" disabled={query.page <= 1} onClick={() => setQuery((s) => ({ ...s, page: s.page - 1 }))}>Önceki</button>
          {query.page} / {pages}
          <button type="button" className="btn btn-ghost" disabled={query.page >= pages} onClick={() => setQuery((s) => ({ ...s, page: s.page + 1 }))}>Sonraki</button>
        </div>
      )}
    </Panel>
  );
};

export default UsersPage;
