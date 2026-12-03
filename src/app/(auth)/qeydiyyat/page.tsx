import Link from "next/link";
import { az } from "@/lib/i18n/az";
import { AuthShell, Field, SubmitButton } from "@/components/AuthShell";

export default function RegisterPage() {
  return (
    <AuthShell
      title={az.auth.registerTitle}
      footer={
        <>
          {az.auth.haveAccount}{" "}
          <Link href="/giris" className="text-teal font-semibold underline">
            {az.auth.goLogin}
          </Link>
        </>
      }
    >
      <form>
        <Field label={az.auth.name} name="name" autoComplete="name" />
        <Field
          label={az.auth.email}
          name="email"
          type="email"
          autoComplete="email"
        />
        <Field
          label={az.auth.password}
          name="password"
          type="password"
          autoComplete="new-password"
        />
        <SubmitButton>{az.auth.registerButton}</SubmitButton>
      </form>
    </AuthShell>
  );
}
