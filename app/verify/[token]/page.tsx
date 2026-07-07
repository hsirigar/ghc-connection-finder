import { prisma } from "@/lib/db";
import { VerifyConfirm } from "./confirm";

export const dynamic = "force-dynamic";

// Landing page for emailed links. Shows what the link will do; the actual
// consumption happens via POST from the confirm button (scanner-safe).
export default async function VerifyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await prisma.verificationToken.findUnique({ where: { token } });

  if (!t || t.usedAt) {
    return (
      <div className="mx-auto max-w-md text-center space-y-2 py-12">
        <h1 className="text-xl font-semibold">{!t ? "Invalid link" : "Link already used"}</h1>
        <p className="text-sm text-stone-600">
          {!t ? "This link doesn't exist. It may have been mistyped." : "This confirmation link was already used."}
        </p>
      </div>
    );
  }

  return <VerifyConfirm token={token} purpose={t.purpose as "verify_email" | "delete_data"} entityType={t.entityType} />;
}
