"use client";

import { BellRing, KeyRound, MapPinned, Smartphone, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { EnableReminders } from "@/components/notifications/enable-reminders";
import { InstallGuide } from "@/components/pwa/install-guide";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";
import type { Dashboard } from "@/data";

const COPY: Record<Dashboard["setup_cards"][number]["key"], { icon: LucideIcon; title: string; text: string }> = {
  location: { icon: MapPinned, title: "Atur wilayah salat", text: "Jadwal Subuh mengikuti wilayahmu." },
  notifications: {
    icon: BellRing,
    title: "Aktifkan pengingat",
    text: "Pengingat tidur dan tahajud membantu bangun tepat waktu.",
  },
  install_app: {
    icon: Smartphone,
    title: "Pasang di layar utama",
    text: "Buka lebih cepat dan tetap bisa dipakai saat sinyal lemah.",
  },
};

/**
 * Shown on every visit while the account has no password (DECISIONS ACT-NP). Without one the buyer can only enter
 * with email + phone, which is easy to lose track of when the browser forgets the session.
 */
export function PasswordReminder() {
  return (
    <Card as="div" className="flex flex-col gap-2 border-2 border-primary bg-primary-soft/40" data-testid="password-reminder">
      <div className="flex items-center gap-2">
        <KeyRound aria-hidden className="size-6 shrink-0" strokeWidth={1.75} />
        <p className="font-semibold">Buat password untuk akunmu</p>
      </div>
      <p className="text-text-muted">
        Satu menit saja. Dengan password, kamu bisa masuk lagi kapan pun, juga dari HP atau browser lain.
      </p>
      <Button asChild className="self-start">
        <Link href="/settings/account#password">Buat password</Link>
      </Button>
    </Card>
  );
}

/** Section I: setup steps that are not done yet. */
export function SetupCards({ cards }: { cards: Dashboard["setup_cards"] }) {
  const todo = cards.filter((c) => !c.done);
  if (todo.length === 0) return null;
  return (
    <section aria-label="Pengaturan awal" className="flex flex-col gap-3">
      <h2 className="text-card-title font-semibold">Langkah berikutnya</h2>
      <ul className="grid gap-3 sm:grid-cols-3">
        {todo.map((c) => {
          const { icon: Icon, title, text } = COPY[c.key];
          return (
            <li key={c.key}>
              <Card as="div" className="flex h-full flex-col gap-2 bg-surface-2">
                <Icon aria-hidden className="size-6" strokeWidth={1.75} />
                <p className="font-semibold">{title}</p>
                <p className="text-text-muted">{text}</p>
                {c.key === "install_app" ? (
                  <Sheet
                    title="Pasang di layar utama"
                    description="Langkah singkat sesuai perangkatmu."
                    trigger={<Button variant="secondary">Lihat panduan</Button>}
                  >
                    <InstallGuide />
                  </Sheet>
                ) : c.key === "notifications" ? (
                  <EnableReminders />
                ) : (
                  <Button variant="secondary" asChild>
                    <Link href="/settings#wilayah">Atur wilayah</Link>
                  </Button>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
