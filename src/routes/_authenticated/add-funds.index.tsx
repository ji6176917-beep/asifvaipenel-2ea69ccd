import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { confirmAutoPayment, startAutoPayment, submitCustomerDeposit } from "@/lib/customer-activity.functions";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, XCircle, Globe, ShieldCheck, Wallet, Zap } from "lucide-react";
import { SiBinance, SiTether } from "react-icons/si";
import { Button } from "@/components/ui/button";
import fundsHeader from "@/assets/funds-header.jpg";
import fundsSocialBanner from "@/assets/funds-social-banner.jpg";
import cryptoPayArt from "@/assets/crypto-pay-art.webp";
import p2pWalletArt from "@/assets/p2p-wallet-art.webp";
import cryptoWalletSide from "@/assets/crypto-wallet-side.webp";
import { History, ShoppingCart, Headphones } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { settingsQuery } from "@/lib/queries";
import { p2pAutoOn } from "@/lib/p2p-mode";
import { MethodLogo, TelegramIcon, WhatsAppIcon } from "@/lib/brand";
import { SupportAdminButton } from "@/components/SupportAdmin";
import { friendlyError, money, newIdemKey, whatsappUrl } from "@/lib/format";
import { Copyable, Empty, ErrorState, Spinner, inputCls, labelCls } from "@/components/ui-kit";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { Tables } from "@/integrations/supabase/types";
import { useTr } from "@/lib/i18n";
import bkashLogo from "@/assets/payments/bkash.png.asset.json";
import nagadLogo from "@/assets/payments/nagad.png.asset.json";
import rocketLogo from "@/assets/payments/rocket.png.asset.json";

const officialPaymentLogos = [
  { pattern: /bkash|বিকাশ/i, url: bkashLogo.url },
  { pattern: /nagad|নগদ/i, url: nagadLogo.url },
  { pattern: /rocket|রকেট/i, url: rocketLogo.url },
];

function DepositMethodLogo(props: React.ComponentProps<typeof MethodLogo>) {
  const officialLogo = props.kind === "p2p"
    ? officialPaymentLogos.find(({ pattern }) => pattern.test(props.name))?.url
    : undefined;
  return <MethodLogo {...props} officialLogo={officialLogo} />;
}

