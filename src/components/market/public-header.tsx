import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getAuth } from "@/server/web/session";

export async function PublicHeader() {
  const auth = await getAuth();
  return (
    <header className="border-b">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="flex size-7 items-center justify-center rounded-md bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-bold text-white">B</span>
          Batchwise
        </Link>
        <nav className="flex items-center gap-2">
          <Link href="/classes" className="text-sm text-muted-foreground hover:text-foreground">Classes</Link>
          <Link href="/pricing" className="hidden text-sm text-muted-foreground hover:text-foreground sm:block">Pricing</Link>
          <Link href="/affiliates" className="hidden text-sm text-muted-foreground hover:text-foreground sm:block">Affiliates</Link>
          {auth ? <Button asChild size="sm"><Link href="/login">My account</Link></Button> : (
            <>
              <Button asChild variant="ghost" size="sm"><Link href="/login">Sign in</Link></Button>
              <Button asChild size="sm"><Link href="/signup">Sign up</Link></Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
