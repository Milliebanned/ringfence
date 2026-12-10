"use client";

import { useParams } from "next/navigation";
import { ProjectRoom } from "@/components/ProjectRoom";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const valid = /^\d{1,10}$/.test(id ?? "");
  return <main className="shell">{valid ? <ProjectRoom id={BigInt(id)} /> : <div className="card">Unknown project.</div>}</main>;
}