export const Route = createFileRoute("/_authenticated/add-funds/")({
  head: () => ({
    meta: [
      { title: "Add Funds | Premium Apex SMM World" },
      { name: "description", content: "Top up your wallet with Binance, USDT, bKash, Nagad or Rocket." },
      { property: "og:title", content: "Add Funds | Premium Apex SMM World" },
      { property: "og:description", content: "Top up your wallet." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AddFunds,
});

type PM = Tables<"payment_methods">;

async function compress(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = img.width * scale; c.height = img.height * scale;
  const context = c.getContext("2d");
  if (!context) return file;
  context.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b ?? file), "image/webp", 0.82));
}

function AddFunds() {
  const createDeposit = useServerFn(submitCustomerDeposit);
  const tr = useTr();
  const { user, verified } = useAuth();
  const { data: s } = useQuery(settingsQuery);
  const { data: methods, isLoading, isError } = useQuery({
    queryKey: ["payment-methods"],
    queryFn: async () => {
      const { data, error } = await supabase.from("payment_methods").select("*").order("sort");
      if (error) throw error;
      return data;
    },
  });
  const [group, setGroup] = useState<"binance" | "usdt" | "p2p" | null>(null);
  const [m, setM] = useState<PM | null>(null);
  const [othersOpen, setOthersOpen] = useState(false);
  const waBase = whatsappUrl(s?.whatsapp);
  const waOthers = waBase ? `${waBase}?text=${encodeURIComponent("Hello Admin, I want to add funds using other payment methods. Please help me.")}` : null;
  const [amount, setAmount] = useState("");
  const [txn, setTxn] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [doneStatus, setDoneStatus] = useState<string>("pending");
  const idem = useRef(newIdemKey());
  const startAuto = useServerFn(startAutoPayment);
  const confirmAuto = useServerFn(confirmAutoPayment);
  const qc = useQueryClient();
  const [autoBusy, setAutoBusy] = useState(false);

  // Returning from the bKash/Nagad/Rocket gateway: confirm the invoice server-side.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const flag = q.get("paymently");
    if (!flag) return;
    const invoice = q.get("invoice_id");
    window.history.replaceState(null, "", window.location.pathname);
    if (flag === "cancel" || !invoice) { toast.error(tr("Payment was cancelled")); return; }
    const id = toast.loading(tr("Verifying your payment..."));
    void confirmAuto({ data: { invoiceId: invoice } }).then((r) => {
      toast.dismiss(id);
      if (r.status === "approved") { toast.success(tr("Payment verified — balance added instantly")); void qc.invalidateQueries(); }
      else if (r.status === "pending") toast.message(tr("Payment is still processing. Your balance will update automatically."));
      else toast.error(tr("Payment could not be verified"));
    }).catch(() => { toast.dismiss(id); toast.error(friendlyError()); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const payAuto = async () => {
    if (!m) return;
    if (!verified) { toast.error(tr("Please verify your email first.")); return; }
    if (!(amt >= minA && amt <= maxA)) { toast.error(`${tr("Amount must be")} ${money(minA)}–${money(maxA)}`); return; }
    setAutoBusy(true);
    try {
      const r = await startAuto({ data: { methodId: m.id, amount: amt, origin: window.location.origin } });
      if (r.url) { window.location.href = r.url; return; }
      toast.error(friendlyError(r.error ?? undefined));
    } catch { toast.error(friendlyError()); }
    setAutoBusy(false);
  };

  const p2pAuto = p2pAutoOn(s);
  const isAuto = m?.kind === "p2p" && p2pAuto;
  const rate = Number(s?.bdt_rate ?? 130);
  const amt = Number(amount || 0);
  const minA = Math.max(Number(m?.min_amount ?? 0), Number(s?.deposit_min ?? 0));
  const maxA = Math.min(Number(m?.max_amount ?? Infinity), Number(s?.deposit_max ?? Infinity));
  const needShot = false;
  const groups = (["binance", "usdt", "p2p"] as const).filter((g) => methods?.some((x) => x.kind === g));
  const p2p = methods?.filter((x) => x.kind === "p2p") ?? [];

  const pickGroup = (g: "binance" | "usdt" | "p2p") => {
    setGroup(g);
    const list = methods?.filter((x) => x.kind === g) ?? [];
    setM(list[0] ?? null);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!m || !user) return;
    if (!verified) { toast.error(tr("Please verify your email first.")); return; }
    if (!(amt >= minA && amt <= maxA)) { toast.error(`${tr("Amount must be")} ${money(minA)}–${money(maxA)}`); return; }
    if (needShot && !file) { toast.error(tr("Please upload the payment screenshot")); return; }
    if (txn.trim().length < 4) { toast.error(tr("Enter the Transaction ID")); return; }
    setBusy(true);
    let path: string | null = null;
    if (file) {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) { setBusy(false); { toast.error(tr("Screenshot must be JPG/PNG/WEBP under 5 MB")); return; } }
      const blob = await compress(file);
      path = `${user.id}/${crypto.randomUUID()}.webp`;
      const { error } = await supabase.storage.from("payment-proofs").upload(path, blob, { contentType: "image/webp" });
      if (error) { setBusy(false); { toast.error(tr("Screenshot upload failed")); return; } }
    }
    let response;
    try {
      response = await createDeposit({ data: { methodId: m.id, amount: amt, transactionId: txn.trim(), screenshotPath: path, idempotencyKey: idem.current } });
    } catch {
      setBusy(false);
      toast.error(friendlyError());
      return;
    }
    const { result: data, error } = response;
    setBusy(false);
    if (error) { toast.error(friendlyError(error)); return; }
    if (!data) return;
    idem.current = newIdemKey();
    const auto = (data as { autoStatus?: string }).autoStatus;
    if (auto === "approved") toast.success(tr("Payment verified — balance added instantly"));
    else if (auto === "rejected") toast.error(tr("Payment could not be verified — request rejected"));
    else if (auto === "pending") toast.info(m.kind === "p2p" ? tr("Your request is pending admin approval.") : tr("Verifying your payment — balance will be added automatically within a few minutes"));
    setDoneStatus(auto ?? "pending");
    if (auto === "approved") void qc.invalidateQueries();
    setDone((data as { code: string }).code);
  };

  return (
    <div className="funds-reference">
      {!group && <>
      <section className="funds-hero">
        <img src={fundsHeader} alt="" width={1920} height={640} className="funds-hero-image" />
        <div className="funds-hero-copy">
          <h1><Wallet aria-hidden /> {tr("Add")} <span>{tr("Funds")}</span></h1>
          <p>{tr("Choose your preferred payment method and top up your account to continue using our services.")}</p>
        </div>
        <div className="funds-security"><ShieldCheck aria-hidden /><div><strong>{tr("Secure Payments")}</strong><span>{tr("Your transactions are safe with us.")}</span></div></div>
      </section>
      <div className="funds-section-heading"><span><Wallet aria-hidden /></span><div><h2>{tr("Select Payment Method")}</h2><p>{tr("Choose from the available payment options below")}</p></div></div>
      {isError && <ErrorState />}
      {isLoading && <Skeleton className="h-36 rounded-lg" />}
      {methods && groups.length === 0 && <Empty text={tr("No payment methods available right now.")} />}

      <div className="funds-method-grid">
          {groups.map((g) => (
            <Button variant="ghost" key={g} onClick={() => pickGroup(g)} aria-label={g === "p2p" ? tr("BDT P2P") : g === "usdt" ? "USDT" : "Binance Pay"} aria-pressed={group === g} className={`funds-method funds-method--${g}`}>
              {g === "p2p" ? (
                <><span className="funds-crypto-logo funds-crypto-logo--p2p"><span aria-hidden>৳</span></span><div className="funds-method-copy"><strong>{tr("BDT P2P")}</strong><div className="funds-local-logos">{p2p.slice(0, 3).map((x) => <div key={x.id} className="funds-local-chip"><DepositMethodLogo name={x.name} kind="p2p" logo={x.logo_url} className="funds-local-logo" /></div>)}</div></div></>
              ) : <><span className={`funds-crypto-logo funds-crypto-logo--${g}`}>{g === "binance" ? <SiBinance aria-hidden /> : <SiTether aria-hidden />}</span><div className="funds-method-copy"><strong>{g === "usdt" ? "USDT" : tr("Binance Pay")}</strong></div></>}
              <span className="funds-method-arrow"><ArrowRight aria-hidden /></span>
            </Button>
          ))}
          {groups.length > 0 && (
            <Button variant="ghost" onClick={() => setOthersOpen(true)} aria-label={tr("Other Payments")} className="funds-method funds-method--others">
              <span className="funds-crypto-logo funds-crypto-logo--others"><Globe aria-hidden /></span><div className="funds-method-copy"><strong>{tr("Other Payments")}</strong></div>
              <span className="funds-method-arrow"><ArrowRight aria-hidden /></span>
            </Button>
          )}
      </div>
      <Dialog open={othersOpen} onOpenChange={setOthersOpen}>
        <DialogContent className="max-w-sm rounded-2xl p-6 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-primary/10 text-primary"><Globe className="h-9 w-9" aria-hidden /></div>
          <DialogTitle className="text-xl font-extrabold">{tr("Other Payments")}</DialogTitle>
          <p className="text-sm leading-relaxed text-muted-foreground">{tr("You can add funds using any local payment method from any country in the world. Just contact our admin — it's 100% safe and reliable.")}</p>
          {waOthers ? (
            <a href={waOthers} target="_blank" rel="noreferrer" className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-success px-5 py-3 font-bold text-primary-foreground shadow-glow transition hover:opacity-90">
              <WhatsAppIcon className="h-5 w-5" /> {tr("Connect Admin on WhatsApp")}
            </a>
          ) : <p className="text-xs text-muted-foreground">{tr("WhatsApp support is not available right now.")}</p>}
        </DialogContent>
      </Dialog>
      </>}

      {group && (
        <section className="funds-form-section">
          <Button variant="ghost" onClick={() => { setGroup(null); setM(null); window.scrollTo({ top: 0, behavior: "instant" }); }} className="mb-4 gap-1 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" /> {tr("Change method")}</Button>

          <div className={`funds-pay-banner funds-pay-banner--${group}`}>
            <span className="funds-pay-banner-logo">{group === "binance" ? <SiBinance aria-hidden /> : group === "usdt" ? <SiTether aria-hidden /> : <span aria-hidden>৳</span>}</span>
            <div className="min-w-0 flex-1">
              <h2>{group === "binance" ? tr("Binance Pay") : group === "usdt" ? "USDT" : tr("BDT P2P")}</h2>
              <p>{group === "p2p" ? (p2pAuto ? tr("Pay securely with bKash, Nagad or Rocket — balance is added automatically.") : tr("Send money to the number below, then submit the Transaction ID — our team will add your balance shortly.")) : tr("Send the payment, then enter the Transaction ID — balance is added automatically.")}</p>
            </div>
            {group === "p2p" ? <div className="funds-pay-banner-logos">{p2p.slice(0, 3).map((x) => <span key={x.id}><DepositMethodLogo name={x.name} kind="p2p" logo={x.logo_url} className="h-9 w-14" /></span>)}</div> : <img src={cryptoPayArt} alt="" width={520} height={520} className="funds-pay-banner-art" />}
          </div>
          {(() => { const steps = (<div className="funds-steps-card">
            <h3>{tr("How it works")}</h3>
            <ol>
              {(group === "p2p"
                ? (p2pAuto ? [tr("Enter the amount you want to add"), tr("Tap Pay Now and pay with bKash, Nagad or Rocket"), tr("Balance is added to your wallet automatically")] : [tr("Send the amount to the bKash, Nagad or Rocket number shown"), tr("Paste the Transaction ID and tap Add Funds"), tr("Our team checks the payment and adds your balance")])
                : [tr("Copy the ID or address above and send the payment"), tr("Paste the Transaction ID and tap Add Funds"), tr("Balance is added to your wallet automatically")]
              ).map((t, i) => <li key={i}><span>{i + 1}</span>{t}</li>)}
            </ol>
          </div>); return (<div className="funds-pay-layout"><div className="funds-pay-main">
          {(group !== "p2p" || !p2pAuto) && (methods?.filter((x) => x.kind === group).length ?? 0) > 1 && (
            <div className="mb-5 grid grid-cols-3 gap-2">
              {methods?.filter((x) => x.kind === group).map((x) => (
                <Button variant="outline" key={x.id} onClick={() => { setM(x); requestAnimationFrame(() => document.getElementById("amt")?.scrollIntoView({ behavior: "smooth", block: "center" })); }} aria-pressed={m?.id === x.id} className={`funds-net-card h-auto min-w-0 flex-col gap-1.5 overflow-hidden whitespace-normal p-2 sm:p-3 ${m?.id === x.id ? "is-active" : ""}`}>
                  <DepositMethodLogo name={x.name} kind={x.kind} logo={x.logo_url} className="h-10 w-12" />
                  <span className="block w-full min-w-0 break-words text-center text-[10.5px] font-semibold leading-tight sm:text-xs">{x.name.replace(/^Crypto\s+/i, "")}</span>
                </Button>
              ))}
            </div>
          )}

          {m && (
            <form onSubmit={isAuto ? (e) => { e.preventDefault(); payAuto(); } : submit} className="space-y-4">
              {!isAuto && <>
              <div className={`funds-account-card funds-account-card--${m.kind} flex items-center gap-3 p-4`}>
                <DepositMethodLogo name={m.name} kind={m.kind} logo={m.logo_url} className="h-12 w-12 shrink-0" />
                <div className="min-w-0 flex-1 overflow-hidden">
                  <div className="label-premium break-words text-sm sm:text-base">{m.name}{m.network ? ` • ${m.network}` : ""}</div>
                  <div className="text-xs text-muted-foreground">{m.kind === "binance" ? tr("Binance ID") : m.kind === "usdt" ? tr("Wallet address") : `${tr("Number")} (${m.account_type ?? tr("Personal")})`}</div>
                  <Copyable value={m.account} className={m.kind === "usdt" ? "text-xs" : "text-base font-bold"} />
                </div>
              </div>
              {m.instructions && <p className="funds-note-card whitespace-pre-line p-3 text-sm">{m.instructions}</p>}
              </>}
              <div className="funds-amount-card">
                <label className={labelCls} htmlFor="amt">{tr("Amount (USD)")}</label>
                <input id="amt" inputMode="decimal" className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
                <div className="funds-quick-amounts">{[5, 10, 25, 50, 100].map((v) => <button type="button" key={v} onClick={() => setAmount(String(v))} aria-pressed={amt === v}>${v}</button>)}</div>
                <p className="mt-1 text-xs text-muted-foreground">{tr("Min")} {money(minA)} — {tr("Max")} {money(maxA)}</p>
              </div>
              {m.kind === "p2p" && (
                <div className="funds-convert-card p-4 text-center">
                  <div className="text-xs text-muted-foreground">{tr("You will pay (rate")} ৳{rate}/USD)</div>
                  <div className="text-gradient font-display text-4xl font-extrabold">৳{(Math.round(amt * rate * 100) / 100).toFixed(2)}</div>
                                  </div>
              )}
              {isAuto ? (
                <>
                  <Button type="submit" disabled={autoBusy} className="btn-glow h-auto w-full gap-2 !py-5 text-lg">
                    {autoBusy ? <Spinner /> : <Zap className="h-5 w-5" aria-hidden />} {tr("Pay Now")}
                  </Button>
                  <p className="text-center text-xs text-muted-foreground">{tr("Pay securely with bKash, Nagad or Rocket — balance is added automatically.")}</p>
                </>
              ) : (
                <>
                  <div className="funds-amount-card">
                    <label className={labelCls} htmlFor="txn">{tr("Transaction ID")}</label>
                    <input id="txn" className={inputCls} value={txn} onChange={(e) => setTxn(e.target.value)} />
                  </div>
                  <Button type="submit" disabled={busy} className="btn-glow h-auto w-full !py-4">{busy && <Spinner />} {tr("Add Funds")}</Button>
                </>
              )}
            </form>
          )}
          {group === "p2p" && steps}
          </div>
          <aside className="funds-pay-side">
            <img src={group === "p2p" ? p2pWalletArt : cryptoWalletSide} alt="" width={520} height={520} loading="lazy" decoding="async" className="funds-side-art" />
            <div className="funds-side-links">
              <Link to="/add-funds/history"><History aria-hidden />{tr("Add Funds History")}</Link>
              <Link to="/order"><ShoppingCart aria-hidden />{tr("New order")}</Link>
              <Link to="/tickets"><Headphones aria-hidden />{tr("My Tickets")}</Link>
            </div>
            {group !== "p2p" && steps}
          </aside>
          </div>); })()}
        </section>
      )}

      {!group && <img src={fundsSocialBanner} alt={tr("Social media growth services")} width={1920} height={640} loading="lazy" className="funds-social-banner" />}

      <Dialog open={!!done} onOpenChange={(o) => !o && setDone(null)}>
        <DialogContent className="text-center">
          {doneStatus === "approved" ? <CheckCircle2 className="mx-auto h-14 w-14 text-success" /> : doneStatus === "rejected" ? <XCircle className="mx-auto h-14 w-14 text-destructive" /> : <Clock className="mx-auto h-14 w-14 text-warning" />}
          <DialogTitle className="text-gradient text-2xl">{doneStatus === "approved" ? tr("Payment Verified – Balance Added") : doneStatus === "rejected" ? tr("Payment Could Not Be Verified") : tr("Add Funds Submitted – Pending")}</DialogTitle>
          {done && <Copyable value={done} className="mx-auto text-lg font-bold" />}
          <p className="text-sm text-muted-foreground">{doneStatus === "approved" ? tr("Your payment was verified automatically and the balance has been added to your account.") : doneStatus === "rejected" ? tr("We could not match this transaction. Please check the Transaction ID or contact support.") : m?.kind === "p2p" ? tr("Your request is pending admin approval.") : tr("Your payment is being verified — balance will be added automatically within a few minutes.")}</p>
          <div className="mt-2 grid gap-2">
            <Link to="/" className="btn-glow">{tr("Go to Home")}</Link>
            {s?.telegram && <SupportAdminButton className="btn-ghost-glow"><TelegramIcon className="h-4 w-4" /> {tr("Support Admin")}</SupportAdminButton>}
            <Link to="/order" className="btn-ghost-glow">{tr("Buy Service")}</Link>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
