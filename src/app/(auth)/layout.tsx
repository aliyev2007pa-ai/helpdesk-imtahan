export default function AuthLayout({ children }: LayoutProps<"/"> ) {
  return (
    <main className="flex-1 w-full max-w-[420px] mx-auto px-4 py-8">
      {children}
    </main>
  );
}
