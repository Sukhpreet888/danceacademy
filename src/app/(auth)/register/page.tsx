import { RegisterForm } from "@/components/auth/forms";
export const metadata = { title: "Register your organisation" };
export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Register your organisation</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Free to start. We review every new organisation, usually within a day.</p>
      <RegisterForm />
    </>
  );
}
