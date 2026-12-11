"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import type { DeviceLimitResponse } from "@/data";
import { isPlausibleEmail, normalizePhone } from "@/domain/auth";
import { describeDevice } from "@/lib/device-label";
import { authErrorText, isCode } from "./auth-errors";
import { AuthLink, CsLink } from "./auth-links";
import { fieldClass } from "./auth-shell";
import { DeviceLimitPanel } from "./device-limit-panel";
import { seedUserData } from "./seed-user";

/**
 * Account activation (DECISIONS ACT-NP): email + phone of the paid order, one request, straight into the app. The
 * password is made later from inside the app. While it does not exist, the same email + phone here signs in again.
 */
export function ActivateForm() {
  const { auth, refresh } = useAuth();
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [limit, setLimit] = React.useState<DeviceLimitResponse | null>(null);
  const alertRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (failed) alertRef.current?.focus();
  }, [failed]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!auth || busy) return;
    if (!isPlausibleEmail(email)) return setError("Format email belum benar.");
    if (!normalizePhone(phone)) return setError("Nomor HP belum benar. Contoh: 0812 3456 7890.");
    setBusy(true);
    setError(null);
    setFailed(false);
    try {
      const res = await auth.activate({ email, phone, deviceLabel: describeDevice() });
      if (res.status === "device_limit") {
        setLimit(res);
        setBusy(false);
        return;
      }
      await seedUserData(res);
      await refresh();
      router.replace("/dashboard");
    } catch (err) {
      setError(authErrorText(err));
      setFailed(isCode(err, "ACTIVATION_FAILED"));
      setBusy(false);
    }
  }

  if (limit) return <DeviceLimitPanel limit={limit} />;

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-1">
        <h1 className="text-page-title font-bold">Aktivasi akun</h1>
        <p className="text-text-muted">
          Pakai email dan nomor HP yang sama dengan saat order. Kamu langsung masuk. Password bisa dibuat nanti di
          dalam aplikasi.
        </p>
      </div>
      {failed && error ? (
        <div
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          className="flex flex-col gap-3 rounded-[var(--radius-control)] bg-error-soft p-3"
        >
          <p className="text-error">{error}</p>
          <p>Sudah pernah membuat password? Masuk dengan password, atau atur ulang kalau lupa.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href="/login" className={buttonVariants({ size: "lg" })}>
              Masuk
            </Link>
            <Link href="/forgot-password" className={buttonVariants({ size: "lg", variant: "secondary" })}>
              Lupa password
            </Link>
          </div>
          <CsLink />
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <label htmlFor="act-email" className="font-semibold">
          Email
        </label>
        <input
          id="act-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          required
          className={fieldClass}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="act-phone" className="font-semibold">
          Nomor HP
        </label>
        <input
          id="act-phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          className={fieldClass}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          aria-describedby="act-phone-hint"
        />
        <p id="act-phone-hint" className="text-helper text-text-muted">
          Boleh 0812..., +62812... atau 62812.... Nomor tidak dikirim ke mana pun selain untuk mencocokkan order.
        </p>
      </div>
      {error && !failed ? (
        <p role="alert" className="rounded-[var(--radius-control)] bg-error-soft p-3 text-error">
          {error}
        </p>
      ) : null}
      <Button
        type="submit"
        size="lg"
        block
        loading={busy}
        disabled={!auth || email.trim() === "" || phone.trim() === ""}
      >
        Aktifkan dan masuk
      </Button>
      <AuthLink href="/login">Sudah punya password? Masuk</AuthLink>
    </form>
  );
}
