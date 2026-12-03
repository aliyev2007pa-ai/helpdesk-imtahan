import Link from "next/link";
import { az } from "@/lib/i18n/az";
import { AuthShell, Field, SubmitButton } from "@/components/AuthShell";

export default function LoginPage() {
  return (
    <AuthShell
      title={az.auth.loginTitle}
      footer={
        <>
          {az.auth.noAccount}{" "}
          <Link href="/qeydiyyat" className="text-teal font-semibold underline">
            {az.auth.goRegister}
          </Link>
        </>
      }
    >
      <form>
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
          autoComplete="current-password"
        />
        <SubmitButton>{az.auth.loginButton}</SubmitButton>
      </form>
    </AuthShell>
  );
}
