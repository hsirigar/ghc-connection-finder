import Link from "next/link";
import { prisma } from "@/lib/db";
import { TOKEN_TTL_MS } from "@/lib/verification";
import { VerifyConfirm } from "./confirm";

export const dynamic = "force-dynamic";

// Landing page for emailed links. Shows what the link will do; the actual
// consumption happens via POST from the confirm button (scanner-safe).
export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await prisma.verificationToken.findUnique({ where: { token } });
  // eslint-disable-next-line react-hooks/purity -- server component rendered per request; expiry check is intentional
  const expired = t && !t.usedAt && Date.now() - t.createdAt.getTime() > TOKEN_TTL_MS;

  if (!t || t.usedAt || expired) {
    return (
      <div className="mx-auto max-w-md text-center space-y-3 py-12">
        <h1 className="text-xl font-semibold">
          {!t ? "Invalid link" : t.usedAt ? "Link already used" : "Link expired"}
        </h1>
        <p className="text-sm text-stone-600">
          {!t
            ? "This link doesn't exist, was replaced by a newer one, or was mistyped."
            : t.usedAt
              ? "This confirmation link was already used."
              : "Links are valid for 10 minutes. Request a fresh one and click it right away."}
        </p>
        <p className="text-sm">
          <Link href="/login" className="text-purple-800 underline">
            Log in or recover access
          </Link>{" "}
          ·{" "}
          <Link href="/attend" className="text-purple-800 underline">
            Sign up again
          </Link>
        </p>
      </div>
    );
  }

  return <VerifyConfirm token={token} purpose={t.purpose as "verify_email" | "delete_data"} entityType={t.entityType} />;
}
