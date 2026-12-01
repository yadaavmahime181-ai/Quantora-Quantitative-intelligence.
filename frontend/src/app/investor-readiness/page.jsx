"use client";
/** Investor readiness used to show fixed demo text; the real, data-backed
 *  business report now lives under Reports. */
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function InvestorReadinessRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace("/reports/business"); }, [router]);
  return null;
}
