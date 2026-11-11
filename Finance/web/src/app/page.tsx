"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Loading } from "@/components/ui";
import { homeFor, useSession } from "@/lib/session";

export default function Home() {
  const { me, loading } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (!loading) router.replace(homeFor(me));
  }, [loading, me, router]);
  return <div className="mx-auto max-w-5xl px-6"><Loading /></div>;
}
