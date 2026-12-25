import { useEffect, useState } from "react";
import "@/App.css";
import { Toaster, toast } from "sonner";
import { Activity, CircleDashed, ExternalLink, Image as ImageIcon, LayoutDashboard, Loader2, LogOut, Megaphone, Settings, ShieldCheck, Users } from "lucide-react";
import { authApi, errorText } from "@/lib/api";
import { useTheme } from "@/lib/theme";
import ThemeToggle from "@/components/ThemeToggle";
import { ADMIN_TOKEN, adminApi } from "@/admin/lib";
import OverviewPage from "@/admin/OverviewPage";
import UsersPage from "@/admin/UsersPage";
import VisitorsPage from "@/admin/VisitorsPage";
import ContentPage from "@/admin/ContentPage";
import SettingsPage from "@/admin/SettingsPage";

const NAV = [
  { id: "overview", label: "Genel Bakış", icon: LayoutDashboard },
  { id: "users", label: "Kullanıcılar", icon: Users },
  { id: "visitors", label: "Canlı Hareketler", icon: Activity },
  { id: "banners", label: "Bannerlar", icon: ImageIcon },
  { id: "stories", label: "Hikâyeler", icon: CircleDashed },
  { id: "campaigns", label: "Kampanyalar", icon: Megaphone },
  { id: "settings", label: "Ayarlar", icon: Settings },
];

const Login = ({ onDone }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await authApi.post("/login", { email, password });
      sessionStorage.setItem(ADMIN_TOKEN, data.token);
      onDone((await adminApi.get("/me")).data);
    } catch (err) {
      sessionStorage.removeItem(ADMIN_TOKEN);
      toast.error(errorText(err, "Giriş yapılamadı"));
    } finally { setBusy(false); }
  };
  return (
    <main className="min-h-screen flex items-center justify-center p-4">
      <form onSubmit={submit} className="panel w-full max-w-sm p-6 sm:p-8 space-y-4" data-testid="admin-login">
        <span className="inline-flex p-2.5 rounded-lg bg-amber-500 text-ink"><ShieldCheck className="h-5 w-5" /></span>
        <div><h1 className="font-display text-2xl font-black text-slate-50">Yönetim Paneli</h1><p className="text-sm text-slate-400">Kolon Havuzu yönetici girişi</p></div>
        <input aria-label="E-posta" data-testid="admin-email" type="email" required placeholder="E-posta" autoComplete="email" className="field w-full" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input aria-label="Şifre" data-testid="admin-password" type="password" required placeholder="Şifre" autoComplete="current-password" className="field w-full" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button type="submit" disabled={busy} data-testid="admin-login-submit" className="btn btn-primary w-full justify-center">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Giriş Yap</button>
      </form>
    </main>
  );
};

const AdminApp = () => {
  const { theme, toggle } = useTheme();
  const [me, setMe] = useState(undefined); // undefined: denetleniyor, null: giriş yok
  const [page, setPage] = useState("overview");

  useEffect(() => {
    document.title = "Yönetim Paneli · Kolon Havuzu";
    if (sessionStorage.getItem(ADMIN_TOKEN)) adminApi.get("/me").then(({ data }) => setMe(data)).catch(() => setMe(null));
    else setMe(null);
    const out = () => setMe(null);
    window.addEventListener("admin-logout", out);
    return () => window.removeEventListener("admin-logout", out);
  }, []);
  // Dar ekranda menü yana kayar: seçili sekme görünür kalsın
  useEffect(() => { document.querySelector("[data-testid=admin-nav] [aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [page, me]);
  const go = (id) => { setPage(id); window.scrollTo(0, 0); };
  const logout = () => { sessionStorage.removeItem(ADMIN_TOKEN); setMe(null); setPage("overview"); };

  return (
    <div className="app-bg min-h-screen text-slate-200">
      <Toaster theme={theme} position="top-right" richColors />
      {me === undefined ? <div className="flex justify-center py-32"><Loader2 className="h-8 w-8 animate-spin text-amber-400" /></div> : !me ? <Login onDone={setMe} /> : (
        <div className="lg:flex">
          <aside className="side sticky top-0 z-30 glass border-b lg:border-b-0 lg:border-r border-slate-800/80 lg:h-screen lg:w-60 lg:shrink-0 lg:flex lg:flex-col">
            <div className="h-16 flex items-center gap-3 px-4">
              <span className="p-2 rounded-lg bg-amber-500 text-ink"><ShieldCheck className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1"><p className="font-display font-black text-slate-50 truncate">Yönetim</p><p className="text-[11px] text-slate-400 truncate">{me.name || me.email}</p></div>
              <span className="lg:hidden flex items-center gap-1"><ThemeToggle theme={theme} onToggle={toggle} /><button type="button" onClick={logout} className="p-2 text-slate-400" aria-label="Çıkış yap"><LogOut className="h-5 w-5" /></button></span>
            </div>
            <nav aria-label="Yönetim" data-testid="admin-nav" className="flex lg:flex-col gap-1 overflow-x-auto px-3 pb-2 lg:flex-1">
              {NAV.map((n) => <button key={n.id} type="button" data-testid={`admin-nav-${n.id}`} aria-current={page === n.id ? "page" : undefined} onClick={() => go(n.id)} className={`side-item shrink-0 !py-2.5 text-sm font-semibold whitespace-nowrap ${page === n.id ? "is-on" : ""}`}><n.icon className="h-4 w-4 shrink-0" /> {n.label}</button>)}
            </nav>
            <div className="hidden lg:block p-3 space-y-1 border-t border-slate-800/80">
              <div className="px-2 pb-2"><ThemeToggle theme={theme} onToggle={toggle} /></div>
              <a href="/" target="_blank" rel="noreferrer" className="side-item !py-2 text-sm"><ExternalLink className="h-4 w-4" /> Siteyi aç</a>
              <button type="button" data-testid="admin-logout" onClick={logout} className="side-item w-full !py-2 text-sm"><LogOut className="h-4 w-4" /> Çıkış yap</button>
            </div>
          </aside>
          <main className="flex-1 min-w-0 max-w-6xl mx-auto w-full p-4 sm:p-6 lg:p-8">
            <h1 className="sr-only">{NAV.find((n) => n.id === page).label}</h1>
            {page === "overview" ? <OverviewPage onPage={go} /> : page === "users" ? <UsersPage me={me} /> : page === "visitors" ? <VisitorsPage />
              : page === "settings" ? <SettingsPage /> : <ContentPage key={page} kind={page} />}
          </main>
        </div>
      )}
    </div>
  );
};

export default AdminApp;
