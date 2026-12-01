"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Legacy route — uploads now live in the Data Analytics module. */
export default function BusinessUploadRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace("/analytics/ml"); }, [router]);
  return null;
}
